import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';

import type { DomainError } from './errors.ts';

declare const primitiveBrand: unique symbol;

/**
 * A branded primitive: the runtime value is plain, the brand records
 * that a parser has already proven its invariant.
 */
type Branded<Value, Brand extends string> = Value & {
  readonly [primitiveBrand]: Brand;
};

/**
 * Ticks per quarter note. 480 divides every legal note value, dotted
 * form, triplet, and bar at any denominator of 2, 4, or 8, so musical
 * time in the domain is always a whole number of ticks.
 */
export const PPQ = 480;

/**
 * An absolute musical position in ticks at {@link PPQ}, a non-negative
 * safe integer. Zero is the start of the song or clip it is relative
 * to. Construct it only through {@link parseTick} or tick arithmetic.
 */
export type Tick = Branded<number, 'Tick'>;

/**
 * A musical length in ticks at {@link PPQ}, a positive safe integer.
 * A duration of zero is unrepresentable: a note or bar that lasts no
 * time is a modeling error, not a value.
 */
export type DurationTicks = Branded<number, 'DurationTicks'>;

/**
 * Song tempo in quarter-note beats per minute, an integer from 40 to
 * 240, whatever the time signature.
 */
export type Tempo = Branded<number, 'Tempo'>;

/**
 * Swing amount, an integer from 0 (straight sixteenths) to 100 (the
 * odd sixteenth on the last eighth-note triplet position).
 */
export type Swing = Branded<number, 'Swing'>;

/**
 * Note or hit velocity, an integer from 1 to 127. Zero is a rest or an
 * absent hit, never a silent note.
 */
export type Velocity = Branded<number, 'Velocity'>;

/**
 * A mixer or effect level as an integer percent from 0 to 100.
 */
export type Percent = Branded<number, 'Percent'>;

/**
 * Stereo position, an integer from -100 (hard left) through 0 (center)
 * to 100 (hard right).
 */
export type Pan = Branded<number, 'Pan'>;

/**
 * How many bars something lasts, an integer from 1 to 64: the section
 * bound, and a safe bound for clips, whose own tighter limits the clip
 * constructors enforce.
 */
export type BarCount = Branded<number, 'BarCount'>;

/**
 * A 1-based bar number within a section, an integer from 1 to 64, as a
 * musician counts bars. The canonical model places clips at absolute
 * ticks, so this is for the layers that count bars for a person or an
 * author, such as a JSON override or a screen; distinct from
 * {@link BarCount} so a length can never be passed where a position
 * belongs.
 */
export type BarNumber = Branded<number, 'BarNumber'>;

/**
 * One of the 256 instrument preset slots of a project, an integer from
 * 0 to 255.
 */
export type PresetSlot = Branded<number, 'PresetSlot'>;

/**
 * A pitch as a MIDI note number from 12 (C0) to 119 (B8), with middle
 * C at 60. Spelling (F sharp against G flat) is a format concern; the
 * domain keeps the sounding pitch.
 */
export type Pitch = Branded<number, 'Pitch'>;

/**
 * A track, clip, placement, or preset name matching `[a-z][a-z0-9-]{0,31}`:
 * lowercase, hyphenated, at most 32 characters, so it is safe unquoted
 * in JSON keys, file names, and error messages alike.
 */
export type Identifier = Branded<string, 'Identifier'>;

/**
 * The length of a text in Unicode code points, which is how every text
 * limit in this project is counted: a title of 120 characters is 120
 * characters whatever script or symbol they are. JavaScript's `.length`
 * counts UTF-16 code units instead, so an astral-plane character counts
 * twice there and once here; JSON Schema `maxLength` counts code points,
 * and the domain, the parser, and the schema must refuse the same title.
 * Code points are not grapheme clusters: a letter and its combining mark
 * are two, as the schema counts them.
 */
export const codePointLength = (text: string): number => Array.from(text).length;

/**
 * Whether a number is a safe integer inside an inclusive range. Safe,
 * not merely integral, so tick arithmetic can never lose whole ticks.
 */
const isSafeIntegerIn = (value: number, min: number, max: number): boolean =>
  Number.isSafeInteger(value) && value >= min && value <= max;

/**
 * Type predicate carrying the {@link Tick} brand without an assertion.
 */
export const isTick = (value: number): value is Tick =>
  isSafeIntegerIn(value, 0, Number.MAX_SAFE_INTEGER);

/**
 * Type predicate carrying the {@link DurationTicks} brand.
 */
export const isDurationTicks = (value: number): value is DurationTicks =>
  isSafeIntegerIn(value, 1, Number.MAX_SAFE_INTEGER);

/**
 * Type predicate carrying the {@link Tempo} brand.
 */
export const isTempo = (value: number): value is Tempo => isSafeIntegerIn(value, 40, 240);

/**
 * Type predicate carrying the {@link Swing} brand.
 */
export const isSwing = (value: number): value is Swing => isSafeIntegerIn(value, 0, 100);

/**
 * Type predicate carrying the {@link Velocity} brand.
 */
export const isVelocity = (value: number): value is Velocity => isSafeIntegerIn(value, 1, 127);

/**
 * Type predicate carrying the {@link Percent} brand.
 */
export const isPercent = (value: number): value is Percent => isSafeIntegerIn(value, 0, 100);

/**
 * Type predicate carrying the {@link Pan} brand.
 */
export const isPan = (value: number): value is Pan => isSafeIntegerIn(value, -100, 100);

/**
 * Type predicate carrying the {@link BarCount} brand.
 */
export const isBarCount = (value: number): value is BarCount => isSafeIntegerIn(value, 1, 64);

/**
 * Type predicate carrying the {@link BarNumber} brand.
 */
export const isBarNumber = (value: number): value is BarNumber => isSafeIntegerIn(value, 1, 64);

/**
 * Type predicate carrying the {@link PresetSlot} brand.
 */
export const isPresetSlot = (value: number): value is PresetSlot =>
  isSafeIntegerIn(value, 0, 255);

/**
 * Type predicate carrying the {@link Pitch} brand.
 */
export const isPitch = (value: number): value is Pitch => isSafeIntegerIn(value, 12, 119);

/**
 * Builds the parser every integer primitive shares: non-integer input
 * is rejected as `not-an-integer`, never rounded, and an integer
 * outside the bound is `out-of-range` with the bound attached.
 */
const integerParser =
  <T extends number>(
    field: string,
    min: number,
    max: number,
    isValue: (value: number) => value is T,
  ) =>
  (value: number): Either<DomainError, T> => {
    if (!Number.isInteger(value)) {
      return E.left({ kind: 'not-an-integer', field, value });
    }
    return isValue(value)
      ? E.right(value)
      : E.left({ kind: 'out-of-range', field, value, min, max });
  };

/**
 * Parses untrusted input into a {@link Tick}.
 */
export const parseTick = integerParser('tick', 0, Number.MAX_SAFE_INTEGER, isTick);

/**
 * Parses untrusted input into a {@link DurationTicks}.
 */
export const parseDurationTicks = integerParser(
  'durationTicks',
  1,
  Number.MAX_SAFE_INTEGER,
  isDurationTicks,
);

/**
 * Parses untrusted input into a {@link Tempo}.
 */
export const parseTempo = integerParser('tempo', 40, 240, isTempo);

/**
 * Parses untrusted input into a {@link Swing}.
 */
export const parseSwing = integerParser('swing', 0, 100, isSwing);

/**
 * Parses untrusted input into a {@link Velocity}.
 */
export const parseVelocity = integerParser('velocity', 1, 127, isVelocity);

/**
 * Parses untrusted input into a {@link Percent}.
 */
export const parsePercent = integerParser('percent', 0, 100, isPercent);

/**
 * Parses untrusted input into a {@link Pan}.
 */
export const parsePan = integerParser('pan', -100, 100, isPan);

/**
 * Parses untrusted input into a {@link BarCount}.
 */
export const parseBarCount = integerParser('barCount', 1, 64, isBarCount);

/**
 * Parses untrusted input into a {@link BarNumber}.
 */
export const parseBarNumber = integerParser('barNumber', 1, 64, isBarNumber);

/**
 * Parses untrusted input into a {@link PresetSlot}.
 */
export const parsePresetSlot = integerParser('presetSlot', 0, 255, isPresetSlot);

/**
 * Parses untrusted input into a {@link Pitch}.
 */
export const parsePitch = integerParser('pitch', 12, 119, isPitch);

const IDENTIFIER_PATTERN = /^[a-z][a-z0-9-]{0,31}$/;

/**
 * Type predicate carrying the {@link Identifier} brand.
 */
export const isIdentifier = (value: string): value is Identifier =>
  IDENTIFIER_PATTERN.test(value);

/**
 * Parses untrusted input into an {@link Identifier}. Nothing is
 * lowercased, trimmed, or truncated into validity: a name that does
 * not match is an error naming the name as written.
 */
export const parseIdentifier = (value: string): Either<DomainError, Identifier> =>
  isIdentifier(value) ? E.right(value) : E.left({ kind: 'invalid-identifier', value });

/**
 * Brands a tick value the caller has already proven by construction.
 * Reaching the throw is a programmer bug in this module, not bad input,
 * which is why it is not a {@link DomainError}.
 */
const tickOfProven = (value: number): Tick => {
  if (!isTick(value)) {
    throw new Error(`Proven tick was not a tick: ${String(value)}`);
  }
  return value;
};

/**
 * The start of a song or clip, tick zero.
 */
export const ZERO_TICK: Tick = tickOfProven(0);

/**
 * The position a duration after a tick. Total: the sum of two safe
 * integers is clamped to the last safe tick rather than losing
 * precision, a bound no song at PPQ 480 can approach.
 */
export const addDuration = (tick: Tick, duration: DurationTicks): Tick =>
  tickOfProven(Math.min(tick + duration, Number.MAX_SAFE_INTEGER));
