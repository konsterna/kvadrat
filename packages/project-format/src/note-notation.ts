import type { TimeSignature } from '@kvadrat/domain/music';
import { barTicks } from '@kvadrat/domain/music';
import type { BarCount, DurationTicks, Tick, Velocity } from '@kvadrat/domain/primitives';
import { isDurationTicks, isPitch, isTick, isVelocity } from '@kvadrat/domain/primitives';
import type { Note } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { ErrorPath, NotationError, ParseResult } from './json-errors.ts';
import { notationError, resultOrErrors } from './json-errors.ts';
import { durationSpellingOf, fractionDurationOf, spelledPitch } from './musical-names.ts';

/**
 * What a note clip's notation is judged against: where it is, the song
 * meter, and how many bars the clip states. The notation must add up to
 * exactly those bars; there is no implicit padding and no truncation
 * inside a clip.
 */
export type NoteNotationContext = {
  readonly path: ErrorPath;
  readonly timeSignature: TimeSignature;
  readonly bars: BarCount;
};

/**
 * The most pitches one chord states. A chip track is not promised unlimited
 * polyphony, but the voice limit is a sound-engine decision, and validation
 * must not reject a chord the format allows.
 */
export const MAX_CHORD_PITCHES = 8;

// The schema's velocity: 1 to 127, no leading zeros, so the parser and the
// pattern accept exactly the same strings. A bounded spelling of the
// format's own grammar, and only ever shown at most three characters:
// the length is judged before the pattern is.
const VELOCITY_PATTERN = /^([1-9][0-9]?|1[01][0-9]|12[0-7])$/;

/**
 * Brands a tick this module has already proven from notation lengths.
 * Reaching the throw is a programmer bug, not bad input.
 */
const tickOfProven = (value: number): Tick => {
  if (!isTick(value)) {
    throw new Error(`Proven tick was not a tick: ${String(value)}`);
  }
  return value;
};

/**
 * Brands a duration this module has already proven positive.
 */
const durationOfProven = (value: number): DurationTicks => {
  if (!isDurationTicks(value)) {
    throw new Error(`Proven duration was not a duration: ${String(value)}`);
  }
  return value;
};

/**
 * Brands a velocity this module states itself.
 */
const velocityOfProven = (value: number): Velocity => {
  if (!isVelocity(value)) {
    throw new Error(`Proven velocity was not a velocity: ${String(value)}`);
  }
  return value;
};

/**
 * The velocity an event without `!n` sounds at. Velocity does not inherit.
 */
export const DEFAULT_VELOCITY: Velocity = velocityOfProven(100);

/**
 * One event as written, before time is added up: a chord of one or more
 * pitch names sharing a velocity, a rest, or a tie.
 */
type NotationEvent =
  | {
      readonly kind: 'pitched';
      readonly token: string;
      readonly names: readonly string[];
      readonly velocity: Velocity;
    }
  | { readonly kind: 'rest' }
  | { readonly kind: 'tie' };

/**
 * One item of notation: a bar line, or an event with the duration it states,
 * absent when it inherits.
 */
type NotationItem =
  | { readonly kind: 'barline' }
  | {
      readonly kind: 'event';
      readonly event: NotationEvent;
      readonly duration: Option<DurationTicks>;
    };

/**
 * What a duration token would attach to: an event, an invalid token whose
 * error is already stated and whose duration is therefore swallowed rather
 * than reported again, or nothing.
 */
type Pending =
  | { readonly kind: 'none' }
  | { readonly kind: 'invalid' }
  | { readonly kind: 'event'; readonly event: NotationEvent };

/**
 * Token syntax so far: the items read, the structural errors collected, and
 * the event a duration may still follow.
 */
type SyntaxFold = {
  readonly items: readonly NotationItem[];
  readonly errors: readonly NotationError[];
  readonly pending: Pending;
};

/**
 * A pitched token decomposed into what it states: the pitch names of the
 * chord, in the order written, and the velocity digits as written, absent
 * when the token states no velocity. Whether the count and the digits are
 * allowed is judged afterwards, so a chord past the limit with a bad
 * velocity can state both errors.
 */
type PitchedSpelling = {
  readonly names: readonly string[];
  readonly written: Option<string>;
};

/**
 * Whether text is one or more ASCII digits and nothing else. A velocity
 * is written in ASCII, so a digit of another script is an invalid token
 * exactly as a letter would be, and an empty velocity is no velocity
 * spelling at all.
 */
const isAsciiDigits = (text: string): boolean =>
  text.length > 0 &&
  Array.from(text).every((character) => '0123456789'.includes(character));

/**
 * Whether text is one pitch name, `C4` or `F#4`. The length is judged
 * first, so the bounded pitch-name pattern in `musical-names.ts` only ever
 * sees two or three characters, however long the token it came from was.
 */
const isPitchSpelling = (name: string): boolean =>
  (name.length === 2 || name.length === 3) && O.isSome(spelledPitch(name));

/**
 * One token as a pitched spelling, absent when it is not one. The grammar
 * of `docs/json-format.md` section 4 is a chord of pitch names joined by
 * `+`, with an optional `!` and velocity digits, and neither separator
 * can occur inside a pitch name, so the structure decomposes directly:
 * at most one `!`, digits alone after it, and a pitch name on each side
 * of every `+`. An empty side, a second `!`, or anything but digits after
 * the first is not a pitched token. Splitting is linear in the token, and
 * uncontrolled notation never meets a quantified regular expression here.
 * A duration is never part of this token: it is the next token, read by
 * table lookup in {@link syntaxStep}.
 */
const pitchedSpellingOf = (token: string): Option<PitchedSpelling> => {
  const [chord, written, ...extra] = token.split('!');
  if (
    chord === undefined ||
    extra.length > 0 ||
    (written !== undefined && !isAsciiDigits(written))
  ) {
    return O.none;
  }
  const names = chord.split('+');
  return names.every(isPitchSpelling)
    ? O.some({ names, written: O.fromNullable(written) })
    : O.none;
};

/**
 * A pitched token, or the structural errors it carries. A chord of nine with
 * a bad velocity states both, because both are true.
 */
const pitchedEvent = (
  path: ErrorPath,
  token: string,
  spelling: PitchedSpelling,
): { readonly event: Option<NotationEvent>; readonly errors: readonly NotationError[] } => {
  const { names, written } = spelling;
  const countErrors =
    names.length > MAX_CHORD_PITCHES
      ? [notationError(path, { kind: 'too-many-pitches', token, count: names.length })]
      : [];
  // A velocity spelling is at most three digits, so a longer one is the
  // invalid-velocity error below without the pattern or a number parser
  // ever reading it whole.
  const stated = O.isSome(written) && written.value.length <= 3 ? Number(written.value) : 0;
  const velocity: Option<Velocity> =
    O.isNone(written)
      ? O.some(DEFAULT_VELOCITY)
      : written.value.length <= 3 && VELOCITY_PATTERN.test(written.value) && isVelocity(stated)
        ? O.some(stated)
        : O.none;
  const velocityErrors =
    O.isSome(written) && O.isNone(velocity)
      ? [notationError(path, { kind: 'invalid-velocity', token, written: written.value })]
      : [];
  const errors = [...countErrors, ...velocityErrors];
  return {
    event:
      errors.length === 0 && O.isSome(velocity)
        ? O.some({ kind: 'pitched', token, names, velocity: velocity.value })
        : O.none,
    errors,
  };
};

/**
 * The items with any pending event closed at its inherited duration.
 */
const flushed = (fold: SyntaxFold): readonly NotationItem[] =>
  fold.pending.kind === 'event'
    ? [...fold.items, { kind: 'event', event: fold.pending.event, duration: O.none }]
    : fold.items;

/**
 * One token of syntax. Bar lines and events close what was pending; a
 * duration attaches to the event before it and is an error with no event
 * there; anything else is an invalid token, collected so an author fixes
 * every bad token in one pass.
 */
/**
 * The ticks one duration token states: a named duration from the
 * table, or a fraction of a whole note (ADR 0048), absent when the
 * token is neither.
 */
const durationTicksOf = (token: string): Option<DurationTicks> => {
  const named = durationSpellingOf(token);
  return O.isSome(named) ? O.some(named.value.ticks) : fractionDurationOf(token);
};

/**
 * One token folded into the notation's syntax state: a duration token
 * completes the pending event, and anything else is judged by the
 * caller's token scan.
 */
const syntaxStep = (
  path: ErrorPath,
  fold: SyntaxFold,
  token: string,
  tokenIndex: number,
): SyntaxFold => {
  const duration = durationTicksOf(token);
  if (O.isSome(duration)) {
    switch (fold.pending.kind) {
      case 'event':
        return {
          items: [
            ...fold.items,
            { kind: 'event', event: fold.pending.event, duration: O.some(duration.value) },
          ],
          errors: fold.errors,
          pending: { kind: 'none' },
        };
      case 'invalid':
        return { ...fold, pending: { kind: 'none' } };
      case 'none':
        return {
          ...fold,
          errors: [
            ...fold.errors,
            notationError(path, { kind: 'unexpected-duration', token, tokenIndex }),
          ],
        };
    }
  }
  if (token === '|') {
    return { items: [...flushed(fold), { kind: 'barline' }], errors: fold.errors, pending: { kind: 'none' } };
  }
  const spelling = pitchedSpellingOf(token);
  const read: { readonly event: Option<NotationEvent>; readonly errors: readonly NotationError[] } =
    token === '.'
      ? { event: O.some({ kind: 'rest' }), errors: [] }
      : token === '-'
        ? { event: O.some({ kind: 'tie' }), errors: [] }
        : O.isNone(spelling)
          ? {
              event: O.none,
              errors: [notationError(path, { kind: 'invalid-token', token, tokenIndex })],
            }
          : pitchedEvent(path, token, spelling.value);
  return {
    items: flushed(fold),
    errors: [...fold.errors, ...read.errors],
    pending: O.isSome(read.event) ? { kind: 'event', event: read.event.value } : { kind: 'invalid' },
  };
};

/**
 * What came before, for the tie rules: nothing yet, a rest, or a pitched
 * event a tie may extend.
 */
type Previous = 'none' | 'rest' | 'pitched';

/**
 * The clip so far, in time: the position reached, the duration an unstated
 * event inherits, the notes closed, the pitched event still open to a tie,
 * the semantic errors collected, and the last bar a correct bar line
 * closed, which localizes a length error.
 */
type SemanticFold = {
  readonly position: number;
  readonly inherited: DurationTicks;
  readonly notes: readonly Note[];
  readonly open: Option<readonly Note[]>;
  readonly previous: Previous;
  readonly errors: readonly NotationError[];
  readonly lastCorrectBar: number;
};

/**
 * The notes with the open event closed.
 */
const closedNotes = (fold: SemanticFold): readonly Note[] =>
  O.isSome(fold.open) ? [...fold.notes, ...fold.open.value] : fold.notes;

/**
 * The sounding pitches of one chord, with a pitch outside C0 to B8 and a
 * duplicate sounding pitch — `C4+B#3` is a duplicate, spelling aside — each
 * its own error. The pitches that stand still sound, so later errors stay
 * meaningful.
 */
const chordNotes = (
  path: ErrorPath,
  event: Extract<NotationEvent, { readonly kind: 'pitched' }>,
  start: number,
  duration: DurationTicks,
): { readonly notes: readonly Note[]; readonly errors: readonly NotationError[] } =>
  event.names.reduce<{ readonly notes: readonly Note[]; readonly errors: readonly NotationError[] }>(
    (fold, name) => {
      const sounding = spelledPitch(name);
      if (O.isNone(sounding) || !isPitch(sounding.value)) {
        return {
          notes: fold.notes,
          errors: [
            ...fold.errors,
            notationError(path, { kind: 'pitch-out-of-range', token: event.token, name }),
          ],
        };
      }
      return fold.notes.some((note) => note.pitch === sounding.value)
        ? {
            notes: fold.notes,
            errors: [
              ...fold.errors,
              notationError(path, { kind: 'duplicate-pitch', token: event.token, name }),
            ],
          }
        : {
            notes: [
              ...fold.notes,
              {
                pitch: sounding.value,
                start: tickOfProven(start),
                duration,
                velocity: event.velocity,
              },
            ],
            errors: fold.errors,
          };
    },
    { notes: [], errors: [] },
  );

/**
 * One bar line. A bar line is the author stating where a bar ends, so each
 * one must fall exactly on a bar boundary; a misplaced one names the bar it
 * was plainly meant to close, the nearest boundary, and the amount it
 * misses by. A line at the clip start and a final line are boundaries like
 * any other, and bar lines never reset duration inheritance.
 */
const barlineStep = (context: NoteNotationContext, fold: SemanticFold): SemanticFold => {
  const bar = barTicks(context.timeSignature);
  if (fold.position % bar === 0) {
    return { ...fold, lastCorrectBar: fold.position / bar };
  }
  const closing = Math.max(1, Math.round(fold.position / bar));
  return {
    ...fold,
    errors: [
      ...fold.errors,
      notationError(context.path, {
        kind: 'misplaced-bar-line',
        bar: closing,
        timeSignature: context.timeSignature,
        differenceTicks: fold.position - closing * bar,
      }),
    ],
  };
};

/**
 * One event in time. Its duration is the one it states or the previous
 * event's, the first event of a clip defaulting to a quarter; a tie extends
 * every pitch of the open event, across a bar line as readily as inside a
 * bar, and is an error with no pitched event before it or directly after a
 * rest. A failed tie still takes its time, so the errors after it are about
 * the notation as written.
 */
const eventStep = (
  context: NoteNotationContext,
  fold: SemanticFold,
  event: NotationEvent,
  stated: Option<DurationTicks>,
): SemanticFold => {
  const duration = O.isSome(stated) ? stated.value : fold.inherited;
  const advanced: SemanticFold = {
    ...fold,
    position: fold.position + duration,
    inherited: duration,
  };
  switch (event.kind) {
    case 'pitched': {
      const read = chordNotes(context.path, event, fold.position, duration);
      return {
        ...advanced,
        notes: closedNotes(fold),
        open: O.some(read.notes),
        previous: 'pitched',
        errors: [...fold.errors, ...read.errors],
      };
    }
    case 'rest':
      return { ...advanced, notes: closedNotes(fold), open: O.none, previous: 'rest' };
    case 'tie': {
      if (fold.previous === 'pitched' && O.isSome(fold.open)) {
        return {
          ...advanced,
          open: O.some(
            fold.open.value.map((note) => ({
              ...note,
              duration: durationOfProven(note.duration + duration),
            })),
          ),
        };
      }
      const bar = Math.floor(fold.position / barTicks(context.timeSignature)) + 1;
      return {
        ...advanced,
        errors: [
          ...fold.errors,
          notationError(
            context.path,
            fold.previous === 'rest'
              ? { kind: 'tie-after-rest', bar }
              : { kind: 'tie-without-previous', bar },
          ),
        ],
      };
    }
  }
};

/**
 * The whitespace-separated tokens of notation, by one scan: splitting
 * text is structure, not a pattern, and uncontrolled notation never
 * meets a quantified regular expression here. The scan walks code
 * units, deliberately: every whitespace character is one code unit,
 * and a token's units are reassembled in order, so no character is
 * decomposed or altered.
 */
const whitespaceTokens = (text: string): readonly string[] => {
  const scanned = Array.from({ length: text.length }, (_, index) =>
    text.charAt(index),
  ).reduce<{
    readonly tokens: readonly string[];
    readonly current: string;
  }>(
    (fold, character) =>
      character.trim() === ''
        ? {
            tokens: fold.current === '' ? fold.tokens : [...fold.tokens, fold.current],
            current: '',
          }
        : { tokens: fold.tokens, current: fold.current + character },
    { tokens: [], current: '' },
  );
  return scanned.current === '' ? scanned.tokens : [...scanned.tokens, scanned.current];
};

/**
 * Parses a note clip's notation into domain notes, clip-relative ticks at
 * PPQ 480, in the order written.
 *
 * Token syntax is structural and collected first: every bad token in one
 * pass, and no arithmetic on notation that does not read. The semantic
 * rules then collect together — pitches outside C0 to B8, duplicate
 * sounding pitches, ties with nothing to extend, bar lines off a boundary,
 * and a total that is not exactly the clip's bars, each with the amount.
 * `1n` is a whole note in every meter, ties never cross a clip boundary
 * because a clip is all this sees, and nothing is padded or truncated.
 */
export const parseNoteNotation = (
  context: NoteNotationContext,
  text: string,
): ParseResult<NotationError, readonly Note[]> => {
  const trimmed = text.trim();
  if (trimmed === '') {
    return E.left([notationError(context.path, { kind: 'empty-notation' })]);
  }
  const syntax = whitespaceTokens(trimmed).reduce<SyntaxFold>(
    (fold, token, tokenIndex) => syntaxStep(context.path, fold, token, tokenIndex),
    { items: [], errors: [], pending: { kind: 'none' } },
  );
  const firstSyntaxError = syntax.errors[0];
  if (firstSyntaxError !== undefined) {
    return E.left([firstSyntaxError, ...syntax.errors.slice(1)]);
  }
  const folded = flushed(syntax).reduce<SemanticFold>(
    (fold, item) =>
      item.kind === 'barline'
        ? barlineStep(context, fold)
        : eventStep(context, fold, item.event, item.duration),
    {
      position: 0,
      inherited: durationOfProven(480),
      notes: [],
      open: O.none,
      previous: 'none',
      errors: [],
      lastCorrectBar: 0,
    },
  );
  const expectedTicks = context.bars * barTicks(context.timeSignature);
  const lengthErrors =
    folded.position === expectedTicks
      ? []
      : [
          notationError(context.path, {
            kind: 'clip-length-mismatch',
            bars: context.bars,
            timeSignature: context.timeSignature,
            expectedTicks,
            actualTicks: folded.position,
            firstBar: folded.lastCorrectBar + 1,
          }),
        ];
  return resultOrErrors([...folded.errors, ...lengthErrors], closedNotes(folded));
};
