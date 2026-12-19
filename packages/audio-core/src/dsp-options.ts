import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';

declare const sampleRateBrand: unique symbol;
declare const seedBrand: unique symbol;

/**
 * A render sample rate in hertz, a whole number from 8000 to 192000.
 * Every envelope, filter, delay, and noise clock in the core derives
 * from this value, so a song sounds the same at any legal rate.
 * Construct it through {@link parseSampleRate}.
 */
export type SampleRate = number & { readonly [sampleRateBrand]: 'SampleRate' };

/**
 * The deterministic seed every noise source in a render derives from:
 * a whole number from 0 to 2^32 - 1. Same project, rate, and seed
 * give the same samples, noise included; there is no ambient
 * randomness anywhere in the core.
 */
export type Seed = number & { readonly [seedBrand]: 'Seed' };

/**
 * Why a DSP option was refused. Options are parsed at the boundary
 * like every other input, never repaired silently.
 */
export type DspOptionError =
  | { readonly kind: 'invalid-sample-rate'; readonly value: number }
  | { readonly kind: 'invalid-seed'; readonly value: number };

/**
 * Type predicate for a legal sample rate in hertz.
 */
const isSampleRate = (value: number): value is SampleRate =>
  Number.isSafeInteger(value) && value >= 8000 && value <= 192000;

/**
 * Type predicate for a legal 32-bit seed.
 */
const isSeed = (value: number): value is Seed =>
  Number.isSafeInteger(value) && value >= 0 && value <= 0xffffffff;

/**
 * Parses untrusted input into a {@link SampleRate}. A browser's
 * `AudioContext` rate and the usual export rates are all legal; a
 * fractional or absurd rate is refused by name.
 */
export const parseSampleRate = (value: number): Either<DspOptionError, SampleRate> =>
  isSampleRate(value) ? E.right(value) : E.left({ kind: 'invalid-sample-rate', value });

/**
 * Parses untrusted input into a {@link Seed}.
 */
export const parseSeed = (value: number): Either<DspOptionError, Seed> =>
  isSeed(value) ? E.right(value) : E.left({ kind: 'invalid-seed', value });

/**
 * Brands a seed this module states as a documented default. Reaching
 * the throw is a programmer bug, not bad input.
 */
const seedOfProven = (value: number): Seed => {
  if (!isSeed(value)) {
    throw new Error(`Proven seed was not a seed: ${String(value)}`);
  }
  return value;
};

/**
 * The seed a render uses when nobody states one. Fixed forever, so a
 * song exported today and next year is the same file.
 */
export const DEFAULT_SEED: Seed = seedOfProven(0x6b766164);

/**
 * The sound character of the chip DSP, as typed data rather than
 * constants buried in the oscillators, so a future editor can offer
 * it without changing the DSP. Version 1 stores none of this in the
 * project, the binary format, or JSON: a render takes it as an
 * option, and {@link DEFAULT_DSP_CHARACTER} is what playback and WAV
 * export use, which is what keeps a version 1 song sounding the same
 * everywhere. If character ever becomes a project setting, that is a
 * format version decision, not a field quietly added here.
 *
 * - `pulseEdges`: `band-limited` corrects each pulse edge with a
 *   polyBLEP residual so high notes do not fold their harmonics back
 *   as harsh inharmonic aliasing; `naive` is the raw stepped edge.
 * - `triangleShape`: the authentic 4-bit, 16-level stepped triangle,
 *   or a smooth one.
 * - `volumeQuantization`: envelope and velocity together snapped to
 *   16 levels, as the hardware had, or smooth.
 * - `noiseMode`: the 15-bit LFSR with its long sequence, or the short
 *   metallic cycle. The version 1 preset has no noise mode field, so
 *   this is a render-wide character choice until a format decision
 *   says otherwise.
 * - `highNoteDamping`: a gentle level rolloff above 4 kHz so very
 *   high chip notes sit in a pop mix instead of piercing it, or none.
 * - `volumeSmoothingMs`: the one-pole time constant, in milliseconds,
 *   that turns a 60 Hz volume step into a short ramp instead of a
 *   click. 0 is instant. Non-finite or negative values read as 0.
 * - `voiceLowpassHz`: a gentle one-pole lowpass per chip voice, in
 *   hertz, the console's analog output stage in spirit. At or above
 *   half the sample rate it does nothing.
 */
export type DspCharacter = {
  readonly pulseEdges: 'band-limited' | 'naive';
  readonly triangleShape: 'stepped-4-bit' | 'smooth';
  readonly volumeQuantization: 'four-bit' | 'smooth';
  readonly noiseMode: 'long' | 'short';
  readonly highNoteDamping: 'gentle' | 'none';
  readonly volumeSmoothingMs: number;
  readonly voiceLowpassHz: number;
};

/**
 * The adopted middle character: authentic waveforms, duties, 4-bit
 * volume steps, stepped triangle, and LFSR noise, with the harsh
 * part of the hardware taken out - band-limited pulse edges instead
 * of high-note aliasing, a millisecond of volume smoothing instead
 * of clicks, a gentle output lowpass, and high notes eased back.
 * Character, not emulation of a specific console.
 */
export const DEFAULT_DSP_CHARACTER: DspCharacter = {
  pulseEdges: 'band-limited',
  triangleShape: 'stepped-4-bit',
  volumeQuantization: 'four-bit',
  noiseMode: 'long',
  highNoteDamping: 'gentle',
  volumeSmoothingMs: 1.2,
  voiceLowpassHz: 14000,
};

/**
 * The envelope and expression update rate in frames per second. The
 * domain defines an envelope frame as 1/60 second independent of
 * tempo, so this is a definition, not a tuning choice.
 */
export const FRAMES_PER_SECOND = 60;
