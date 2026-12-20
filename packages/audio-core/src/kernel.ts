/**
 * The sample-buffer kernel: the one module in the audio core allowed
 * loops, `let`, and mutation, by ADR 0015, and marked as such in the
 * lint configuration. Everything here is a per-sample loop over a
 * buffer this module itself allocated, or over an output buffer a
 * driver handed it for one block - a chip voice, a drum, the block
 * mixdown with its effect state, resampling, and the PCM byte loop.
 * Musical decisions live outside, in the pure modules that state the
 * recipes, parameters, and gains this module merely runs fast.
 *
 * Block state crosses calls as explicit data (ADR 0016): a voice and
 * the master section are values a driver threads from block to block.
 * They are linear values, in the honest sense: rendering a block
 * advances them in place, so a state kept from before a block is not a
 * snapshot of that moment and must not be rendered again. What stays
 * pure is the whole surface a caller can observe - same plan, same
 * commands, same block sizes or any other block sizes, same samples -
 * and the tests pin exactly that, including the auditioned sound from
 * before blocks existed.
 */

import type { DutyCycle, Preset } from '@kvadrat/domain/preset';
import type { Pitch, Velocity } from '@kvadrat/domain/primitives';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { DspCharacter, SampleRate } from './dsp-options.ts';
import { FRAMES_PER_SECOND } from './dsp-options.ts';
import type { DrumChannels, DrumRecipe } from './drums.ts';
import {
  highNoteDamping,
  lowpassCoefficient,
  nextLfsrState,
  pulseSample,
  triangleSample,
  voiceFrameParameters,
} from './oscillator.ts';
import { clampSample } from './sample.ts';

/**
 * Clamps a number into a range, reading non-finite input as the low
 * end, so a stated option can never poison a buffer with `NaN`.
 */
const clamp = (value: number, low: number, high: number): number =>
  Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : low;

/**
 * One chip note sounding, as explicit state: what it is (preset,
 * pitch, velocity, length in samples, rate, character), the
 * coefficients those state, and everything that moves sample to
 * sample - phase, the 60 Hz frame and its parameters, the smoothed
 * gain, the voice lowpass, and the LFSR. `position` is the samples
 * already rendered; the voice is finished when it reaches `length`.
 * Linear: see the module comment.
 */
export type ChipVoice = {
  kind: 'chip';
  preset: Preset;
  pitch: Pitch;
  velocity: Velocity;
  sampleRate: SampleRate;
  character: DspCharacter;
  length: number;
  position: number;
  gainCoefficient: number;
  lowpass: number;
  fadeSamples: number;
  phase: number;
  frame: number;
  increment: number;
  noiseIncrement: number;
  targetVolume: number;
  duty: DutyCycle;
  gain: number;
  filtered: number;
  lfsr: number;
  noisePhase: number;
  noiseValue: number;
};

/**
 * Starts one chip note: phase and gain at zero, the LFSR seeded, and
 * no frame read yet, so the first sample reads frame zero exactly as
 * the whole-buffer render always did.
 */
export const startChipVoice = (
  preset: Preset,
  pitch: Pitch,
  velocity: Velocity,
  durationSamples: number,
  sampleRate: SampleRate,
  character: DspCharacter,
  seed: number,
): ChipVoice => {
  const length = Math.max(0, Math.trunc(durationSamples));
  const smoothingMs = clamp(character.volumeSmoothingMs, 0, 50);
  return {
    kind: 'chip',
    preset,
    pitch,
    velocity,
    sampleRate,
    character,
    length,
    position: 0,
    gainCoefficient:
      smoothingMs === 0 ? 1 : 1 - Math.exp(-1000 / (sampleRate * smoothingMs)),
    lowpass: lowpassCoefficient(character.voiceLowpassHz, sampleRate),
    fadeSamples: Math.min(Math.round(0.003 * sampleRate), Math.trunc(length / 2)),
    phase: 0,
    frame: -1,
    increment: 0,
    noiseIncrement: 0,
    targetVolume: 0,
    duty: preset.voice.kind === 'pulse' ? preset.voice.duty : 50,
    gain: 0,
    filtered: 0,
    lfsr: (seed & 0x7fff) === 0 ? 1 : seed & 0x7fff,
    noisePhase: 0,
    noiseValue: 1,
  };
};

/**
 * Starts one chip note with no written end: a key held by hand
 * (ADR 0034), whose end is its release and nothing stated ahead.
 * The length is infinite in the plain sense - every frame reading,
 * fade, and block count in this module already means the right
 * thing for it, the end fade standing at one until
 * {@link releaseChipVoice} states a finite end - so a held note is
 * the written voice itself, not a second synthesizer beside it.
 * Envelopes therefore do exactly what the oscillator states: a
 * loop loops, and a last value, zero included, holds for as long
 * as the key stands.
 */
export const startHeldChipVoice = (
  preset: Preset,
  pitch: Pitch,
  velocity: Velocity,
  sampleRate: SampleRate,
  character: DspCharacter,
  seed: number,
): ChipVoice =>
  startChipVoice(preset, pitch, velocity, Number.POSITIVE_INFINITY, sampleRate, character, seed);

/**
 * The next sample of a chip voice, advancing it by one: frame
 * parameters from the pure oscillator module at 60 Hz, phase and
 * noise state carried sample to sample, volume smoothed toward its
 * frame step, a short fade at the note end so truncation never
 * clicks, and the voice lowpass last. Frequency is clamped below
 * half the sample rate, so a pitch envelope plus an arpeggio past
 * Nyquist sounds very high rather than folding back as a wrong note.
 * Noise pitch: the LFSR clock is sixteen times the note frequency,
 * so a low noise note rumbles, a high one hisses, and pitch envelopes
 * sweep it. The result is rounded to float32 here, because the
 * whole-buffer render stored it in a `Float32Array` before the mix
 * ever saw it; a block render that kept float64 would be a different
 * sound in the last bit, and sample-exactness is the contract.
 */
const nextChipSample = (voice: ChipVoice): number => {
  const i = voice.position;
  const { preset, sampleRate, character } = voice;
  const atFrame = Math.trunc((i * FRAMES_PER_SECOND) / sampleRate);
  if (atFrame !== voice.frame) {
    voice.frame = atFrame;
    const parameters = voiceFrameParameters(preset, voice.pitch, voice.velocity, atFrame, character);
    const frequency = clamp(parameters.frequencyHz, 10, sampleRate * 0.45);
    voice.increment = frequency / sampleRate;
    voice.noiseIncrement = clamp(frequency * 16, 100, sampleRate * 0.45) / sampleRate;
    voice.targetVolume =
      parameters.volume * highNoteDamping(parameters.frequencyHz, character.highNoteDamping);
    voice.duty = O.isSome(parameters.duty) ? parameters.duty.value : voice.duty;
  }
  let wave;
  if (preset.voice.kind === 'pulse') {
    wave = pulseSample(voice.phase, voice.duty, voice.increment, character.pulseEdges);
  } else if (preset.voice.kind === 'triangle') {
    wave = triangleSample(voice.phase, character.triangleShape);
  } else {
    voice.noisePhase += voice.noiseIncrement;
    while (voice.noisePhase >= 1) {
      voice.noisePhase -= 1;
      voice.lfsr = nextLfsrState(voice.lfsr, character.noiseMode);
      voice.noiseValue = (voice.lfsr & 1) === 1 ? -1 : 1;
    }
    wave = voice.noiseValue;
  }
  voice.phase = (voice.phase + voice.increment) % 1;
  const fade =
    voice.fadeSamples === 0 ? 1 : Math.min(1, (voice.length - i) / voice.fadeSamples);
  voice.gain += voice.gainCoefficient * (voice.targetVolume - voice.gain);
  voice.filtered += voice.lowpass * (wave * voice.gain * fade - voice.filtered);
  voice.position = i + 1;
  return Math.fround(voice.filtered);
};

/**
 * Renders one chip note to mono samples, whole: the block voice run
 * to its end in one call, so an audition and a block of a song are
 * the same code and the same samples.
 */
export const synthesizeChipVoice = (
  preset: Preset,
  pitch: Pitch,
  velocity: Velocity,
  durationSamples: number,
  sampleRate: SampleRate,
  character: DspCharacter,
  seed: number,
): Float32Array => {
  const voice = startChipVoice(
    preset,
    pitch,
    velocity,
    durationSamples,
    sampleRate,
    character,
    seed,
  );
  const out = new Float32Array(voice.length);
  for (let i = 0; i < voice.length; i += 1) {
    out[i] = nextChipSample(voice);
  }
  return out;
};

/**
 * The next xorshift32 state, the drum kit's white noise source:
 * seeded, deterministic, and deliberately not the chip LFSR, because
 * an analog-style snare or clap wants broadband noise, not a clocked
 * chip sequence. Chip tracks keep their LFSR.
 */
const nextNoiseState = (state: number): number => {
  let x = state === 0 ? 0x9e3779b9 : state;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  return x >>> 0;
};

/**
 * An exponential decay multiplier per sample for a time constant in
 * seconds.
 */
const decayPerSample = (seconds: number, sampleRate: number): number =>
  seconds <= 0 ? 0 : Math.exp(-1 / (sampleRate * seconds));

/**
 * One synthesized drum hit sounding, as explicit state: its recipe,
 * rate, gain, and length in samples, the decays those state, and the
 * phases, envelopes, filters, and noise state that move sample to
 * sample. Linear: see the module comment.
 */
export type SynthDrumVoice = {
  kind: 'synth-drum';
  recipe: DrumRecipe;
  sampleRate: SampleRate;
  gain: number;
  length: number;
  position: number;
  fadeSamples: number;
  noiseState: number;
  bodyPhase: number;
  bodyEnvelope: number;
  pitchEnvelope: number;
  noiseEnvelope: number;
  metalEnvelope: number;
  clickEnvelope: number;
  noiseLow: number;
  metalLow: number;
  metalPhases: number[];
  bodyDecay: number;
  pitchDecay: number;
  noiseDecay: number;
  metalDecay: number;
  clickDecay: number;
  noiseCoefficient: number;
  metalCoefficient: number;
};

/**
 * Starts one electronic drum hit from its recipe, every envelope at
 * full and every phase at zero.
 */
export const startSynthDrumVoice = (
  recipe: DrumRecipe,
  sampleRate: SampleRate,
  seed: number,
  gain: number,
): SynthDrumVoice => {
  const length = Math.max(0, Math.round(recipe.durationSeconds * sampleRate));
  const body = O.isSome(recipe.body) ? recipe.body.value : undefined;
  const noise = O.isSome(recipe.noise) ? recipe.noise.value : undefined;
  const metal = O.isSome(recipe.metal) ? recipe.metal.value : undefined;
  return {
    kind: 'synth-drum',
    recipe,
    sampleRate,
    gain,
    length,
    position: 0,
    fadeSamples: Math.min(Math.round(0.02 * sampleRate), Math.trunc(length / 2)),
    noiseState: seed >>> 0,
    bodyPhase: 0,
    bodyEnvelope: 1,
    pitchEnvelope: 1,
    noiseEnvelope: 1,
    metalEnvelope: 1,
    clickEnvelope: 1,
    noiseLow: 0,
    metalLow: 0,
    metalPhases: (metal?.ratios ?? []).map(() => 0),
    bodyDecay: decayPerSample(body?.decaySeconds ?? 0, sampleRate),
    pitchDecay: decayPerSample(body?.pitchDecaySeconds ?? 0, sampleRate),
    noiseDecay: decayPerSample(noise?.decaySeconds ?? 0, sampleRate),
    metalDecay: decayPerSample(metal?.decaySeconds ?? 0, sampleRate),
    clickDecay: decayPerSample(0.0015, sampleRate),
    noiseCoefficient: lowpassCoefficient(noise?.cutoffHz ?? 0, sampleRate),
    metalCoefficient: lowpassCoefficient(metal?.highpassHz ?? 0, sampleRate),
  };
};

/**
 * The next sample of a synthesized drum hit, advancing it by one,
 * analog drum machine style: a pitch-enveloped sine body with a
 * beater click, filtered white noise (in repeated bursts for the
 * clap), and a cluster of inharmonic squares through a highpass for
 * the metallic sounds, each under its own exponential decay, with a
 * short fade at the very end so a long cymbal never cuts off audibly.
 * No samples anywhere; the seed stated the noise. Rounded to float32
 * for the reason {@link nextChipSample} states.
 */
const nextSynthDrumSample = (voice: SynthDrumVoice): number => {
  const i = voice.position;
  const { recipe, sampleRate } = voice;
  const body = O.isSome(recipe.body) ? recipe.body.value : undefined;
  const noise = O.isSome(recipe.noise) ? recipe.noise.value : undefined;
  const metal = O.isSome(recipe.metal) ? recipe.metal.value : undefined;
  const t = i / sampleRate;
  let sample = 0;
  if (body !== undefined) {
    const frequency = body.endHz + (body.startHz - body.endHz) * voice.pitchEnvelope;
    sample += Math.sin(2 * Math.PI * voice.bodyPhase) * voice.bodyEnvelope * body.level;
    voice.bodyPhase = (voice.bodyPhase + frequency / sampleRate) % 1;
    voice.bodyEnvelope *= voice.bodyDecay;
    voice.pitchEnvelope *= voice.pitchDecay;
  }
  if (noise !== undefined) {
    voice.noiseState = nextNoiseState(voice.noiseState);
    const white = (voice.noiseState / 0xffffffff) * 2 - 1;
    voice.noiseLow += voice.noiseCoefficient * (white - voice.noiseLow);
    const filteredNoise = noise.filter === 'lowpass' ? voice.noiseLow : white - voice.noiseLow;
    let envelope = voice.noiseEnvelope;
    if (O.isSome(noise.bursts)) {
      const bursts = noise.bursts.value;
      const last = (bursts.count - 1) * bursts.intervalSeconds;
      envelope = t >= last ? Math.exp(-(t - last) / noise.decaySeconds) * 0.9 : 0;
      for (let b = 0; b < bursts.count; b += 1) {
        const since = t - b * bursts.intervalSeconds;
        if (since >= 0) {
          envelope = Math.max(envelope, Math.exp(-since / bursts.burstDecaySeconds));
        }
      }
    }
    const attack = noise.attackSeconds <= 0 ? 1 : Math.min(1, t / noise.attackSeconds);
    sample += filteredNoise * envelope * attack * noise.level;
    voice.noiseEnvelope *= voice.noiseDecay;
  }
  if (metal !== undefined) {
    let cluster = 0;
    for (let p = 0; p < metal.ratios.length; p += 1) {
      const phase = voice.metalPhases[p] ?? 0;
      cluster += phase < 0.5 ? 1 : -1;
      voice.metalPhases[p] = (phase + (metal.baseHz * (metal.ratios[p] ?? 1)) / sampleRate) % 1;
    }
    cluster /= Math.max(1, metal.ratios.length);
    voice.metalLow += voice.metalCoefficient * (cluster - voice.metalLow);
    sample += (cluster - voice.metalLow) * voice.metalEnvelope * metal.level;
    voice.metalEnvelope *= voice.metalDecay;
  }
  sample += recipe.clickLevel * voice.clickEnvelope;
  voice.clickEnvelope *= voice.clickDecay;
  const fade =
    voice.fadeSamples === 0 ? 1 : Math.min(1, (voice.length - i) / voice.fadeSamples);
  voice.position = i + 1;
  return Math.fround(clampSample(sample * voice.gain * fade));
};

/**
 * Synthesizes one electronic drum hit whole: the block voice run to
 * its end in one call, for audition and a kit showcase.
 */
export const synthesizeDrum = (
  recipe: DrumRecipe,
  sampleRate: SampleRate,
  seed: number,
  gain: number,
): Float32Array => {
  const voice = startSynthDrumVoice(recipe, sampleRate, seed, gain);
  const out = new Float32Array(voice.length);
  for (let i = 0; i < voice.length; i += 1) {
    out[i] = nextSynthDrumSample(voice);
  }
  return out;
};

/**
 * One resampled sample by linear interpolation, with a gain applied,
 * at an absolute output index: computed from the index in one step,
 * never accumulated, so a block boundary inside a cymbal lands on
 * exactly the samples a whole resample stated. Rounded to float32
 * for the reason {@link nextChipSample} states.
 */
const resampledAt = (
  samples: Float32Array,
  i: number,
  fromRate: SampleRate,
  toRate: SampleRate,
  gain: number,
): number => {
  const position = (i * fromRate) / toRate;
  const index = Math.min(samples.length - 1, Math.trunc(position));
  const fraction = position - index;
  const here = samples[index] ?? 0;
  const next = samples[Math.min(samples.length - 1, index + 1)] ?? here;
  return Math.fround((here + (next - here) * fraction) * gain);
};

/**
 * How many samples one channel resamples to between two rates.
 */
const resampledLength = (samples: Float32Array, fromRate: SampleRate, toRate: SampleRate): number =>
  Math.round((samples.length * toRate) / fromRate);

/**
 * Resamples one channel between rates by linear interpolation, with
 * a gain applied. Drum samples are short and broadband; linear
 * interpolation is the honest version 1 choice, stated rather than
 * dressed up, and a sample already at the render rate passes through
 * sample for sample.
 */
export const resampleLinear = (
  samples: Float32Array,
  fromRate: SampleRate,
  toRate: SampleRate,
  gain: number,
): Float32Array => {
  const length = resampledLength(samples, fromRate, toRate);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    out[i] = resampledAt(samples, i, fromRate, toRate, gain);
  }
  return out;
};

/**
 * One sampled drum hit sounding: the decoded channels a shell
 * supplied (shared, never copied per hit), the rate they were
 * recorded at and the rate being rendered, the velocity gain, and
 * how far through it playback stands, in rendered samples. A stereo
 * hit lasts its shorter channel, as the whole-buffer mix always
 * stated. Linear: see the module comment.
 */
export type SampledVoice = {
  kind: 'sampled';
  channels: DrumChannels;
  fromRate: SampleRate;
  toRate: SampleRate;
  gain: number;
  length: number;
  position: number;
};

/**
 * Starts one sampled drum hit at its first sample.
 */
export const startSampledVoice = (
  channels: DrumChannels,
  fromRate: SampleRate,
  toRate: SampleRate,
  gain: number,
): SampledVoice => ({
  kind: 'sampled',
  channels,
  fromRate,
  toRate,
  gain,
  length:
    channels.kind === 'mono'
      ? resampledLength(channels.samples, fromRate, toRate)
      : Math.min(
          resampledLength(channels.left, fromRate, toRate),
          resampledLength(channels.right, fromRate, toRate),
        ),
  position: 0,
});

/**
 * Anything that can sound in a block: a chip note, a synthesized
 * drum, or a sampled drum, each carrying its own position, so the
 * scheduler outside decides only when a voice starts and when it is
 * dropped, never how it sounds.
 */
export type KernelVoice = ChipVoice | SynthDrumVoice | SampledVoice;

/**
 * Releases a sounding chip voice over the kernel's own three
 * milliseconds, from where it stands: what a loop switch does to a
 * note ringing across its boundary (ADR 0022), so the note is
 * truncated as a placement truncates one and the truncation does not
 * click. A note already inside its own end fade is left exactly as it
 * was, and a drum voice is left whole - a hit that started inside the
 * bar rings out past it, as the domain already decided.
 */
export const releaseKernelVoice = (voice: KernelVoice): void => {
  if (voice.kind === 'chip') {
    releaseChipVoice(voice, Math.round(0.003 * voice.sampleRate));
  }
};

/**
 * Ends one chip voice over a stated fade in samples, from where it
 * stands: the voice's own end fade, moved to here, so the last
 * sample is a fade step from zero and the lowpass has followed it
 * down. A voice already inside a shorter remaining life is left
 * exactly as it was - a release never lengthens a note, and never
 * restarts a fade already falling. This is the one release shape:
 * a placement truncation, a loop switch, and a key let go differ
 * only in the fade they state.
 */
export const releaseChipVoice = (voice: ChipVoice, fadeSamples: number): void => {
  const fade = Math.max(1, Math.trunc(fadeSamples));
  if (voice.length - voice.position > fade) {
    voice.fadeSamples = fade;
    voice.length = voice.position + fade;
  }
};

/**
 * Adds chip voices sounding by hand to a block an engine has
 * already rendered (ADR 0034): every voice at one stated linear
 * gain, centered, summed in the order stated, the sum through a
 * limiter of its own - instant attack, an 80-millisecond release,
 * the master limiter's shape over the audition bus alone - and
 * added to both channels, the whole clamped at the edge. The bus
 * limiter is what a chord needs and a written mix already has: one
 * note under the ceiling is untouched sample for sample, sixteen
 * squares in phase are ducked rather than hard-clipped, and the
 * engine beside it is never ducked by a hand. The envelope crosses
 * blocks as data and the next one is returned, so any block size
 * renders the same samples. Voices share the one rate the plan
 * standing states, which is where the limiter's release reads it;
 * channels are one length, as the engine that rendered them
 * already judged. Voices advance in place; a finished voice adds
 * nothing and is the caller's to drop.
 */
export const mixChipVoicesInto = (
  voices: readonly ChipVoice[],
  gain: number,
  ceiling: number,
  envelope: number,
  left: Float32Array,
  right: Float32Array,
): number => {
  const first = voices[0];
  if (first === undefined) {
    return envelope;
  }
  const release = Math.exp(-1 / (first.sampleRate * 0.08));
  let standing = envelope;
  for (let i = 0; i < left.length; i += 1) {
    let sum = 0;
    for (const voice of voices) {
      sum += voice.position < voice.length ? nextChipSample(voice) : 0;
    }
    const bus = sum * gain;
    standing = Math.max(Math.abs(bus), standing * release);
    const limited = standing > ceiling ? bus * (ceiling / standing) : bus;
    left[i] = clampSample((left[i] ?? 0) + limited);
    right[i] = clampSample((right[i] ?? 0) + limited);
  }
  return standing;
};

/**
 * The performance level of one placed voice, as a linear factor over
 * its stated gains, counted in whole steps of its ramp: the steps it
 * stands at at the voice's first sample of the block, the step it
 * moves a sample - one, none, or back one - the steps it stops at, and
 * the steps a whole ramp holds. Whole steps, not a float carried from
 * block to block, so a ramp divided by any block size is the same
 * samples in the last bit. This is loop mode's mute as a gain stage
 * (ADR 0022) - a ramp of a few milliseconds rather than a step that
 * clicks, sends following the dry signal because they are fractions of
 * it. A steady level of one multiplies exactly, so a render that
 * states no performance mute is sample for sample the render it always
 * was.
 */
export type VoiceLevel = {
  readonly steps: number;
  readonly perSample: number;
  readonly target: number;
  readonly ramp: number;
};

/** The level of a voice nobody is muting: one, standing still. */
export const STEADY_LEVEL: VoiceLevel = { steps: 1, perSample: 0, target: 1, ramp: 1 };

/**
 * One voice placed in one block: the frame inside the block it starts
 * or continues at (zero for a voice already sounding), the dry gain
 * each side gets (track volume and pan already decided by the pure
 * plan), its send levels as fractions of the dry signal, and the
 * performance level over all of it.
 */
export type BlockVoice = {
  readonly voice: KernelVoice;
  readonly offset: number;
  readonly gainLeft: number;
  readonly gainRight: number;
  readonly delaySend: number;
  readonly reverbSend: number;
  readonly level: VoiceLevel;
};

/**
 * The master section as numbers: the send delay (length in samples,
 * feedback and level as fractions), the send reverb (size and level
 * as fractions), and the limiter ceiling in linear amplitude. The
 * pure plan maps project percents onto these, including the
 * feedback bound that keeps 100 percent musical instead of unstable.
 */
export type MasterSpec = {
  readonly delaySamples: number;
  readonly delayFeedback: number;
  readonly delayLevel: number;
  readonly reverbSize: number;
  readonly reverbLevel: number;
  readonly limiterCeiling: number;
};

/**
 * One channel of send delay, sounding: a circular line, where in it
 * playback stands, and the feedback lowpass.
 */
type DelayState = { line: Float32Array; index: number; low: number };

/**
 * One channel of send reverb, sounding: four damped combs and two
 * allpasses with their filter state, and the coefficients the size
 * stated.
 */
type ReverbState = {
  combs: Float32Array[];
  combLow: number[];
  allpasses: Float32Array[];
  feedback: number;
  damp: number;
};

/**
 * The master section sounding, as explicit state a driver threads
 * from block to block: the specification it was built for, both
 * channels of delay and reverb where the specification sounds them,
 * the limiter envelope, how many samples it has processed (the
 * reverb lines are indexed from the absolute count, as the
 * whole-buffer render indexed them, so block size cannot move a
 * comb), and the scratch buses, grown to the largest block seen and
 * reused, so a steady quantum allocates no buffers here. Linear: see
 * the module comment.
 */
export type MasterState = {
  spec: MasterSpec;
  sampleRate: SampleRate;
  processed: number;
  envelope: number;
  delayLeft: Option<DelayState>;
  delayRight: Option<DelayState>;
  reverbLeft: Option<ReverbState>;
  reverbRight: Option<ReverbState>;
  scratch: Float32Array[];
};

/**
 * A delay line for a specification, absent where the delay is silent
 * or has no length, exactly where the whole-buffer render skipped it.
 */
const delayStateOf = (spec: MasterSpec): Option<DelayState> => {
  const length = Math.trunc(spec.delaySamples);
  return length <= 0 || spec.delayLevel <= 0
    ? O.none
    : O.some({ line: new Float32Array(length), index: 0, low: 0 });
};

/**
 * A reverb for a specification and a channel offset, absent where
 * the reverb is silent: four damped combs in parallel into two
 * allpasses, the classic Schroeder shape. Size scales the line
 * lengths and the feedback together, and the right channel is offset
 * a few samples so the tail is wide rather than mono.
 */
const reverbStateOf = (
  spec: MasterSpec,
  sampleRate: SampleRate,
  stereoOffset: number,
): Option<ReverbState> => {
  if (spec.reverbLevel <= 0) {
    return O.none;
  }
  const scale = (sampleRate / 44100) * (0.6 + 0.8 * clamp(spec.reverbSize, 0, 1));
  const combLengths = [1116, 1188, 1277, 1356].map((n) =>
    Math.max(1, Math.round(n * scale) + stereoOffset),
  );
  const allpassLengths = [556, 441].map((n) =>
    Math.max(1, Math.round(n * scale) + stereoOffset),
  );
  return O.some({
    combs: combLengths.map((n) => new Float32Array(n)),
    combLow: combLengths.map(() => 0),
    allpasses: allpassLengths.map((n) => new Float32Array(n)),
    feedback: 0.7 + 0.17 * clamp(spec.reverbSize, 0, 1),
    damp: lowpassCoefficient(5500, sampleRate),
  });
};

/**
 * A master section at rest for a specification: empty lines, no
 * envelope, nothing processed. Silence in is silence out by
 * construction.
 */
export const createMasterState = (spec: MasterSpec, sampleRate: SampleRate): MasterState => ({
  spec,
  sampleRate,
  processed: 0,
  envelope: 0,
  delayLeft: delayStateOf(spec),
  delayRight: delayStateOf(spec),
  reverbLeft: reverbStateOf(spec, sampleRate, 0),
  reverbRight: reverbStateOf(spec, sampleRate, 23),
  scratch: [],
});

/**
 * One channel of send delay into a dry block: a circular line with
 * a gentle lowpass in the feedback path, so repeats darken as they
 * die instead of stacking up bright.
 */
const addDelay = (
  state: Option<DelayState>,
  dry: Float32Array,
  bus: Float32Array,
  frames: number,
  spec: MasterSpec,
  sampleRate: number,
): void => {
  if (O.isNone(state)) {
    return;
  }
  const delay = state.value;
  const darken = lowpassCoefficient(4500, sampleRate);
  for (let i = 0; i < frames; i += 1) {
    const wet = delay.line[delay.index] ?? 0;
    delay.low += darken * (wet - delay.low);
    delay.line[delay.index] = (bus[i] ?? 0) + delay.low * spec.delayFeedback;
    dry[i] = (dry[i] ?? 0) + wet * spec.delayLevel;
    delay.index = (delay.index + 1) % delay.line.length;
  }
};

/**
 * One channel of send reverb into a dry block, the lines indexed
 * from the absolute processed count so any block size reads and
 * writes the same places a whole render did.
 */
const addReverb = (
  state: Option<ReverbState>,
  dry: Float32Array,
  bus: Float32Array,
  frames: number,
  processed: number,
  spec: MasterSpec,
): void => {
  if (O.isNone(state)) {
    return;
  }
  const reverb = state.value;
  for (let i = 0; i < frames; i += 1) {
    const at = processed + i;
    const input = bus[i] ?? 0;
    let wet = 0;
    for (let c = 0; c < reverb.combs.length; c += 1) {
      const line = reverb.combs[c] ?? new Float32Array(1);
      const index = at % line.length;
      const delayed = line[index] ?? 0;
      reverb.combLow[c] = (reverb.combLow[c] ?? 0) + reverb.damp * (delayed - (reverb.combLow[c] ?? 0));
      line[index] = input + (reverb.combLow[c] ?? 0) * reverb.feedback;
      wet += delayed;
    }
    wet /= reverb.combs.length;
    for (const line of reverb.allpasses) {
      const index = at % line.length;
      const delayed = line[index] ?? 0;
      const output = delayed - wet * 0.5;
      line[index] = wet + delayed * 0.5;
      wet = output;
    }
    dry[i] = (dry[i] ?? 0) + wet * spec.reverbLevel;
  }
};

/**
 * Writes silence into a span of both outputs: a stopped or paused
 * transport, and the rest of a block past the song end. Here, in the
 * marked kernel, because writing a buffer is mutation wherever it
 * stands.
 */
export const writeSilence = (
  left: Float32Array,
  right: Float32Array,
  offset: number,
  frames: number,
): void => {
  left.fill(0, offset, offset + frames);
  right.fill(0, offset, offset + frames);
};

/**
 * Renders one block: the placed voices in the order stated, into dry
 * and send buses, through the send delay and reverb, and out through
 * the limiter into the driver's buffers at a stated offset. The
 * order is part of the contract - float32 addition is not
 * associative, so the scheduler states voices in plan order and this
 * loop adds them in that order at every sample, which is what makes
 * any block size sample-identical to the whole render, swung events
 * that overtake their neighbors included. The limiter is
 * stereo-linked with instant attack and an 80-millisecond release:
 * the envelope is never below the sample it judges, so no output
 * sample passes the ceiling, and a mix already under it is untouched
 * sample for sample. Voices and the master advance in place.
 */
export const renderKernelBlock = (
  master: MasterState,
  voices: readonly BlockVoice[],
  left: Float32Array,
  right: Float32Array,
  offset: number,
  frames: number,
): void => {
  if (master.scratch.length < 6 || (master.scratch[0]?.length ?? 0) < frames) {
    master.scratch = Array.from({ length: 6 }, () => new Float32Array(frames));
  }
  const dryLeft = master.scratch[0] ?? new Float32Array(frames);
  const dryRight = master.scratch[1] ?? new Float32Array(frames);
  const delayLeft = master.scratch[2] ?? new Float32Array(frames);
  const delayRight = master.scratch[3] ?? new Float32Array(frames);
  const reverbLeft = master.scratch[4] ?? new Float32Array(frames);
  const reverbRight = master.scratch[5] ?? new Float32Array(frames);
  for (const bus of master.scratch) {
    bus.fill(0, 0, frames);
  }
  for (const placed of voices) {
    const voice = placed.voice;
    const count = Math.min(frames - placed.offset, voice.length - voice.position);
    for (let i = 0; i < count; i += 1) {
      const at = placed.offset + i;
      let sourceLeft;
      let sourceRight;
      if (voice.kind === 'chip') {
        sourceLeft = nextChipSample(voice);
        sourceRight = sourceLeft;
      } else if (voice.kind === 'synth-drum') {
        sourceLeft = nextSynthDrumSample(voice);
        sourceRight = sourceLeft;
      } else if (voice.channels.kind === 'mono') {
        sourceLeft = resampledAt(
          voice.channels.samples,
          voice.position,
          voice.fromRate,
          voice.toRate,
          voice.gain,
        );
        sourceRight = sourceLeft;
        voice.position += 1;
      } else {
        sourceLeft = resampledAt(
          voice.channels.left,
          voice.position,
          voice.fromRate,
          voice.toRate,
          voice.gain,
        );
        sourceRight = resampledAt(
          voice.channels.right,
          voice.position,
          voice.fromRate,
          voice.toRate,
          voice.gain,
        );
        voice.position += 1;
      }
      const moved = placed.level.steps + placed.level.perSample * i;
      const steps =
        placed.level.perSample > 0
          ? Math.min(placed.level.target, moved)
          : placed.level.perSample < 0
            ? Math.max(placed.level.target, moved)
            : placed.level.steps;
      const level = steps / placed.level.ramp;
      const l = sourceLeft * placed.gainLeft * level;
      const r = sourceRight * placed.gainRight * level;
      dryLeft[at] = (dryLeft[at] ?? 0) + l;
      dryRight[at] = (dryRight[at] ?? 0) + r;
      delayLeft[at] = (delayLeft[at] ?? 0) + l * placed.delaySend;
      delayRight[at] = (delayRight[at] ?? 0) + r * placed.delaySend;
      reverbLeft[at] = (reverbLeft[at] ?? 0) + l * placed.reverbSend;
      reverbRight[at] = (reverbRight[at] ?? 0) + r * placed.reverbSend;
    }
  }
  const { spec, sampleRate } = master;
  addDelay(master.delayLeft, dryLeft, delayLeft, frames, spec, sampleRate);
  addDelay(master.delayRight, dryRight, delayRight, frames, spec, sampleRate);
  addReverb(master.reverbLeft, dryLeft, reverbLeft, frames, master.processed, spec);
  addReverb(master.reverbRight, dryRight, reverbRight, frames, master.processed, spec);
  const release = Math.exp(-1 / (sampleRate * 0.08));
  for (let i = 0; i < frames; i += 1) {
    const l = dryLeft[i] ?? 0;
    const r = dryRight[i] ?? 0;
    master.envelope = Math.max(Math.abs(l), Math.abs(r), master.envelope * release);
    const gain = master.envelope > spec.limiterCeiling ? spec.limiterCeiling / master.envelope : 1;
    left[offset + i] = clampSample(l * gain);
    right[offset + i] = clampSample(r * gain);
  }
  master.processed += frames;
};

/**
 * The bytes of a 16-bit PCM stereo WAV: the canonical 44-byte header
 * and interleaved little-endian samples, clamped and quantized
 * symmetrically (`round(sample * 32767)`, so -1 and 1 are mirror
 * images and silence is exactly zero).
 */
export const pcm16WavBytes = (
  left: Float32Array,
  right: Float32Array,
  sampleRate: SampleRate,
): Uint8Array => {
  const frames = left.length;
  const bytes = new Uint8Array(44 + frames * 4);
  const view = new DataView(bytes.buffer);
  /** Writes a four-letter chunk tag. */
  const tag = (offset: number, text: string): void => {
    for (let i = 0; i < 4; i += 1) {
      bytes[offset + i] = text.charCodeAt(i);
    }
  };
  tag(0, 'RIFF');
  view.setUint32(4, bytes.length - 8, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  tag(36, 'data');
  view.setUint32(40, frames * 4, true);
  for (let i = 0; i < frames; i += 1) {
    view.setInt16(44 + i * 4, Math.round(clampSample(left[i] ?? 0) * 32767), true);
    view.setInt16(44 + i * 4 + 2, Math.round(clampSample(right[i] ?? 0) * 32767), true);
  }
  return bytes;
};

/**
 * One channel of interleaved signed 16-bit PCM as samples from -1 to
 * 1: the decoder's per-sample loop, here in the marked kernel for the
 * same reason the encoder's is. Signed 16-bit over 32768, so -32768
 * is exactly -1, silence is exactly zero, and no sample leaves the
 * range. The caller has already proved the bounds - offset, frames,
 * and channel count inside the bytes - and the view honors the byte
 * offset a file read may stand at.
 */
export const pcm16Channel = (
  bytes: Uint8Array,
  offset: number,
  frames: number,
  channels: number,
  channel: number,
): Float32Array => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) {
    out[i] = view.getInt16(offset + (i * channels + channel) * 2, true) / 32768;
  }
  return out;
};
