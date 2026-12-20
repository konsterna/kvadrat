import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { NotationError } from '../src/json-errors.js';
import { notationError } from '../src/json-errors.js';
import { NOTATION_DURATIONS } from '../src/musical-names.js';
import type { NoteNotationContext } from '../src/note-notation.js';
import { parseNoteNotation } from '../src/note-notation.js';
import { barsOf } from './notation-fixtures.js';

/**
 * Characterization of the pitched-token grammar: a chord of pitch names
 * joined by `+`, with an optional `!` velocity, as `docs/json-format.md`
 * section 4 states it. Production decomposes that structure directly;
 * this file holds it against an independent statement of the same
 * grammar, exact notes and exact errors included, so the decomposition
 * cannot quietly accept or refuse a token the grammar does not.
 */

const SEED = 20261220;
const PATH = 'clips.melody';
const CONTEXT: NoteNotationContext = {
  path: PATH,
  timeSignature: { numerator: 4, denominator: 4 },
  bars: barsOf(1),
};

/**
 * The pitched-token pattern production retired, kept here and only here
 * as the differential oracle. A regular expression is a last resort
 * (AGENTS.md), and this one parses nothing: it is the grammar stated a
 * second time, in a different shape from the structural code, which is
 * what makes agreement mean something. Its input is bounded by
 * construction: {@link expectedOf} refuses a token past 128 code units,
 * every generator below stays well under that, and the long-token
 * examples never meet it.
 */
const ORACLE_PITCHED_PATTERN =
  /^([A-G](?:#|b)?[0-8](?:\+[A-G](?:#|b)?[0-8])*)(?:!([0-9]+))?$/;
// The velocity spelling of the schema and the parser alike: 1 to 127, no
// leading zeros. Bounded by the same 128-code-unit token limit above.
const ORACLE_VELOCITY_PATTERN = /^([1-9][0-9]?|1[01][0-9]|12[0-7])$/;

/**
 * One expected note as plain numbers, because a test states pitches and
 * ticks without minting the domain brands production returns.
 */
type PlainNote = {
  readonly pitch: number;
  readonly start: number;
  readonly duration: number;
  readonly velocity: number;
};

/**
 * The semitone of each natural letter, C as 0, restated from scientific
 * pitch notation so the oracle does not borrow the parser's table.
 */
const LETTER_SEMITONES: readonly (readonly [string, number])[] = [
  ['C', 0],
  ['D', 2],
  ['E', 4],
  ['F', 5],
  ['G', 7],
  ['A', 9],
  ['B', 11],
];

/**
 * The MIDI note number a pitch name sounds, `C4` as 60 and `Cb0` as 11.
 * Only ever called on a name the grammar already accepted.
 */
const soundingOf = (name: string): number => {
  const natural =
    LETTER_SEMITONES.find(([letter]) => letter === name.charAt(0))?.[1] ?? 0;
  const accidental = name.includes('#') ? 1 : name.includes('b') ? -1 : 0;
  return (Number(name.charAt(name.length - 1)) + 1) * 12 + natural + accidental;
};

/**
 * What one token followed by `1n` must read as in a one-bar 4/4 clip,
 * derived from the grammar and the stated rules alone: a duration or a
 * bar line leaves the `1n` with no event, a rest is an empty bar, a tie
 * has nothing to extend, a token outside the grammar is that one
 * structural error with the duration swallowed, a chord past eight
 * pitches or a velocity outside 1 to 127 states each true error, and a
 * chord that reads sounds for the whole bar unless a pitch is outside
 * C0 to B8 or duplicates a pitch already sounding.
 */
const expectedOf = (token: string): Either<readonly NotationError[], readonly PlainNote[]> => {
  if (token.length > 128) {
    throw new Error(`Oracle input past its bound: ${String(token.length)} code units`);
  }
  if (NOTATION_DURATIONS.some((duration) => duration.spelling === token)) {
    return E.left([
      notationError(PATH, { kind: 'unexpected-duration', token, tokenIndex: 0 }),
      notationError(PATH, { kind: 'unexpected-duration', token: '1n', tokenIndex: 1 }),
    ]);
  }
  if (token === '|') {
    return E.left([
      notationError(PATH, { kind: 'unexpected-duration', token: '1n', tokenIndex: 1 }),
    ]);
  }
  if (token === '.') {
    return E.right([]);
  }
  if (token === '-') {
    return E.left([notationError(PATH, { kind: 'tie-without-previous', bar: 1 })]);
  }
  const match = ORACLE_PITCHED_PATTERN.exec(token);
  const chord = match?.[1];
  if (chord === undefined) {
    return E.left([notationError(PATH, { kind: 'invalid-token', token, tokenIndex: 0 })]);
  }
  const names = chord.split('+');
  const written = match?.[2];
  const structural: readonly NotationError[] = [
    ...(names.length > 8
      ? [notationError(PATH, { kind: 'too-many-pitches', token, count: names.length })]
      : []),
    ...(written !== undefined && !ORACLE_VELOCITY_PATTERN.test(written)
      ? [notationError(PATH, { kind: 'invalid-velocity', token, written })]
      : []),
  ];
  if (structural.length > 0) {
    return E.left(structural);
  }
  const velocity = written === undefined ? 100 : Number(written);
  const folded = names.reduce<{
    readonly notes: readonly PlainNote[];
    readonly errors: readonly NotationError[];
  }>(
    (fold, name) => {
      const pitch = soundingOf(name);
      if (pitch < 12 || pitch > 119) {
        return {
          notes: fold.notes,
          errors: [...fold.errors, notationError(PATH, { kind: 'pitch-out-of-range', token, name })],
        };
      }
      return fold.notes.some((note) => note.pitch === pitch)
        ? {
            notes: fold.notes,
            errors: [...fold.errors, notationError(PATH, { kind: 'duplicate-pitch', token, name })],
          }
        : {
            notes: [...fold.notes, { pitch, start: 0, duration: 1920, velocity }],
            errors: fold.errors,
          };
    },
    { notes: [], errors: [] },
  );
  return folded.errors.length > 0 ? E.left(folded.errors) : E.right(folded.notes);
};

/**
 * The parser on the oracle's harness: one token, a whole note, one bar
 * of 4/4, so the token alone decides the answer.
 */
const actualOf = (token: string): ReturnType<typeof parseNoteNotation> =>
  parseNoteNotation(CONTEXT, `${token} 1n`);

/**
 * The error kinds of a refusal, empty for an acceptance, for judging
 * what a generator actually produced.
 */
const kindsOf = (result: Either<readonly NotationError[], unknown>): readonly string[] =>
  E.isLeft(result) ? result.left.map((error) => error.detail.kind) : [];

/**
 * Every pitch spelling the grammar allows: 7 letters, natural, sharp,
 * or flat, octaves 0 to 8. All 189, `Cb0` and `B#8` included.
 */
const ALL_SPELLINGS: readonly string[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].flatMap((letter) =>
  ['', '#', 'b'].flatMap((accidental) =>
    Array.from({ length: 9 }, (_, octave) => `${letter}${accidental}${String(octave)}`),
  ),
);

/**
 * The spellings that sound inside C0 to B8, the only ones a valid chord
 * can state.
 */
const IN_RANGE_SPELLINGS: readonly string[] = ALL_SPELLINGS.filter(
  (name) => soundingOf(name) >= 12 && soundingOf(name) <= 119,
);

/**
 * One pitch spelling, with the two out-of-range spellings and two
 * enharmonic pairs weighted in, because 2 spellings of 189 would
 * otherwise barely appear and the semantic errors would go unsearched.
 */
const pitchSpellings = fc.oneof(
  { weight: 4, arbitrary: fc.constantFrom(...ALL_SPELLINGS) },
  { weight: 1, arbitrary: fc.constantFrom('Cb0', 'B#8', 'C4', 'B#3', 'F#4', 'Gb4') },
);

/**
 * A stated number of pitch names, the count drawn first so a chord of
 * twelve is as likely as a chord of one instead of a tail case.
 */
const namesOf = (min: number, max: number): fc.Arbitrary<readonly string[]> =>
  fc
    .integer({ min, max })
    .chain((count) => fc.array(pitchSpellings, { minLength: count, maxLength: count }));

/**
 * A velocity suffix or none: the boundaries, leading zeros, past the
 * range, and digits of no stated meaning.
 */
const velocitySuffixes = fc.oneof(
  fc.constant(''),
  fc.constantFrom('!1', '!80', '!127', '!128', '!0', '!007', '!999', '!0001'),
  fc
    .array(fc.constantFrom('0', '1', '2', '3', '4', '5', '6', '7', '8', '9'), {
      minLength: 1,
      maxLength: 5,
    })
    .map((digits) => `!${digits.join('')}`),
);

/**
 * A chord that must sound: one to eight spellings, distinct sounding
 * pitches inside C0 to B8, a velocity inside 1 to 127 or none.
 */
const validChords = fc.record({
  names: fc
    .integer({ min: 1, max: 8 })
    .chain((count) =>
      fc.uniqueArray(fc.constantFrom(...IN_RANGE_SPELLINGS), {
        minLength: count,
        maxLength: count,
        selector: soundingOf,
      }),
    ),
  velocity: fc.option(fc.integer({ min: 1, max: 127 }), { nil: undefined }),
});

/**
 * Grammar-shaped tokens past the valid edge: up to twelve pitches, so
 * the count limit, duplicates, out-of-range pitches, and bad velocities
 * all occur, together as readily as alone.
 */
const shapedTokens = fc
  .record({ names: namesOf(1, 12), suffix: velocitySuffixes })
  .map(({ names, suffix }) => `${names.join('+')}${suffix}`);

/**
 * One edit to a token: a character inserted, deleted, or replaced.
 */
type Mutation = {
  readonly action: 'insert' | 'delete' | 'replace';
  readonly at: number;
  readonly character: string;
};

/**
 * An edit drawn from the notation alphabet and its near misses: the
 * separators themselves, a letter past G, lowercase, a duration's
 * letters, and characters that merely look like notation, a music
 * sharp sign, a fullwidth letter and exclamation mark, a non-ASCII
 * digit, a combining mark, and an astral character whose surrogate
 * pair a later edit may split.
 */
const mutations: fc.Arbitrary<Mutation> = fc.record({
  action: fc.constantFrom('insert' as const, 'delete' as const, 'replace' as const),
  at: fc.integer({ min: 0, max: 48 }),
  character: fc.constantFrom(
    'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'b', 'c', '#', '+', '!', '0', '1',
    '2', '4', '8', '9', '.', '-', '|', 'n', 't', 'x', 'y', 'z',
    '\u266f',
    '\uff23',
    '\uff01',
    '\u0668',
    '\u0301',
    '\u{1f600}',
  ),
});

/**
 * One edit applied, its position taken modulo the token as it stands,
 * so every drawn edit lands somewhere.
 */
const mutated = (text: string, mutation: Mutation): string => {
  if (text === '') {
    return mutation.character;
  }
  const position =
    mutation.at % (mutation.action === 'insert' ? text.length + 1 : text.length);
  switch (mutation.action) {
    case 'insert':
      return `${text.slice(0, position)}${mutation.character}${text.slice(position)}`;
    case 'delete':
      return `${text.slice(0, position)}${text.slice(position + 1)}`;
    case 'replace':
      return `${text.slice(0, position)}${mutation.character}${text.slice(position + 1)}`;
  }
};

/**
 * A grammar-shaped token with one to three edits, never empty and never
 * carrying whitespace, so it stays one token on the harness.
 */
const mutatedTokens = fc
  .record({
    names: namesOf(1, 4),
    suffix: velocitySuffixes,
    edits: fc.array(mutations, { minLength: 1, maxLength: 3 }),
  })
  .map(({ names, suffix, edits }) => {
    const token = edits.reduce(mutated, `${names.join('+')}${suffix}`);
    return token === '' ? 'x' : token;
  });

/**
 * Arbitrary text as one token: whitespace removed, because the harness
 * judges a token and the whitespace scan has its own tests, and an
 * all-whitespace draw stated as one bad token instead of no token.
 */
const arbitraryTokens = fc.string({ minLength: 1, maxLength: 16 }).map((text) => {
  const compact = Array.from(text)
    .filter((character) => character.trim() !== '')
    .join('');
  return compact === '' ? 'x' : compact;
});

describe('pitched tokens, stated cases', () => {
  it('refuses every near miss as that one invalid token', () => {
    const bad = [
      'C4!', 'C4!!80', 'C4!80!90', '!80', '+C4', 'C4+', 'C4++E4', 'C4+E', 'C9',
      'C#9', 'C#', 'C##4', 'C#b4', 'Cb#4', 'c4', 'H4', 'C4!8a', 'C4!+80',
      'C4+!80', 'C44', 'C-1', 'C4+E9', 'C4!80x', 'C4E4', 'C4,E4', '.!80',
      '-!80', '|C4', 'C4!\u0668\u0660', '\uff23' + '4', 'C\u266f4', 'C4\uff0180',
      'C4\u0301', 'C4!80\u200b',
    ];
    bad.forEach((token) => {
      expect(actualOf(token)).toEqual(
        E.left([notationError(PATH, { kind: 'invalid-token', token, tokenIndex: 0 })]),
      );
    });
  });

  it('states a chord past eight and a bad velocity together, in that order', () => {
    const nine = 'C3+D3+E3+F3+G3+A3+B3+C4+D4';
    expect(actualOf(`${nine}!128`)).toEqual(
      E.left([
        notationError(PATH, { kind: 'too-many-pitches', token: `${nine}!128`, count: 9 }),
        notationError(PATH, { kind: 'invalid-velocity', token: `${nine}!128`, written: '128' }),
      ]),
    );
    expect(actualOf(`${nine}!007`)).toEqual(
      E.left([
        notationError(PATH, { kind: 'too-many-pitches', token: `${nine}!007`, count: 9 }),
        notationError(PATH, { kind: 'invalid-velocity', token: `${nine}!007`, written: '007' }),
      ]),
    );
  });

  it('keeps the velocity as written, however many digits it states', () => {
    const written = '000000000000000000000080';
    expect(actualOf(`C4!${written}`)).toEqual(
      E.left([notationError(PATH, { kind: 'invalid-velocity', token: `C4!${written}`, written })]),
    );
  });

  it('sounds the pitch and velocity boundaries, and names semantic errors per pitch', () => {
    expect(actualOf('C0+B8!127')).toEqual(
      E.right([
        { pitch: 12, start: 0, duration: 1920, velocity: 127 },
        { pitch: 119, start: 0, duration: 1920, velocity: 127 },
      ]),
    );
    expect(actualOf('C0!1')).toEqual(
      E.right([{ pitch: 12, start: 0, duration: 1920, velocity: 1 }]),
    );
    // An out-of-range pitch never sounds, so stating it twice is that
    // error twice, never a duplicate.
    expect(actualOf('Cb0+Cb0')).toEqual(
      E.left([
        notationError(PATH, { kind: 'pitch-out-of-range', token: 'Cb0+Cb0', name: 'Cb0' }),
        notationError(PATH, { kind: 'pitch-out-of-range', token: 'Cb0+Cb0', name: 'Cb0' }),
      ]),
    );
    expect(kindsOf(actualOf('C4+B#3+B#8'))).toEqual(['duplicate-pitch', 'pitch-out-of-range']);
  });

  it('reads a long token by its structure, with the same exact errors', () => {
    const many = Array.from({ length: 5000 }, () => 'C4').join('+');
    expect(actualOf(many)).toEqual(
      E.left([notationError(PATH, { kind: 'too-many-pitches', token: many, count: 5000 })]),
    );
    const letters = 'A'.repeat(10_000);
    expect(actualOf(letters)).toEqual(
      E.left([notationError(PATH, { kind: 'invalid-token', token: letters, tokenIndex: 0 })]),
    );
    const trailing = 'C4+'.repeat(3000);
    expect(actualOf(trailing)).toEqual(
      E.left([notationError(PATH, { kind: 'invalid-token', token: trailing, tokenIndex: 0 })]),
    );
    const repeated = `C4${'!80'.repeat(3000)}`;
    expect(actualOf(repeated)).toEqual(
      E.left([notationError(PATH, { kind: 'invalid-token', token: repeated, tokenIndex: 0 })]),
    );
    const digits = '9'.repeat(10_000);
    expect(actualOf(`C4!${digits}`)).toEqual(
      E.left([
        notationError(PATH, { kind: 'invalid-velocity', token: `C4!${digits}`, written: digits }),
      ]),
    );
  });
});

describe('pitched tokens, against the grammar stated a second time', () => {
  it('a generated valid chord sounds exactly its pitches, velocity, and bar', async () => {
    await fc.assert(
      fc.property(validChords, ({ names, velocity }) => {
        const token = `${names.join('+')}${velocity === undefined ? '' : `!${String(velocity)}`}`;
        expect(actualOf(token)).toEqual(
          E.right(
            names.map((name) => ({
              pitch: soundingOf(name),
              start: 0,
              duration: 1920,
              velocity: velocity ?? 100,
            })),
          ),
        );
      }),
      { seed: SEED, numRuns: 200 },
    );
  }, 30_000);

  it('grammar-shaped tokens agree with the oracle, notes and errors exact', async () => {
    await fc.assert(
      fc.property(shapedTokens, (token) => {
        expect(actualOf(token)).toEqual(expectedOf(token));
      }),
      { seed: SEED, numRuns: 300 },
    );
  }, 30_000);

  it('mutated tokens agree with the oracle, notes and errors exact', async () => {
    await fc.assert(
      fc.property(mutatedTokens, (token) => {
        expect(actualOf(token)).toEqual(expectedOf(token));
      }),
      { seed: SEED, numRuns: 300 },
    );
  }, 30_000);

  it('arbitrary tokens agree with the oracle, notes and errors exact', async () => {
    await fc.assert(
      fc.property(arbitraryTokens, (token) => {
        expect(actualOf(token)).toEqual(expectedOf(token));
      }),
      { seed: SEED, numRuns: 300 },
    );
  }, 30_000);

  it('judges its own generators, so the properties above are about something', async () => {
    const valid = await fc.sample(validChords, { seed: SEED, numRuns: 200 });
    expect(valid.some((chord) => chord.names.length === 8)).toBe(true);
    expect(valid.some((chord) => chord.names.length === 1)).toBe(true);
    expect(valid.some((chord) => chord.names.some((name) => name.includes('#')))).toBe(true);
    expect(valid.some((chord) => chord.names.some((name) => name.includes('b')))).toBe(true);
    expect(valid.some((chord) => chord.velocity === undefined)).toBe(true);
    expect(valid.some((chord) => chord.velocity !== undefined)).toBe(true);

    const shaped = await fc.sample(shapedTokens, { seed: SEED, numRuns: 300 });
    const shapedKinds = shaped.map((token) => kindsOf(expectedOf(token)));
    expect(shapedKinds.some((kinds) => kinds.length === 0)).toBe(true);
    expect(shapedKinds.some((kinds) => kinds.includes('too-many-pitches'))).toBe(true);
    expect(shapedKinds.some((kinds) => kinds.includes('invalid-velocity'))).toBe(true);
    expect(
      shapedKinds.some(
        (kinds) => kinds.includes('too-many-pitches') && kinds.includes('invalid-velocity'),
      ),
    ).toBe(true);
    expect(shapedKinds.some((kinds) => kinds.includes('duplicate-pitch'))).toBe(true);
    expect(shapedKinds.some((kinds) => kinds.includes('pitch-out-of-range'))).toBe(true);

    const edited = await fc.sample(mutatedTokens, { seed: SEED, numRuns: 300 });
    const editedKinds = edited.map((token) => kindsOf(expectedOf(token)));
    expect(editedKinds.some((kinds) => kinds.includes('invalid-token'))).toBe(true);
    expect(editedKinds.some((kinds) => !kinds.includes('invalid-token'))).toBe(true);
  }, 30_000);
});
