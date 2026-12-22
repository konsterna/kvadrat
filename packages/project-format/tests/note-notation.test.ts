import * as E from 'fp-ts/lib/Either.js';
import { describe, expect, it } from 'vitest';

import { notationError } from '../src/json-errors.ts';
import type { NoteNotationContext } from '../src/note-notation.ts';
import { parseNoteNotation } from '../src/note-notation.ts';
import { barsOf, rightOf } from './notation-fixtures.ts';

const FOUR_FOUR = { numerator: 4, denominator: 4 } as const;

/**
 * A one-bar 4/4 clip context, the shape most cases need.
 */
const context = (overrides: Partial<NoteNotationContext> = {}): NoteNotationContext => ({
  path: 'clips.melody',
  timeSignature: FOUR_FOUR,
  bars: barsOf(1),
  ...overrides,
});

describe('parseNoteNotation, valid notation', () => {
  it('defaults the first event to a quarter and inherits durations', () => {
    expect(rightOf(parseNoteNotation(context(), 'C5 E5 G5 E5'))).toEqual([
      { pitch: 72, start: 0, duration: 480, velocity: 100 },
      { pitch: 76, start: 480, duration: 480, velocity: 100 },
      { pitch: 79, start: 960, duration: 480, velocity: 100 },
      { pitch: 76, start: 1440, duration: 480, velocity: 100 },
    ]);
  });

  it('reads the fixture bass line: rests, a bar line, and a tie', () => {
    const notes = rightOf(
      parseNoteNotation(
        context({ path: 'clips.bass-a', bars: barsOf(2) }),
        'A1 8n . A1 8n . C2 8n . E2 8n . | F1 8n . F1 8n . G1 4n -',
      ),
    );
    expect(notes).toEqual([
      { pitch: 33, start: 0, duration: 240, velocity: 100 },
      { pitch: 33, start: 480, duration: 240, velocity: 100 },
      { pitch: 36, start: 960, duration: 240, velocity: 100 },
      { pitch: 40, start: 1440, duration: 240, velocity: 100 },
      { pitch: 29, start: 1920, duration: 240, velocity: 100 },
      { pitch: 29, start: 2400, duration: 240, velocity: 100 },
      // G1 4n tied by an inherited quarter: one note of a half.
      { pitch: 31, start: 2880, duration: 960, velocity: 100 },
    ]);
  });

  it('does not reset inheritance at a bar line, and allows a final bar line', () => {
    const notes = rightOf(
      parseNoteNotation(context({ bars: barsOf(2) }), 'C4 8n C4 C4 C4 C4 C4 C4 C4 | D4 D4 D4 D4 D4 D4 D4 D4 |'),
    );
    expect(notes).toHaveLength(16);
    expect(notes[8]).toEqual({ pitch: 62, start: 1920, duration: 240, velocity: 100 });
  });

  it('ties across a bar line, extending every pitch of a chord', () => {
    expect(
      rightOf(parseNoteNotation(context({ bars: barsOf(2) }), 'C4+E4 1n | - 2n . 2n')),
    ).toEqual([
      { pitch: 60, start: 0, duration: 2880, velocity: 100 },
      { pitch: 64, start: 0, duration: 2880, velocity: 100 },
    ]);
  });

  it('chains ties, and a tie duration is what the next event inherits', () => {
    expect(rightOf(parseNoteNotation(context(), 'C4 4n - 8n - D4 . 4n.'))).toEqual([
      { pitch: 60, start: 0, duration: 960, velocity: 100 },
      { pitch: 62, start: 960, duration: 240, velocity: 100 },
    ]);
  });

  it('applies velocity to one event only, never inheriting it', () => {
    const notes = rightOf(parseNoteNotation(context(), 'A5!110 4n G5 E5!1 G5!127'));
    expect(notes.map((note) => note.velocity)).toEqual([110, 100, 1, 127]);
  });

  it('shares one duration and velocity across a chord of eight', () => {
    const notes = rightOf(
      parseNoteNotation(context(), 'C3+E3+G3+B3+D4+F4+A4+C5!80 1n'),
    );
    expect(notes).toHaveLength(8);
    expect(notes.every((note) => note.duration === 1920 && note.velocity === 80)).toBe(true);
  });

  it('fills a quarter with three eighth triplets, and reads dots', () => {
    expect(rightOf(parseNoteNotation(context(), 'C4 8t D4 E4 F4 4n. G4 8n A4 4n'))).toEqual([
      { pitch: 60, start: 0, duration: 160, velocity: 100 },
      { pitch: 62, start: 160, duration: 160, velocity: 100 },
      { pitch: 64, start: 320, duration: 160, velocity: 100 },
      { pitch: 65, start: 480, duration: 720, velocity: 100 },
      { pitch: 67, start: 1200, duration: 240, velocity: 100 },
      { pitch: 69, start: 1440, duration: 480, velocity: 100 },
    ]);
  });

  it('knows 1n is a whole note, not one bar: 3/4 and 6/8 fill with 2n.', () => {
    const threeFour = context({ timeSignature: { numerator: 3, denominator: 4 } });
    const sixEight = context({ timeSignature: { numerator: 6, denominator: 8 } });
    expect(rightOf(parseNoteNotation(threeFour, 'C4 2n.'))).toHaveLength(1);
    expect(rightOf(parseNoteNotation(sixEight, 'C4 2n.'))).toHaveLength(1);
    expect(E.isLeft(parseNoteNotation(threeFour, 'C4 1n'))).toBe(true);
  });

  it('reads the 7/8 fixture riff and a 13/8 bar by formula', () => {
    const sevenEight = context({ timeSignature: { numerator: 7, denominator: 8 } });
    expect(rightOf(parseNoteNotation(sevenEight, 'A4 8n C5 E5 A5 G5 E5 C5'))).toHaveLength(7);
    const thirteenEight = context({ timeSignature: { numerator: 13, denominator: 8 } });
    expect(rightOf(parseNoteNotation(thirteenEight, 'C4 1n - 2n - 8n'))).toEqual([
      { pitch: 60, start: 0, duration: 3120, velocity: 100 },
    ]);
  });

  it('allows a clip of rests, enharmonic spellings, and extra whitespace', () => {
    expect(rightOf(parseNoteNotation(context(), '. 1n'))).toEqual([]);
    expect(rightOf(parseNoteNotation(context(), '  F#4\t2n\n Gb4 2n '))).toEqual([
      { pitch: 66, start: 0, duration: 960, velocity: 100 },
      { pitch: 66, start: 960, duration: 960, velocity: 100 },
    ]);
  });
});

describe('parseNoteNotation, fraction durations (format 0.2)', () => {
  it('reads a fraction of a whole note as exact ticks', () => {
    // 7/64 of a whole note is 210 ticks: the draft bass length.
    expect(rightOf(parseNoteNotation(context(), 'C4 7/64n . 57/64n'))).toEqual([
      { pitch: 60, start: 0, duration: 210, velocity: 100 },
    ]);
    // Unreduced fractions read too, and 5/96n is the draft's 100.
    expect(rightOf(parseNoteNotation(context(), 'C4 10/192n . 91/96n'))).toEqual([
      { pitch: 60, start: 0, duration: 100, velocity: 100 },
    ]);
  });

  it('rejects fractions that are not durations', () => {
    // Not a whole number of ticks, a zero part, a leading zero.
    ['C4 1/7n', 'C4 0/64n', 'C4 7/0n', 'C4 07/64n', 'C4 7/64'].forEach((text) => {
      const result = parseNoteNotation(context(), text);
      expect(E.isLeft(result) ? result.left.map((error) => error.detail.kind) : []).toContain(
        'invalid-token',
      );
    });
  });
});

describe('parseNoteNotation, structural errors', () => {
  it('collects every bad token, and stops before meaningless arithmetic', () => {
    expect(parseNoteNotation(context(), 'H4 4n C4 xyz')).toEqual(
      E.left([
        notationError('clips.melody', { kind: 'invalid-token', token: 'H4', tokenIndex: 0 }),
        notationError('clips.melody', { kind: 'invalid-token', token: 'xyz', tokenIndex: 3 }),
      ]),
    );
  });

  it('rejects empty notation, a leading duration, and a doubled duration', () => {
    expect(parseNoteNotation(context(), '  ')).toEqual(
      E.left([notationError('clips.melody', { kind: 'empty-notation' })]),
    );
    expect(parseNoteNotation(context(), '8n C4')).toEqual(
      E.left([
        notationError('clips.melody', { kind: 'unexpected-duration', token: '8n', tokenIndex: 0 }),
      ]),
    );
    expect(parseNoteNotation(context(), 'C4 8n 4n')).toEqual(
      E.left([
        notationError('clips.melody', { kind: 'unexpected-duration', token: '4n', tokenIndex: 2 }),
      ]),
    );
    expect(parseNoteNotation(context(), '| 8n')).toEqual(
      E.left([
        notationError('clips.melody', { kind: 'unexpected-duration', token: '8n', tokenIndex: 1 }),
      ]),
    );
  });

  it('rejects velocity outside 1 to 127, leading zeros, and nine pitches', () => {
    expect(parseNoteNotation(context(), 'C4!128 1n')).toEqual(
      E.left([
        notationError('clips.melody', {
          kind: 'invalid-velocity',
          token: 'C4!128',
          written: '128',
        }),
      ]),
    );
    expect(parseNoteNotation(context(), 'C4!0 1n')).toEqual(
      E.left([
        notationError('clips.melody', { kind: 'invalid-velocity', token: 'C4!0', written: '0' }),
      ]),
    );
    expect(parseNoteNotation(context(), 'C4!007 1n')).toEqual(
      E.left([
        notationError('clips.melody', {
          kind: 'invalid-velocity',
          token: 'C4!007',
          written: '007',
        }),
      ]),
    );
    const nine = 'C3+D3+E3+F3+G3+A3+B3+C4+D4';
    expect(parseNoteNotation(context(), `${nine} 1n`)).toEqual(
      E.left([
        notationError('clips.melody', { kind: 'too-many-pitches', token: nine, count: 9 }),
      ]),
    );
  });

  it('rejects durations and spellings the schema pattern rejects', () => {
    const bad = ['C4 3n', 'C4 64n', 'C4 1t', 'C4 32t', 'C4 8n..', 'c4 1n', 'C4!80!90 1n', '.!80 1n', '-!80 1n', 'C4+ 1n', 'C44 1n'];
    bad.forEach((text) => {
      expect(E.isLeft(parseNoteNotation(context(), text))).toBe(true);
    });
  });
});

describe('parseNoteNotation, semantic errors', () => {
  it('names how much too long a bar is, in ticks and bars', () => {
    expect(parseNoteNotation(context(), 'C5 4n E5 G5 E5 C5 8n')).toEqual(
      E.left([
        notationError('clips.melody', {
          kind: 'clip-length-mismatch',
          bars: 1,
          timeSignature: FOUR_FOUR,
          expectedTicks: 1920,
          actualTicks: 2160,
          firstBar: 1,
        }),
      ]),
    );
  });

  it('localizes a length error to the tail after the last correct bar line', () => {
    expect(parseNoteNotation(context({ bars: barsOf(2) }), 'C4 1n | D4 2n')).toEqual(
      E.left([
        notationError('clips.melody', {
          kind: 'clip-length-mismatch',
          bars: 2,
          timeSignature: FOUR_FOUR,
          expectedTicks: 3840,
          actualTicks: 2880,
          firstBar: 2,
        }),
      ]),
    );
  });

  it('rejects a bar line off a boundary, early and late, with the amount', () => {
    expect(parseNoteNotation(context({ bars: barsOf(2) }), 'C4 2n. C4 8n | D4 8n D4 1n')).toEqual(
      E.left([
        notationError('clips.melody', {
          kind: 'misplaced-bar-line',
          bar: 1,
          timeSignature: FOUR_FOUR,
          differenceTicks: -240,
        }),
      ]),
    );
    expect(parseNoteNotation(context({ bars: barsOf(2) }), 'C4 1n C4 8n | D4 2n. D4 8n')).toEqual(
      E.left([
        notationError('clips.melody', {
          kind: 'misplaced-bar-line',
          bar: 1,
          timeSignature: FOUR_FOUR,
          differenceTicks: 240,
        }),
      ]),
    );
  });

  it('rejects a tie with nothing to extend and a tie after a rest', () => {
    expect(parseNoteNotation(context(), '- 1n')).toEqual(
      E.left([notationError('clips.melody', { kind: 'tie-without-previous', bar: 1 })]),
    );
    expect(parseNoteNotation(context(), '. 2n - 2n')).toEqual(
      E.left([notationError('clips.melody', { kind: 'tie-after-rest', bar: 1 })]),
    );
  });

  it('rejects duplicate sounding pitches and pitches out of range', () => {
    expect(parseNoteNotation(context(), 'C4+B#3 1n')).toEqual(
      E.left([
        notationError('clips.melody', { kind: 'duplicate-pitch', token: 'C4+B#3', name: 'B#3' }),
      ]),
    );
    expect(parseNoteNotation(context(), 'Cb0 1n')).toEqual(
      E.left([
        notationError('clips.melody', { kind: 'pitch-out-of-range', token: 'Cb0', name: 'Cb0' }),
      ]),
    );
  });

  it('collects independent semantic errors together', () => {
    const result = parseNoteNotation(context(), 'C4+C4 2n . 4n - 8n');
    expect(E.isLeft(result) ? result.left.map((error) => error.detail.kind) : []).toEqual([
      'duplicate-pitch',
      'tie-after-rest',
      'clip-length-mismatch',
    ]);
  });
});
