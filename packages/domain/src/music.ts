import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { DomainError } from './errors.js';
import type { DurationTicks, Pitch, Swing, Tick } from './primitives.js';
import { isDurationTicks, isTick, PPQ } from './primitives.js';

/**
 * The beat unit of a meter: a half, quarter, or eighth note. The
 * denominator stops at 8 because a beat finer than an eighth is a
 * subdivision, not a meter.
 */
export type TimeSignatureDenominator = 2 | 4 | 8;

/**
 * One meter for a whole song: a numerator from 1 to 32 over a
 * denominator of 2, 4, or 8. There is no list of known meters;
 * everything bar-shaped derives from these two numbers by formula.
 * Construct it through {@link parseTimeSignature}.
 */
export type TimeSignature = {
  readonly numerator: number;
  readonly denominator: TimeSignatureDenominator;
};

/**
 * 4/4, the meter a song has when it states none.
 */
export const DEFAULT_TIME_SIGNATURE: TimeSignature = { numerator: 4, denominator: 4 };

/**
 * Type predicate for the three legal denominators.
 */
const isDenominator = (value: number): value is TimeSignatureDenominator =>
  value === 2 || value === 4 || value === 8;

/**
 * Parses a meter. A non-integer or out-of-bound numerator and an
 * illegal denominator are the same error, `invalid-time-signature`
 * carrying both numbers as written, because a meter is one musical
 * fact and the message should quote it whole.
 */
export const parseTimeSignature = (
  numerator: number,
  denominator: number,
): Either<DomainError, TimeSignature> =>
  Number.isSafeInteger(numerator) &&
  numerator >= 1 &&
  numerator <= 32 &&
  isDenominator(denominator)
    ? E.right({ numerator, denominator })
    : E.left({ kind: 'invalid-time-signature', numerator, denominator });

/**
 * Brands a duration a formula in this module has already proven.
 * Reaching the throw is a programmer bug, not bad input.
 */
const durationOfProven = (value: number): DurationTicks => {
  if (!isDurationTicks(value)) {
    throw new Error(`Proven duration was not a duration: ${String(value)}`);
  }
  return value;
};

/**
 * Brands a tick a formula in this module has already proven. Reaching
 * the throw is a programmer bug, not bad input.
 */
const tickOfProven = (value: number): Tick => {
  if (!isTick(value)) {
    throw new Error(`Proven tick was not a tick: ${String(value)}`);
  }
  return value;
};

/**
 * One beat, the denominator unit, in ticks: 960 in 2/2, 480 in 5/4,
 * 240 in 13/8. Every denominator divides a whole note of 1920 ticks,
 * so the result is always whole.
 */
export const beatTicks = (signature: TimeSignature): DurationTicks =>
  durationOfProven((4 * PPQ) / signature.denominator);

/**
 * One bar in ticks, `numerator * 1920 / denominator` at PPQ 480, whole
 * for every legal meter with no rounding anywhere.
 */
export const barTicks = (signature: TimeSignature): DurationTicks =>
  durationOfProven(signature.numerator * beatTicks(signature));

/**
 * The tick a count of bars after the start. Callers parse bar counts
 * first; this stays total for a bare number by reading a fractional
 * count as the whole bars it contains and a negative or non-finite
 * count as the start, and by clamping to the last safe tick.
 */
export const barsToTicks = (signature: TimeSignature, bars: number): Tick =>
  tickOfProven(
    Math.min(
      (Number.isFinite(bars) ? Math.max(0, Math.trunc(bars)) : 0) * barTicks(signature),
      Number.MAX_SAFE_INTEGER,
    ),
  );

/**
 * A note name without its octave, 0 for C through 11 for B. Spelling
 * is a format concern: F sharp and G flat are both 6 here.
 */
export type PitchClass = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;

/**
 * Type predicate for the twelve pitch classes.
 */
export const isPitchClass = (value: number): value is PitchClass =>
  Number.isSafeInteger(value) && value >= 0 && value <= 11;

/**
 * Parses untrusted input into a {@link PitchClass}, rejecting
 * non-integers rather than rounding them.
 */
export const parsePitchClass = (value: number): Either<DomainError, PitchClass> => {
  if (!Number.isInteger(value)) {
    return E.left({ kind: 'not-an-integer', field: 'pitchClass', value });
  }
  return isPitchClass(value)
    ? E.right(value)
    : E.left({ kind: 'out-of-range', field: 'pitchClass', value, min: 0, max: 11 });
};

/**
 * The pitch class a pitch sounds, C as 0 in every octave.
 */
export const pitchClassOf = (pitch: Pitch): PitchClass => {
  const value = pitch % 12;
  if (!isPitchClass(value)) {
    throw new Error(`Pitch class out of range: ${String(value)}`);
  }
  return value;
};

/**
 * The two modes a stated key can have in version 1.
 */
export type KeyMode = 'major' | 'minor';

/**
 * A song's stated key. Semantic guidance for people and agents: it
 * never transposes, generates, or rewrites notes.
 */
export type Key = { readonly root: PitchClass; readonly mode: KeyMode };

/**
 * The fixed version 1 chord qualities. `major` is the plain triad JSON
 * spells with no suffix; the rest keep their chord-symbol spelling, so
 * a format layer translates names, not meanings.
 */
export type ChordQuality =
  | 'major'
  | 'm'
  | 'maj7'
  | 'm7'
  | '7'
  | 'm7b5'
  | 'dim'
  | 'dim7'
  | 'aug'
  | 'sus2'
  | 'sus4'
  | '6'
  | 'm6'
  | '9'
  | 'm9'
  | 'maj9'
  | 'add9'
  | '5'
  | 'mMaj7';

/**
 * One chord symbol: root, quality, and an optional slash bass. Guidance
 * only; chords do not silently rewrite notes.
 */
export type ChordSymbol = {
  readonly root: PitchClass;
  readonly quality: ChordQuality;
  readonly bass: Option<PitchClass>;
};

/**
 * One chord slot of a bar. A bar has one slot, covering the whole bar,
 * or one slot per beat. `continuation` carries the previous slot's
 * state through this slot, across bar and section boundaries where the
 * chain is unbroken; `no-chord` is a state like any chord, so a
 * continuation after it continues having no chord. Whether a
 * continuation has anything to continue is a project rule, not a
 * property of the slot.
 */
export type ChordSlot =
  | { readonly kind: 'chord'; readonly chord: ChordSymbol }
  | { readonly kind: 'continuation' }
  | { readonly kind: 'no-chord' };

/**
 * The twelve drum sounds, in layout order, identical in both kits.
 * Patterns reference sounds, so switching kits never changes a pattern.
 */
export const DRUM_SOUNDS = [
  'kick',
  'snare',
  'clap',
  'rim',
  'hat',
  'open-hat',
  'tom-high',
  'tom-mid',
  'tom-low',
  'crash',
  'ride',
  'shaker',
] as const;

/**
 * One of the twelve sounds of a drum kit.
 */
export type DrumSound = (typeof DRUM_SOUNDS)[number];

/**
 * What a chip track is for. Guidance for colors, defaults, and agents;
 * no chip role changes behavior.
 */
export type ChipRole = 'lead' | 'harmony' | 'arp' | 'bass' | 'pad' | 'noise' | 'other';

/**
 * What any track is for. Only `drums` changes behavior, and a project
 * has at most one drum track.
 */
export type TrackRole = ChipRole | 'drums';

/**
 * The two built-in drum kits: sampled acoustic and synthesized
 * electronic, with identical layouts and names, selected per project.
 */
export type DrumKit = 'acoustic' | 'electronic';

/**
 * How far swing delays every odd sixteenth note, in ticks:
 * `swing / 100 * 40` at PPQ 480, from straight at 0 to the last
 * eighth-note triplet position at 100. Deliberately a bare, possibly
 * fractional number, not a tick: swing is a rendering rule, never
 * baked into note positions, and a renderer converts an absolute
 * position to samples once, so rounding here would only add drift.
 */
export const swingDelayTicks = (swing: Swing): number => (swing / 100) * 40;
