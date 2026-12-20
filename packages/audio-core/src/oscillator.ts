import type { DutyCycle, Envelope, Preset } from '@kvadrat/domain/preset';
import type { Pitch, Velocity } from '@kvadrat/domain/primitives';
import { pipe } from 'fp-ts/lib/function.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { DspCharacter } from './dsp-options.ts';
import { FRAMES_PER_SECOND } from './dsp-options.ts';

/**
 * The frequency in hertz of a MIDI pitch, fractional pitches allowed
 * because cents, vibrato, and pitch envelopes land between notes.
 * A4 (69) is 440 hertz, equal temperament.
 */
export const midiToFrequency = (pitch: number): number => 440 * 2 ** ((pitch - 69) / 12);

/**
 * The value an envelope states at a frame: its own value inside the
 * envelope, the looped value past the end when it loops, and the last
 * value held when it does not. Frames before zero read as frame zero.
 * No interpolation: a frame is the hardware's own update step, and
 * the click a step would make is the volume smoothing's job, not a
 * reason to invent values the author never wrote.
 */
export const envelopeValueAt = <T>(envelope: Envelope<T>, frame: number): T => {
  const values = envelope.values;
  const last = values[values.length - 1];
  if (last === undefined) {
    throw new Error('An envelope is never empty; its parser says so');
  }
  const at = Math.max(0, Math.trunc(frame));
  if (at < values.length) {
    return values[at] ?? last;
  }
  return pipe(
    envelope.loopStart,
    O.match(
      () => last,
      (loopStart) =>
        values[loopStart + ((at - values.length) % (values.length - loopStart))] ?? last,
    ),
  );
};

/**
 * A 4-bit envelope value (0 to 15) and a velocity (1 to 127) as one
 * linear volume from 0 to 1. Four-bit snaps the product back to 16
 * levels, so velocity chooses among the hardware's steps rather than
 * sneaking smooth gain in beside them; a stated nonzero sound can
 * quantize to silence only when both envelope and velocity are at
 * their floor, which is the hardware truth too.
 */
export const quantizeVolume = (
  envelopeValue: number,
  velocity: number,
  quantization: DspCharacter['volumeQuantization'],
): number => {
  const smooth = (envelopeValue / 15) * (velocity / 127);
  return quantization === 'four-bit' ? Math.round(smooth * 15) / 15 : smooth;
};

/**
 * The polyBLEP residual of a unit step at phase 0, for a phase
 * increment per sample: nonzero only within one sample of the edge,
 * where it replaces the step with the band-limited transition a
 * sampled edge should have had.
 */
const polyBlep = (phase: number, increment: number): number => {
  if (phase < increment) {
    const t = phase / increment;
    return t + t - t * t - 1;
  }
  if (phase > 1 - increment) {
    const t = (phase - 1) / increment;
    return t * t + t + t + 1;
  }
  return 0;
};

/**
 * One pulse sample from -1 to 1 at a phase in cycles (0 to 1), a duty
 * cycle in percent, and the phase increment per sample the
 * band-limiting needs. The wave is centered - its mean is zero at
 * every duty, so no DC rides the mix and eats limiter headroom - and
 * scaled so its larger side peaks at 1, which makes a narrow pulse
 * quieter than a square, as it should be.
 */
export const pulseSample = (
  phase: number,
  duty: DutyCycle,
  increment: number,
  edges: DspCharacter['pulseEdges'],
): number => {
  const width = duty / 100;
  const wrapped = phase - Math.floor(phase);
  const naive = wrapped < width ? 1 : -1;
  const corrected =
    edges === 'band-limited' && increment > 0 && increment < 0.5
      ? naive +
        polyBlep(wrapped, increment) -
        polyBlep((wrapped - width + 1) % 1, increment)
      : naive;
  const dc = 2 * width - 1;
  return (corrected - dc) / (1 + Math.abs(dc));
};

/**
 * The 32 steps of the 4-bit triangle, 15 down to 0 and back, as the
 * hardware sequenced them: 16 distinct levels, the extremes held for
 * two steps.
 */
const TRIANGLE_STEPS: readonly number[] = [
  ...Array.from({ length: 16 }, (_, i) => 15 - i),
  ...Array.from({ length: 16 }, (_, i) => i),
];

/**
 * One triangle sample from -1 to 1 at a phase in cycles. Stepped is
 * the 4-bit sequence, starting at the top; smooth is the ideal
 * triangle on the same phase, so switching character changes the
 * grain, not the timing.
 */
export const triangleSample = (
  phase: number,
  shape: DspCharacter['triangleShape'],
): number => {
  const wrapped = phase - Math.floor(phase);
  if (shape === 'stepped-4-bit') {
    return (TRIANGLE_STEPS[Math.min(31, Math.trunc(wrapped * 32))] ?? 0) / 7.5 - 1;
  }
  return wrapped < 0.5 ? 1 - 4 * wrapped : 4 * wrapped - 3;
};

/**
 * The next state of the 15-bit noise LFSR. Long mode feeds back bits
 * 0 and 1, the long pseudo-random sequence; short mode feeds back
 * bits 0 and 6, the short metallic cycle that sounds like a pitched
 * buzz. A nonzero state never reaches zero; zero, which no seed here
 * produces, is read as 1 rather than locking the noise silent.
 */
export const nextLfsrState = (state: number, mode: DspCharacter['noiseMode']): number => {
  const current = state & 0x7fff;
  const safe = current === 0 ? 1 : current;
  const tap = mode === 'long' ? 1 : 6;
  const feedback = (safe ^ (safe >> tap)) & 1;
  return (safe >> 1) | (feedback << 14);
};

/**
 * What a chip voice sounds during one 1/60-second frame: its
 * frequency in hertz (musical, before any sample-rate clamp), its
 * linear volume from 0 to 1, and its duty cycle when it is a pulse.
 * All expression updates on frame boundaries, as the hardware's did.
 */
export type VoiceFrameParameters = {
  readonly frequencyHz: number;
  readonly volume: number;
  readonly duty: Option<DutyCycle>;
};

/**
 * The vibrato offset in cents at a frame: nothing before the delay,
 * then a sine from phase zero, so the note never jumps when vibrato
 * starts. Depth is stated, not ramped in further; the sine's own
 * start is the ramp.
 */
const vibratoCents = (preset: Preset, frame: number): number =>
  pipe(
    preset.vibrato,
    O.match(
      () => 0,
      (vibrato) =>
        frame < vibrato.delayFrames
          ? 0
          : vibrato.depthCents *
            Math.sin(
              (2 * Math.PI * vibrato.rateHz * (frame - vibrato.delayFrames)) /
                FRAMES_PER_SECOND,
            ),
    ),
  );

/**
 * The arpeggio offset in semitones at a frame, cycled while held.
 */
const arpeggioSemitones = (preset: Preset, frame: number): number =>
  pipe(
    preset.arpeggio,
    O.match(
      () => 0,
      (arpeggio) =>
        arpeggio.semitones[
          Math.trunc(frame / arpeggio.framesPerStep) % arpeggio.semitones.length
        ] ?? 0,
    ),
  );

/**
 * The parameters of one frame of a held note: written pitch plus
 * arpeggio semitones, pitch-envelope cents, and vibrato; volume from
 * the volume envelope (full when absent) and velocity under the
 * character's quantization; duty from the duty envelope when the
 * pulse has one, else the preset's duty.
 */
export const voiceFrameParameters = (
  preset: Preset,
  pitch: Pitch,
  velocity: Velocity,
  frame: number,
  character: DspCharacter,
): VoiceFrameParameters => {
  const at = Math.max(0, Math.trunc(frame));
  const voice = preset.voice;
  const cents =
    pipe(
      preset.pitchEnvelope,
      O.match(
        () => 0,
        (envelope) => envelopeValueAt(envelope, at),
      ),
    ) + vibratoCents(preset, at);
  const envelopeValue = pipe(
    preset.volumeEnvelope,
    O.match(
      () => 15,
      (envelope) => envelopeValueAt(envelope, at),
    ),
  );
  return {
    frequencyHz: midiToFrequency(pitch + arpeggioSemitones(preset, at) + cents / 100),
    volume: quantizeVolume(envelopeValue, velocity, character.volumeQuantization),
    duty:
      voice.kind === 'pulse'
        ? O.some(
            pipe(
              voice.dutyEnvelope,
              O.match(
                () => voice.duty,
                (envelope) => envelopeValueAt(envelope, at),
              ),
            ),
          )
        : O.none,
  };
};

/**
 * The gentle high-note level rolloff: full level to 4 kHz, then
 * easing back with the square root of frequency, never below about a
 * third, so a very high lead stays present without piercing. One
 * when the character asks for none.
 */
export const highNoteDamping = (
  frequencyHz: number,
  damping: DspCharacter['highNoteDamping'],
): number =>
  damping === 'none' || frequencyHz <= 4000
    ? 1
    : Math.max(0.35, Math.sqrt(4000 / frequencyHz));

/**
 * A one-pole lowpass coefficient for a cutoff in hertz at a sample
 * rate: `y += coefficient * (x - y)`. A cutoff at or above half the
 * rate, or a non-finite one, is 1, the filter doing nothing.
 */
export const lowpassCoefficient = (cutoffHz: number, sampleRate: number): number =>
  Number.isFinite(cutoffHz) && cutoffHz > 0 && cutoffHz < sampleRate / 2
    ? 1 - Math.exp((-2 * Math.PI * cutoffHz) / sampleRate)
    : 1;
