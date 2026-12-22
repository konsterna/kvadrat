import type { ChordQuality, ChordSymbol, Key, PitchClass, TimeSignature } from '@kvadrat/domain/music';
import { isPitchClass, parseTimeSignature } from '@kvadrat/domain/music';
import type { DurationTicks, Pitch } from '@kvadrat/domain/primitives';
import { isDurationTicks, isPitch } from '@kvadrat/domain/primitives';
import * as E from 'fp-ts/lib/Either.js';
import { pipe } from 'fp-ts/lib/function.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { ErrorPath, NotationError, ParseResult } from './json-errors.ts';
import { notationError } from './json-errors.ts';

/**
 * The semitone of each natural letter, C as 0.
 */
const LETTER_SEMITONES: readonly { readonly letter: string; readonly semitone: number }[] = [
  { letter: 'C', semitone: 0 },
  { letter: 'D', semitone: 2 },
  { letter: 'E', semitone: 4 },
  { letter: 'F', semitone: 5 },
  { letter: 'G', semitone: 7 },
  { letter: 'A', semitone: 9 },
  { letter: 'B', semitone: 11 },
];

const ROOT_PATTERN = /^([A-G])(#|b)?$/;
const PITCH_PATTERN = /^([A-G])(#|b)?([0-8])$/;
const KEY_PATTERN = /^([A-G](?:#|b)?) (major|minor)$/;
const TIME_SIGNATURE_PATTERN = /^([1-9]|[12][0-9]|3[0-2])\/(2|4|8)$/;
// The schema's alternation, longest quality first, so "m7b5" never reads
// as "m7" with something left over.
const CHORD_SYMBOL_PATTERN =
  /^([A-G](?:#|b)?)(mMaj7|maj9|maj7|m7b5|dim7|dim|aug|sus2|sus4|add9|m9|m7|m6|m|9|7|6|5)?(?:\/([A-G](?:#|b)?))?$/;

/**
 * The semitone a letter and accidental spell, unwrapped: C flat is -1 and
 * B sharp is 12, because a pitch needs the octave arithmetic exact and a
 * pitch class wraps it afterwards.
 */
const spelledSemitone = (letter: string, accidental: string | undefined): Option<number> => {
  const natural = LETTER_SEMITONES.find((candidate) => candidate.letter === letter);
  return natural === undefined
    ? O.none
    : O.some(natural.semitone + (accidental === '#' ? 1 : accidental === 'b' ? -1 : 0));
};

/**
 * The pitch class a root spelling sounds, `F#` and `Gb` alike, absent when
 * the text is not a root. Spelling is this format's concern; the domain
 * keeps the sounding pitch.
 */
export const spelledPitchClass = (root: string): Option<PitchClass> => {
  const match = ROOT_PATTERN.exec(root);
  const letter = match?.[1];
  if (letter === undefined) {
    return O.none;
  }
  return pipe(
    spelledSemitone(letter, match?.[2]),
    O.chain((semitone) => {
      const wrapped = ((semitone % 12) + 12) % 12;
      return isPitchClass(wrapped) ? O.some(wrapped) : O.none;
    }),
  );
};

/**
 * The MIDI note number a pitch name sounds, absent when the text is not a
 * pitch name. Deliberately a bare number: `Cb0` spells 11, and whether
 * that is inside C0 to B8 is the semantic rule the caller reports.
 */
export const spelledPitch = (name: string): Option<number> => {
  const match = PITCH_PATTERN.exec(name);
  const letter = match?.[1];
  const octave = match?.[3];
  if (letter === undefined || octave === undefined) {
    return O.none;
  }
  return pipe(
    spelledSemitone(letter, match?.[2]),
    O.map((semitone) => (Number(octave) + 1) * 12 + semitone),
  );
};

/**
 * Parses a time signature string, `"<numerator>/<denominator>"` with a
 * numerator of 1 to 32 and a denominator of 2, 4, or 8. There is no list of
 * known meters, and nothing is trimmed or repaired into one: the accepted
 * strings are exactly the schema pattern's.
 */
export const parseTimeSignatureString = (
  path: ErrorPath,
  text: string,
): ParseResult<NotationError, TimeSignature> => {
  const match = TIME_SIGNATURE_PATTERN.exec(text);
  const numerator = match?.[1];
  const denominator = match?.[2];
  if (numerator === undefined || denominator === undefined) {
    return E.left([notationError(path, { kind: 'invalid-time-signature', text })]);
  }
  const parsed = parseTimeSignature(Number(numerator), Number(denominator));
  return E.isRight(parsed)
    ? E.right(parsed.right)
    : E.left([notationError(path, { kind: 'invalid-time-signature', text })]);
};

/**
 * Parses one pitch name in scientific pitch notation, `C4` middle C. A name
 * that is not a pitch is structural; a name that sounds outside C0 to B8
 * once its accidental is applied, `Cb0` or `B#8`, is the semantic rule of
 * `docs/json-format.md` section 9.
 */
export const parsePitchName = (path: ErrorPath, text: string): ParseResult<NotationError, Pitch> => {
  const sounding = spelledPitch(text);
  if (O.isNone(sounding)) {
    return E.left([notationError(path, { kind: 'invalid-pitch-name', text })]);
  }
  return isPitch(sounding.value)
    ? E.right(sounding.value)
    : E.left([notationError(path, { kind: 'pitch-out-of-range', token: text, name: text })]);
};

/**
 * Parses a stated key, `"A minor"` or `"F# major"`. Guidance only; a key
 * never transposes, generates, or rewrites notes.
 */
export const parseKeyName = (path: ErrorPath, text: string): ParseResult<NotationError, Key> => {
  const match = KEY_PATTERN.exec(text);
  const root = match?.[1] === undefined ? O.none : spelledPitchClass(match[1]);
  const mode = match?.[2];
  if (O.isNone(root) || (mode !== 'major' && mode !== 'minor')) {
    return E.left([notationError(path, { kind: 'invalid-key-name', text })]);
  }
  return E.right({ root: root.value, mode });
};

/**
 * The chord qualities JSON spells with a suffix; the plain triad has none
 * and is the domain's `major`.
 */
const SPELLED_QUALITIES: readonly ChordQuality[] = [
  'm', 'maj7', 'm7', '7', 'm7b5', 'dim', 'dim7', 'aug', 'sus2', 'sus4', '6', 'm6', '9', 'm9',
  'maj9', 'add9', '5', 'mMaj7',
];

/**
 * Type predicate for a spelled quality, so the regular expression's
 * alternation and the domain union are checked against each other rather
 * than asserted.
 */
const isSpelledQuality = (text: string): text is ChordQuality =>
  SPELLED_QUALITIES.some((quality) => quality === text);

/**
 * Parses one chord symbol: a root, an optional quality from the fixed
 * version 1 list, and an optional slash bass, as in `F#m7b5` or `C/E`. No
 * suffix is the plain triad. Continuation and `N.C.` are chord bar slots,
 * not symbols, and are rejected here.
 */
export const parseChordSymbol = (
  path: ErrorPath,
  text: string,
): ParseResult<NotationError, ChordSymbol> => {
  const invalid: ParseResult<NotationError, ChordSymbol> = E.left([
    notationError(path, { kind: 'invalid-chord-symbol', text }),
  ]);
  const match = CHORD_SYMBOL_PATTERN.exec(text);
  const root = match?.[1] === undefined ? O.none : spelledPitchClass(match[1]);
  if (O.isNone(root)) {
    return invalid;
  }
  const spelled = match?.[2];
  const quality: Option<ChordQuality> =
    spelled === undefined ? O.some('major') : isSpelledQuality(spelled) ? O.some(spelled) : O.none;
  const bassText = match?.[3];
  const bass: Option<Option<PitchClass>> =
    bassText === undefined ? O.some(O.none) : pipe(spelledPitchClass(bassText), O.map(O.some));
  return O.isSome(quality) && O.isSome(bass)
    ? E.right({ root: root.value, quality: quality.value, bass: bass.value })
    : invalid;
};

/**
 * How a duration is spelled in note notation: a note value, its dotted
 * form, or a triplet. `1n` is always a whole note, never one bar.
 */
export type DurationSpelling =
  | '1n' | '1n.' | '2n' | '2n.' | '4n' | '4n.' | '8n' | '8n.'
  | '16n' | '16n.' | '32n' | '32n.' | '2t' | '4t' | '8t' | '16t';

/**
 * One legal duration: its spelling and its exact length in ticks at PPQ
 * 480. Every legal duration is a whole number of ticks, triplets included,
 * with no rounding anywhere.
 */
export type NotationDuration = {
  readonly spelling: DurationSpelling;
  readonly ticks: DurationTicks;
};

/**
 * Brands a duration the table below states. Reaching the throw is a
 * programmer bug in the table, not bad input.
 */
const durationOf = (spelling: DurationSpelling, ticks: number): NotationDuration => {
  if (!isDurationTicks(ticks)) {
    throw new Error(`Duration ${spelling} was not a duration: ${String(ticks)}`);
  }
  return { spelling, ticks };
};

/**
 * Every legal duration, longest straight value first. A dotted value is
 * half again as long; a triplet is two thirds of its straight value, so
 * three `8t` events fill one quarter.
 */
export const NOTATION_DURATIONS: readonly NotationDuration[] = [
  durationOf('1n', 1920),
  durationOf('1n.', 2880),
  durationOf('2n', 960),
  durationOf('2n.', 1440),
  durationOf('4n', 480),
  durationOf('4n.', 720),
  durationOf('8n', 240),
  durationOf('8n.', 360),
  durationOf('16n', 120),
  durationOf('16n.', 180),
  durationOf('32n', 60),
  durationOf('32n.', 90),
  durationOf('2t', 640),
  durationOf('4t', 320),
  durationOf('8t', 160),
  durationOf('16t', 80),
];

/**
 * The duration a token spells, absent when the token is not a duration.
 */
export const durationSpellingOf = (token: string): Option<NotationDuration> =>
  O.fromNullable(NOTATION_DURATIONS.find((duration) => duration.spelling === token));

/**
 * One fraction component as written: ASCII digits, no leading zero,
 * at most four digits so the arithmetic stays bounded and small.
 * Structural decomposition, as everywhere in this notation.
 */
const fractionComponent = (text: string): Option<number> =>
  text.length >= 1 &&
  text.length <= 4 &&
  !text.startsWith('0') &&
  Array.from(text).every((character) => '0123456789'.includes(character))
    ? O.some(Number(text))
    : O.none;

/**
 * The ticks a fraction duration token spells, absent when the token
 * is not one: `<numerator>/<denominator>n`, that fraction of a whole
 * note (1920 ticks), stated so any exact length is representable
 * (ADR 0048) — a draft's 210-tick eighth is `7/64n`, its 100-tick
 * sixteenth `5/96n`. The fraction need not be reduced (`14/128n`
 * reads too), but it must land on a whole number of ticks, at least
 * one, inside the domain's duration bounds; anything else is not a
 * duration token, and the notation layer names it an invalid token.
 */
export const fractionDurationOf = (token: string): Option<DurationTicks> => {
  const [numeratorText, denominatorText, ...extra] = token.split('/');
  if (numeratorText === undefined || denominatorText === undefined || extra.length > 0) {
    return O.none;
  }
  if (!denominatorText.endsWith('n')) {
    return O.none;
  }
  const numerator = fractionComponent(numeratorText);
  const denominator = fractionComponent(denominatorText.slice(0, -1));
  if (O.isNone(numerator) || O.isNone(denominator)) {
    return O.none;
  }
  const ticks = (1920 * numerator.value) / denominator.value;
  return Number.isInteger(ticks) && isDurationTicks(ticks)
    ? O.some(ticks)
    : O.none;
};

/**
 * A tick count as its fraction spelling, reduced: the exporter's
 * fallback where no named duration (or sum the decomposition
 * prefers) states the span. The denominator is never 1 in the
 * reduced form of a span the named table missed, except a whole
 * number of whole notes past one, which spells `2/1n` and stays
 * distinct from `2n`.
 */
export const fractionSpellingOf = (ticks: number): string => {
  /** The greatest common divisor of two positive counts. */
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const divisor = gcd(ticks, 1920);
  return `${String(ticks / divisor)}/${String(1920 / divisor)}n`;
};
