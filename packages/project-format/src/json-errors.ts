import type { TimeSignature } from '@kvadrat/domain/music';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';

/**
 * Which validation layer of `docs/json-format.md` section 8 rejected a
 * document: JSON syntax, structural (the schema's types, fields, ranges,
 * and token syntax), or semantic (the rules that know the time signature,
 * the track list, and what a bar adds up to). Every error states its
 * layer, because the fix an author makes differs by layer.
 */
export type ErrorLayer = 'syntax' | 'structural' | 'semantic';

/**
 * Where an error is, in the author's own names: `clips.bass-a`,
 * `sections[2] ("chorus").overrides[0]`, `tracks[3] ("drums")`. A plain
 * string, built with {@link fieldPath}, {@link indexPath}, and
 * {@link namedIndexPath} so every layer spells a location the same way.
 */
export type ErrorPath = string;

/**
 * A field of a location: `clips` and `bass-a` give `clips.bass-a`.
 */
export const fieldPath = (parent: ErrorPath, field: string): ErrorPath => `${parent}.${field}`;

/**
 * An element of a location: `sections` and 2 give `sections[2]`.
 */
export const indexPath = (parent: ErrorPath, index: number): ErrorPath =>
  `${parent}[${String(index)}]`;

/**
 * An element the author named, with the name kept because an index alone
 * makes the author count: `sections[2] ("chorus")`.
 */
export const namedIndexPath = (parent: ErrorPath, index: number, name: string): ErrorPath =>
  `${indexPath(parent, index)} ("${name}")`;

/**
 * One error as data: the layer that failed, where, and a detail union
 * saying what was found and what was expected. Generic over the detail so
 * each part of the parser owns its own variants — notation here, the
 * structural and whole-song semantic rules in their own modules — and a
 * whole-song error type is the union of the details under this same
 * shape, rendered by composing the detail renderers. Nothing here is
 * prose: shells match on `detail.kind`, and messages are rendered.
 */
export type LocatedError<Detail> = {
  readonly layer: ErrorLayer;
  readonly path: ErrorPath;
  readonly detail: Detail;
};

/**
 * The errors of a failed parse: at least one, by construction. Independent
 * errors are collected and reported together where that helps the author;
 * a parse never continues past a structural failure that makes later
 * errors meaningless, and never repairs, pads, truncates, or guesses.
 */
export type ParseErrors<Error> = readonly [Error, ...(readonly Error[])];

/**
 * What a parser returns: the strict value, or every independent error it
 * found. Expected failure is data here, never a throw.
 */
export type ParseResult<Error, Value> = Either<ParseErrors<Error>, Value>;

/**
 * A collected error list as a result: no errors is the value, any error
 * is all of them.
 */
export const resultOrErrors = <Error, Value>(
  errors: readonly Error[],
  value: Value,
): ParseResult<Error, Value> => {
  const first = errors[0];
  return first === undefined ? E.right(value) : E.left([first, ...errors.slice(1)]);
};

/**
 * Many independent parses as one: every value when all succeed, and every
 * error of every failure, in order, when any fails. This is the collection
 * policy of `docs/json-format.md` section 9 in one function, for clips,
 * lanes, sections, and anything else whose errors do not depend on each
 * other.
 */
export const sequenceResults = <Error, Value>(
  results: readonly ParseResult<Error, Value>[],
): ParseResult<Error, readonly Value[]> =>
  resultOrErrors(
    results.flatMap((result) => (E.isLeft(result) ? result.left : [])),
    results.flatMap((result) => (E.isRight(result) ? [result.right] : [])),
  );

/**
 * Every way the notation of `docs/json-format.md` sections 2, 4, 5, and 6
 * can be wrong, one variant per rule, each keeping what was found and what
 * was expected so the message needs nothing re-derived.
 *
 * Token, slot, and step indexes are 0-based positions in the string as
 * written; messages count from 1, as a musician does. Bars are 1-based
 * within the clip. Tick amounts are exact and signed where direction
 * matters: a misplaced bar line's `differenceTicks` is positive when the
 * line falls past its boundary and negative when it falls before it, and a
 * length mismatch keeps both totals plus `firstBar`, the first bar after
 * the last correct bar line, which is as far as the notation itself
 * localizes the error.
 */
export type NotationErrorDetail =
  | { readonly kind: 'empty-notation' }
  | { readonly kind: 'invalid-token'; readonly token: string; readonly tokenIndex: number }
  | { readonly kind: 'unexpected-duration'; readonly token: string; readonly tokenIndex: number }
  | { readonly kind: 'invalid-velocity'; readonly token: string; readonly written: string }
  | { readonly kind: 'too-many-pitches'; readonly token: string; readonly count: number }
  | { readonly kind: 'pitch-out-of-range'; readonly token: string; readonly name: string }
  | { readonly kind: 'duplicate-pitch'; readonly token: string; readonly name: string }
  | { readonly kind: 'tie-without-previous'; readonly bar: number }
  | { readonly kind: 'tie-after-rest'; readonly bar: number }
  | {
      readonly kind: 'misplaced-bar-line';
      readonly bar: number;
      readonly timeSignature: TimeSignature;
      readonly differenceTicks: number;
    }
  | {
      readonly kind: 'clip-length-mismatch';
      readonly bars: number;
      readonly timeSignature: TimeSignature;
      readonly expectedTicks: number;
      readonly actualTicks: number;
      readonly firstBar: number;
    }
  | { readonly kind: 'invalid-time-signature'; readonly text: string }
  | { readonly kind: 'invalid-pitch-name'; readonly text: string }
  | { readonly kind: 'invalid-key-name'; readonly text: string }
  | { readonly kind: 'invalid-chord-symbol'; readonly text: string }
  | { readonly kind: 'invalid-chord-slot'; readonly token: string; readonly slotIndex: number }
  | {
      readonly kind: 'invalid-step-character';
      readonly character: string;
      readonly stepIndex: number;
    }
  | {
      readonly kind: 'step-count-mismatch';
      readonly steps: number;
      readonly sixteenths: number;
      readonly thirtySeconds: number;
      readonly timeSignature: TimeSignature;
    }
  | { readonly kind: 'lane-bar-count-mismatch'; readonly bars: number; readonly strings: number }
  | {
      readonly kind: 'chord-slot-count-mismatch';
      readonly text: string;
      readonly slots: number;
      readonly timeSignature: TimeSignature;
    }
  | {
      readonly kind: 'chord-continuation-without-previous';
      readonly reason: 'first-in-song' | 'after-unstated-section';
    };

/**
 * One notation error, located and layered.
 */
export type NotationError = LocatedError<NotationErrorDetail>;

/**
 * The layer a notation detail belongs to. Token syntax is structural,
 * exactly what the schema pattern enforces; anything that needs arithmetic,
 * the meter, or what came before is semantic.
 */
const layerOf = (detail: NotationErrorDetail): ErrorLayer => {
  switch (detail.kind) {
    case 'empty-notation':
    case 'invalid-token':
    case 'unexpected-duration':
    case 'invalid-velocity':
    case 'too-many-pitches':
    case 'invalid-time-signature':
    case 'invalid-pitch-name':
    case 'invalid-key-name':
    case 'invalid-chord-symbol':
    case 'invalid-chord-slot':
    case 'invalid-step-character':
      return 'structural';
    case 'pitch-out-of-range':
    case 'duplicate-pitch':
    case 'tie-without-previous':
    case 'tie-after-rest':
    case 'misplaced-bar-line':
    case 'clip-length-mismatch':
    case 'step-count-mismatch':
    case 'lane-bar-count-mismatch':
    case 'chord-slot-count-mismatch':
    case 'chord-continuation-without-previous':
      return 'semantic';
  }
};

/**
 * A notation error at a path, its layer derived from the detail so the two
 * can never disagree.
 */
export const notationError = (path: ErrorPath, detail: NotationErrorDetail): NotationError => ({
  layer: layerOf(detail),
  path,
  detail,
});

/**
 * The note values that have names, in ticks at PPQ 480, for messages that
 * state musical units first.
 */
const NAMED_DURATIONS: readonly { readonly ticks: number; readonly name: string }[] = [
  { ticks: 2880, name: 'a dotted whole note' },
  { ticks: 1920, name: 'a whole note' },
  { ticks: 1440, name: 'a dotted half note' },
  { ticks: 960, name: 'a half note' },
  { ticks: 720, name: 'a dotted quarter note' },
  { ticks: 640, name: 'a half-note triplet' },
  { ticks: 480, name: 'a quarter note' },
  { ticks: 360, name: 'a dotted eighth note' },
  { ticks: 320, name: 'a quarter-note triplet' },
  { ticks: 240, name: 'an eighth note' },
  { ticks: 180, name: 'a dotted sixteenth note' },
  { ticks: 160, name: 'an eighth-note triplet' },
  { ticks: 120, name: 'a sixteenth note' },
  { ticks: 90, name: 'a dotted thirty-second note' },
  { ticks: 80, name: 'a sixteenth-note triplet' },
  { ticks: 60, name: 'a thirty-second note' },
];

/**
 * A length in ticks as music: a named note value where one exists, a count
 * of quarters, eighths, sixteenths, or thirty-seconds where it divides
 * evenly, and raw ticks only for a difference no note value names, such as
 * a triplet measured against a straight value. Takes a non-negative
 * amount; direction is the message's to state.
 */
export const describeDurationTicks = (ticks: number): string => {
  const named = NAMED_DURATIONS.find((duration) => duration.ticks === ticks);
  if (named !== undefined) {
    return named.name;
  }
  if (ticks === 0) {
    return 'no time';
  }
  const counted = [
    { unit: 480, name: 'quarter notes' },
    { unit: 240, name: 'eighth notes' },
    { unit: 120, name: 'sixteenth notes' },
    { unit: 60, name: 'thirty-second notes' },
  ].find((candidate) => ticks % candidate.unit === 0);
  return counted === undefined
    ? `${String(ticks)} ticks`
    : `${String(ticks / counted.unit)} ${counted.name}`;
};

/**
 * A meter as the author wrote it.
 */
const describeMeter = (signature: TimeSignature): string =>
  `${String(signature.numerator)}/${String(signature.denominator)}`;

/**
 * The span a length error is localized to, and the verb that agrees with
 * it: one bar, a range of bars no correct bar line divides, or notation
 * past the last bar.
 */
const describeSpan = (
  detail: Extract<NotationErrorDetail, { readonly kind: 'clip-length-mismatch' }>,
): string =>
  detail.firstBar > detail.bars
    ? `the notation past bar ${String(detail.bars)} is`
    : detail.firstBar === detail.bars
      ? `bar ${String(detail.bars)} is`
      : `bars ${String(detail.firstBar)}-${String(detail.bars)} are`;

/**
 * A clip length mismatch: how much, which way, both totals, and the
 * obvious fix.
 */
const renderClipLength = (
  detail: Extract<NotationErrorDetail, { readonly kind: 'clip-length-mismatch' }>,
): string => {
  const difference = detail.actualTicks - detail.expectedTicks;
  const amount = describeDurationTicks(Math.abs(difference));
  const direction = difference > 0 ? 'too long' : 'too short';
  const fix =
    difference > 0
      ? `Remove ${amount}, or change "bars" if the clip should be longer.`
      : `Add ${amount}, or change "bars" if the clip should be shorter.`;
  const bars = detail.bars === 1 ? '1 bar' : `${String(detail.bars)} bars`;
  return `${describeSpan(detail)} ${amount} ${direction}: ${bars} in ${describeMeter(detail.timeSignature)} is ${String(detail.expectedTicks)} ticks, but the notation adds up to ${String(detail.actualTicks)} ticks. ${fix}`;
};

/**
 * One notation detail as the sentence an author or agent corrects from:
 * what was found, what was expected, the size of the difference in musical
 * units first, and how to fix it where one fix is obvious. The standard is
 * `docs/json-format.md` section 10, and every variant's message is tested
 * exactly.
 */
export const renderNotationErrorDetail = (detail: NotationErrorDetail): string => {
  switch (detail.kind) {
    case 'empty-notation':
      return 'the notation is empty; write the music, or a rest such as ". 1n".';
    case 'invalid-token':
      return `"${detail.token}" (token ${String(detail.tokenIndex + 1)}) is not valid note notation. Events are pitches like "F#4", chords like "C4+E4", "." for a rest, "-" for a tie, and "|" for a bar line, with an optional duration such as "8n".`;
    case 'unexpected-duration':
      return `"${detail.token}" (token ${String(detail.tokenIndex + 1)}) is a duration with no event before it. A duration follows the event it belongs to, as in "C4 8n".`;
    case 'invalid-velocity':
      return `"${detail.token}" has velocity "!${detail.written}"; velocity is 1 to 127, with 100 the default.`;
    case 'too-many-pitches':
      return `"${detail.token}" has ${String(detail.count)} pitches; a chord holds at most 8.`;
    case 'pitch-out-of-range':
      return `"${detail.name}" in "${detail.token}" sounds outside C0 to B8 once the accidental is applied.`;
    case 'duplicate-pitch':
      return `"${detail.token}" sounds "${detail.name}" twice; duplicate pitches in one chord are an error.`;
    case 'tie-without-previous':
      return `a tie "-" in bar ${String(detail.bar)} has no previous pitched event in the clip to extend.`;
    case 'tie-after-rest':
      return `a tie "-" in bar ${String(detail.bar)} follows a rest; a tie extends a pitched event, so state the pitch again instead.`;
    case 'misplaced-bar-line': {
      const amount = describeDurationTicks(Math.abs(detail.differenceTicks));
      const side =
        detail.differenceTicks > 0
          ? `too late in ${describeMeter(detail.timeSignature)} (${String(Math.abs(detail.differenceTicks))} ticks past the bar boundary)`
          : `too early in ${describeMeter(detail.timeSignature)} (${String(Math.abs(detail.differenceTicks))} ticks before the bar boundary)`;
      return `the bar line closing bar ${String(detail.bar)} is ${amount} ${side}. Bar lines must fall exactly on a bar boundary.`;
    }
    case 'clip-length-mismatch':
      return renderClipLength(detail);
    case 'invalid-time-signature':
      return `"${detail.text}" is not a time signature. Write "<numerator>/<denominator>" with a numerator of 1 to 32 and a denominator of 2, 4, or 8, as in "7/8".`;
    case 'invalid-pitch-name':
      return `"${detail.text}" is not a pitch name. Pitches are A to G, an optional "#" or "b", and an octave of 0 to 8, as in "F#4".`;
    case 'invalid-key-name':
      return `"${detail.text}" is not a key. Write a root and a mode, as in "A minor" or "F# major".`;
    case 'invalid-chord-symbol':
      return `"${detail.text}" is not a chord symbol. A chord is a root, an optional quality from the version 1 list, and an optional slash bass, as in "F#m7b5" or "C/E".`;
    case 'invalid-chord-slot':
      return `"${detail.token}" (slot ${String(detail.slotIndex + 1)}) is not a chord slot. A slot is a chord symbol like "Am7", "." to continue the previous chord, or "N.C." for no chord.`;
    case 'invalid-step-character':
      return `"${detail.character}" at step ${String(detail.stepIndex + 1)} is not a drum step. Steps are "x" normal, ">" accent, "o" ghost, and "." rest.`;
    case 'step-count-mismatch':
      return `${String(detail.steps)} steps, expected ${String(detail.sixteenths)} (sixteenths) or ${String(detail.thirtySeconds)} (thirty-seconds) in ${describeMeter(detail.timeSignature)}.`;
    case 'lane-bar-count-mismatch':
      return `${String(detail.strings)} step strings for a ${String(detail.bars)}-bar clip; a lane array has one string per bar, or one string to repeat every bar.`;
    case 'chord-slot-count-mismatch':
      return `"${detail.text}" has ${String(detail.slots)} slots; a bar in ${describeMeter(detail.timeSignature)} has 1 slot (whole bar) or ${String(detail.timeSignature.numerator)} slots (one per beat). Use "." for beats where the chord continues.`;
    case 'chord-continuation-without-previous':
      return detail.reason === 'first-in-song'
        ? '"." continues the previous chord, but this is the first chord of the song. State a chord, or "N.C." for no chord.'
        : '"." continues the previous chord, but the previous section states no chords, so there is nothing to continue. State a chord, or "N.C." for no chord.';
  }
};

/**
 * A located error as one line: the path in the author's names, the layer
 * that failed, and the detail rendered by the given renderer. Curried so a
 * whole-song error type composes its detail renderers into this one shape.
 */
export const renderLocatedError =
  <Detail>(renderDetail: (detail: Detail) => string) =>
  (error: LocatedError<Detail>): string =>
    `${error.path} [${error.layer}]: ${renderDetail(error.detail)}`;

/**
 * One notation error as one line.
 */
export const renderNotationError = renderLocatedError(renderNotationErrorDetail);

/**
 * Collected notation errors, one per line, in the order they were found.
 */
export const renderNotationErrors = (errors: readonly NotationError[]): string =>
  errors.map(renderNotationError).join('\n');
