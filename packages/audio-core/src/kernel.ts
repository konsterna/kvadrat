/**
 * The sample-buffer kernel: the one module in the audio core allowed
 * loops, `let`, and mutation, by ADR 0015, and marked as such in the
 * lint configuration. Everything here is a per-sample loop over a
 * buffer this module itself allocated - a chip voice, a drum, the
 * mixdown with its effect state, resampling, and the PCM byte loop.
 * The public surface is still pure: immutable data in, a fresh buffer
 * out, no state kept between calls, no clock, no ambient randomness.
 * Musical decisions live outside, in the pure modules that state the
 * recipes, parameters, and gains this module merely runs fast.
 */

import type { Preset } from '@kvadrat/domain/preset';
import type { Pitch, Velocity } from '@kvadrat/domain/primitives';
import * as O from 'fp-ts/lib/Option.js';

import type { DspCharacter, SampleRate } from './dsp-options.js';
import { FRAMES_PER_SECOND } from './dsp-options.js';
import type { DrumChannels, DrumRecipe } from './drums.js';
import {
  highNoteDamping,
  lowpassCoefficient,
  nextLfsrState,
  pulseSample,
  triangleSample,
  voiceFrameParameters,
} from './oscillator.js';
import { clampSample } from './sample.js';

/**
 * Clamps a number into a range, reading non-finite input as the low
 * end, so a stated option can never poison a buffer with `NaN`.
 */
const clamp = (value: number, low: number, high: number): number =>
  Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : low;

/**
 * Renders one chip note to mono samples: frame parameters from the
 * pure oscillator module at 60 Hz, phase and noise state carried
 * sample to sample, volume smoothed toward its frame step, a short
 * fade at the note end so truncation never clicks, and the voice
 * lowpass last. Frequency is clamped below half the sample rate, so
 * a pitch envelope plus an arpeggio past Nyquist sounds very high
 * rather than folding back as a wrong note. Noise pitch: the LFSR
 * clock is sixteen times the note frequency, so a low noise note
 * rumbles, a high one hisses, and pitch envelopes sweep it.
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
  const length = Math.max(0, Math.trunc(durationSamples));
  const out = new Float32Array(length);
  const smoothingMs = clamp(character.volumeSmoothingMs, 0, 50);
  const gainCoefficient =
    smoothingMs === 0 ? 1 : 1 - Math.exp(-1000 / (sampleRate * smoothingMs));
  const lowpass = lowpassCoefficient(character.voiceLowpassHz, sampleRate);
  const fadeSamples = Math.min(Math.round(0.003 * sampleRate), Math.trunc(length / 2));
  let phase = 0;
  let frame = -1;
  let increment = 0;
  let noiseIncrement = 0;
  let targetVolume = 0;
  let duty = preset.voice.kind === 'pulse' ? preset.voice.duty : 50;
  let gain = 0;
  let filtered = 0;
  let lfsr = (seed & 0x7fff) === 0 ? 1 : seed & 0x7fff;
  let noisePhase = 0;
  let noiseValue = 1;
  for (let i = 0; i < length; i += 1) {
    const atFrame = Math.trunc((i * FRAMES_PER_SECOND) / sampleRate);
    if (atFrame !== frame) {
      frame = atFrame;
      const parameters = voiceFrameParameters(preset, pitch, velocity, frame, character);
      const frequency = clamp(parameters.frequencyHz, 10, sampleRate * 0.45);
      increment = frequency / sampleRate;
      noiseIncrement = clamp(frequency * 16, 100, sampleRate * 0.45) / sampleRate;
      targetVolume =
        parameters.volume * highNoteDamping(parameters.frequencyHz, character.highNoteDamping);
      duty = O.isSome(parameters.duty) ? parameters.duty.value : duty;
    }
    let wave;
    if (preset.voice.kind === 'pulse') {
      wave = pulseSample(phase, duty, increment, character.pulseEdges);
    } else if (preset.voice.kind === 'triangle') {
      wave = triangleSample(phase, character.triangleShape);
    } else {
      noisePhase += noiseIncrement;
      while (noisePhase >= 1) {
        noisePhase -= 1;
        lfsr = nextLfsrState(lfsr, character.noiseMode);
        noiseValue = (lfsr & 1) === 1 ? -1 : 1;
      }
      wave = noiseValue;
    }
    phase = (phase + increment) % 1;
    const fade = fadeSamples === 0 ? 1 : Math.min(1, (length - i) / fadeSamples);
    gain += gainCoefficient * (targetVolume - gain);
    filtered += lowpass * (wave * gain * fade - filtered);
    out[i] = filtered;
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
 * Synthesizes one electronic drum hit from its recipe, analog drum
 * machine style: a pitch-enveloped sine body with a beater click,
 * filtered white noise (in repeated bursts for the clap), and a
 * cluster of inharmonic squares through a highpass for the metallic
 * sounds, each under its own exponential decay, with a short fade at
 * the very end so a long cymbal never cuts off audibly. No samples
 * anywhere; the seed states the noise.
 */
export const synthesizeDrum = (
  recipe: DrumRecipe,
  sampleRate: SampleRate,
  seed: number,
  gain: number,
): Float32Array => {
  const length = Math.max(0, Math.round(recipe.durationSeconds * sampleRate));
  const out = new Float32Array(length);
  const body = O.isSome(recipe.body) ? recipe.body.value : undefined;
  const noise = O.isSome(recipe.noise) ? recipe.noise.value : undefined;
  const metal = O.isSome(recipe.metal) ? recipe.metal.value : undefined;
  const fadeSamples = Math.min(Math.round(0.02 * sampleRate), Math.trunc(length / 2));
  let noiseState = seed >>> 0;
  let bodyPhase = 0;
  let bodyEnvelope = 1;
  let pitchEnvelope = 1;
  let noiseEnvelope = 1;
  let metalEnvelope = 1;
  let clickEnvelope = 1;
  let noiseLow = 0;
  let metalLow = 0;
  const metalPhases = (metal?.ratios ?? []).map(() => 0);
  const bodyDecay = decayPerSample(body?.decaySeconds ?? 0, sampleRate);
  const pitchDecay = decayPerSample(body?.pitchDecaySeconds ?? 0, sampleRate);
  const noiseDecay = decayPerSample(noise?.decaySeconds ?? 0, sampleRate);
  const metalDecay = decayPerSample(metal?.decaySeconds ?? 0, sampleRate);
  const clickDecay = decayPerSample(0.0015, sampleRate);
  const noiseCoefficient = lowpassCoefficient(noise?.cutoffHz ?? 0, sampleRate);
  const metalCoefficient = lowpassCoefficient(metal?.highpassHz ?? 0, sampleRate);
  for (let i = 0; i < length; i += 1) {
    const t = i / sampleRate;
    let sample = 0;
    if (body !== undefined) {
      const frequency = body.endHz + (body.startHz - body.endHz) * pitchEnvelope;
      sample += Math.sin(2 * Math.PI * bodyPhase) * bodyEnvelope * body.level;
      bodyPhase = (bodyPhase + frequency / sampleRate) % 1;
      bodyEnvelope *= bodyDecay;
      pitchEnvelope *= pitchDecay;
    }
    if (noise !== undefined) {
      noiseState = nextNoiseState(noiseState);
      const white = (noiseState / 0xffffffff) * 2 - 1;
      noiseLow += noiseCoefficient * (white - noiseLow);
      const filteredNoise = noise.filter === 'lowpass' ? noiseLow : white - noiseLow;
      let envelope = noiseEnvelope;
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
      noiseEnvelope *= noiseDecay;
    }
    if (metal !== undefined) {
      let cluster = 0;
      for (let p = 0; p < metal.ratios.length; p += 1) {
        const phase = metalPhases[p] ?? 0;
        cluster += phase < 0.5 ? 1 : -1;
        metalPhases[p] = (phase + (metal.baseHz * (metal.ratios[p] ?? 1)) / sampleRate) % 1;
      }
      cluster /= Math.max(1, metal.ratios.length);
      metalLow += metalCoefficient * (cluster - metalLow);
      sample += (cluster - metalLow) * metalEnvelope * metal.level;
      metalEnvelope *= metalDecay;
    }
    sample += recipe.clickLevel * clickEnvelope;
    clickEnvelope *= clickDecay;
    const fade = fadeSamples === 0 ? 1 : Math.min(1, (length - i) / fadeSamples);
    out[i] = clampSample(sample * gain * fade);
  }
  return out;
};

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
  const length = Math.round((samples.length * toRate) / fromRate);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const position = (i * fromRate) / toRate;
    const index = Math.min(samples.length - 1, Math.trunc(position));
    const fraction = position - index;
    const here = samples[index] ?? 0;
    const next = samples[Math.min(samples.length - 1, index + 1)] ?? here;
    out[i] = (here + (next - here) * fraction) * gain;
  }
  return out;
};

/**
 * One rendered event placed in the mix: where it starts in samples,
 * its channels, the dry gain each side gets (track volume and pan
 * already decided by the pure renderer), and its send levels as
 * fractions of the dry signal.
 */
export type MixPart = {
  readonly startSample: number;
  readonly channels: DrumChannels;
  readonly gainLeft: number;
  readonly gainRight: number;
  readonly delaySend: number;
  readonly reverbSend: number;
};

/**
 * The master section as numbers: the send delay (length in samples,
 * feedback and level as fractions), the send reverb (size and level
 * as fractions), and the limiter ceiling in linear amplitude. The
 * pure renderer maps project percents onto these, including the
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
 * One channel of send delay into a dry buffer: a circular line with
 * a gentle lowpass in the feedback path, so repeats darken as they
 * die instead of stacking up bright.
 */
const addDelay = (
  dry: Float32Array,
  bus: Float32Array,
  spec: MasterSpec,
  sampleRate: number,
): void => {
  const length = Math.trunc(spec.delaySamples);
  if (length <= 0 || spec.delayLevel <= 0) {
    return;
  }
  const line = new Float32Array(length);
  const darken = lowpassCoefficient(4500, sampleRate);
  let index = 0;
  let low = 0;
  for (let i = 0; i < dry.length; i += 1) {
    const wet = line[index] ?? 0;
    low += darken * (wet - low);
    line[index] = (bus[i] ?? 0) + low * spec.delayFeedback;
    dry[i] = (dry[i] ?? 0) + wet * spec.delayLevel;
    index = (index + 1) % length;
  }
};

/**
 * One channel of send reverb into a dry buffer: four damped combs in
 * parallel into two allpasses, the classic Schroeder shape. Size
 * scales the line lengths and the feedback together, the right
 * channel is offset a few samples so the tail is wide rather than
 * mono, and silence in is silence out by construction.
 */
const addReverb = (
  dry: Float32Array,
  bus: Float32Array,
  spec: MasterSpec,
  sampleRate: number,
  stereoOffset: number,
): void => {
  if (spec.reverbLevel <= 0) {
    return;
  }
  const scale = (sampleRate / 44100) * (0.6 + 0.8 * clamp(spec.reverbSize, 0, 1));
  const feedback = 0.7 + 0.17 * clamp(spec.reverbSize, 0, 1);
  const combLengths = [1116, 1188, 1277, 1356].map((n) =>
    Math.max(1, Math.round(n * scale) + stereoOffset),
  );
  const allpassLengths = [556, 441].map((n) =>
    Math.max(1, Math.round(n * scale) + stereoOffset),
  );
  const combs = combLengths.map((n) => new Float32Array(n));
  const combLow = combLengths.map(() => 0);
  const allpasses = allpassLengths.map((n) => new Float32Array(n));
  const damp = lowpassCoefficient(5500, sampleRate);
  for (let i = 0; i < dry.length; i += 1) {
    const input = bus[i] ?? 0;
    let wet = 0;
    for (let c = 0; c < combs.length; c += 1) {
      const line = combs[c] ?? new Float32Array(1);
      const index = i % line.length;
      const delayed = line[index] ?? 0;
      combLow[c] = (combLow[c] ?? 0) + damp * (delayed - (combLow[c] ?? 0));
      line[index] = input + (combLow[c] ?? 0) * feedback;
      wet += delayed;
    }
    wet /= combs.length;
    for (const line of allpasses) {
      const index = i % line.length;
      const delayed = line[index] ?? 0;
      const output = delayed - wet * 0.5;
      line[index] = wet + delayed * 0.5;
      wet = output;
    }
    dry[i] = (dry[i] ?? 0) + wet * spec.reverbLevel;
  }
};

/**
 * Mixes placed parts into a stereo buffer of a stated length, runs
 * the send delay and reverb, and masters through the limiter. Parts
 * past the buffer end are cut there - the tail length is the
 * caller's stated decision, not an accident here. The limiter is
 * stereo-linked with instant attack and an 80-millisecond release:
 * the envelope is never below the sample it judges, so no output
 * sample passes the ceiling, and a mix already under it is untouched
 * sample for sample.
 */
export const mixdown = (
  length: number,
  parts: readonly MixPart[],
  spec: MasterSpec,
  sampleRate: SampleRate,
): { readonly left: Float32Array; readonly right: Float32Array } => {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const delayLeft = new Float32Array(length);
  const delayRight = new Float32Array(length);
  const reverbLeft = new Float32Array(length);
  const reverbRight = new Float32Array(length);
  for (const part of parts) {
    const sourceLeft =
      part.channels.kind === 'mono' ? part.channels.samples : part.channels.left;
    const sourceRight =
      part.channels.kind === 'mono' ? part.channels.samples : part.channels.right;
    const count = Math.min(sourceLeft.length, sourceRight.length);
    for (let i = 0; i < count; i += 1) {
      const at = part.startSample + i;
      if (at >= 0 && at < length) {
        const l = (sourceLeft[i] ?? 0) * part.gainLeft;
        const r = (sourceRight[i] ?? 0) * part.gainRight;
        left[at] = (left[at] ?? 0) + l;
        right[at] = (right[at] ?? 0) + r;
        delayLeft[at] = (delayLeft[at] ?? 0) + l * part.delaySend;
        delayRight[at] = (delayRight[at] ?? 0) + r * part.delaySend;
        reverbLeft[at] = (reverbLeft[at] ?? 0) + l * part.reverbSend;
        reverbRight[at] = (reverbRight[at] ?? 0) + r * part.reverbSend;
      }
    }
  }
  addDelay(left, delayLeft, spec, sampleRate);
  addDelay(right, delayRight, spec, sampleRate);
  addReverb(left, reverbLeft, spec, sampleRate, 0);
  addReverb(right, reverbRight, spec, sampleRate, 23);
  const release = Math.exp(-1 / (sampleRate * 0.08));
  let envelope = 0;
  for (let i = 0; i < length; i += 1) {
    const l = left[i] ?? 0;
    const r = right[i] ?? 0;
    envelope = Math.max(Math.abs(l), Math.abs(r), envelope * release);
    const gain = envelope > spec.limiterCeiling ? spec.limiterCeiling / envelope : 1;
    left[i] = clampSample(l * gain);
    right[i] = clampSample(r * gain);
  }
  return { left, right };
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
