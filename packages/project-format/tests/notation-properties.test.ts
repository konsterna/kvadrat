import { barTicks } from '@kvadrat/domain/music';
import type { TimeSignature, TimeSignatureDenominator } from '@kvadrat/domain/music';
import * as E from 'fp-ts/lib/Either.js';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { parseChordBar } from '../src/chord-notation.js';
import { drumStepsPerBar, parseDrumLane } from '../src/drum-notation.js';
import {
  NOTATION_DURATIONS,
  parseChordSymbol,
  parseKeyName,
  parsePitchName,
  parseTimeSignatureString,
} from '../src/musical-names.js';
import { parseNoteNotation } from '../src/note-notation.js';
import { barsOf, rightOf } from './notation-fixtures.js';

/**
 * Every legal meter: the formula's whole domain is 96 values, so meter
 * properties are checked exhaustively, never sampled.
 */
const ALL_METERS: readonly TimeSignature[] = ([2, 4, 8] as const).flatMap(
  (denominator: TimeSignatureDenominator) =>
    Array.from({ length: 32 }, (_, index) => ({ numerator: index + 1, denominator })),
);

const FOUR_FOUR = { numerator: 4, denominator: 4 } as const;

/**
 * Strings over the notation alphabet, so fuzzing reaches past the first
 * token instead of dying on an arbitrary character.
 */
const notationish = fc
  .array(
    fc.constantFrom(
      'C4', 'F#4', 'Cb0', 'C4+E4', '.', '-', '|', '4n', '8n', '8n.', '8t', '1n', '!80',
      'C4!128', 'H4', 'x', 'Am', 'N.C.', ' ', '  ', '\t', 'xyz', '32n', 'C4+C4',
    ),
    { maxLength: 24 },
  )
  .map((parts) => parts.join(' '));

describe('exhaustive finite checks', () => {
  it('every legal duration is a whole positive number of ticks', () => {
    expect(NOTATION_DURATIONS).toHaveLength(16);
    NOTATION_DURATIONS.forEach((duration) => {
      expect(Number.isSafeInteger(duration.ticks)).toBe(true);
      expect(duration.ticks).toBeGreaterThan(0);
    });
  });

  it('every legal meter parses, and its bar, steps, and slots agree by formula', () => {
    expect(ALL_METERS).toHaveLength(96);
    ALL_METERS.forEach((meter) => {
      expect(
        rightOf(
          parseTimeSignatureString('timeSignature', `${String(meter.numerator)}/${String(meter.denominator)}`),
        ),
      ).toEqual(meter);
      const steps = drumStepsPerBar(meter);
      expect(Number.isSafeInteger(barTicks(meter))).toBe(true);
      expect(barTicks(meter) / steps.sixteenths).toBe(120);
      expect(barTicks(meter) / steps.thirtySeconds).toBe(60);
      // A full sixteenth lane and a per-beat chord bar exist in every meter.
      const lane = parseDrumLane(
        { path: 'clips.d.steps.kick', timeSignature: meter, bars: barsOf(1), sound: 'kick' },
        'x'.repeat(steps.sixteenths),
      );
      expect(rightOf(lane)).toHaveLength(steps.sixteenths);
      const chords = parseChordBar(
        { path: 'sections[0].chords[0]', timeSignature: meter },
        ['Am', ...Array.from({ length: meter.numerator - 1 }, () => '.')].join(' '),
      );
      expect(rightOf(chords)).toHaveLength(meter.numerator);
    });
  });

  it('every version 1 chord quality parses, on every root spelling', () => {
    const qualities = [
      '', 'm', 'maj7', 'm7', '7', 'm7b5', 'dim', 'dim7', 'aug', 'sus2', 'sus4', '6', 'm6',
      '9', 'm9', 'maj9', 'add9', '5', 'mMaj7',
    ];
    const roots = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'F#', 'Bb', 'Cb', 'B#'];
    roots.forEach((root) => {
      qualities.forEach((quality) => {
        const parsed = rightOf(parseChordSymbol('chords[0]', `${root}${quality}`));
        expect(parsed.quality).toBe(quality === '' ? 'major' : quality);
        expect(parsed.root).toBeGreaterThanOrEqual(0);
        expect(parsed.root).toBeLessThanOrEqual(11);
      });
    });
  });

  it('every pitch spelling either sounds inside C0 to B8 or is that one error', () => {
    const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
    const accidentals = ['', '#', 'b'];
    letters.forEach((letter) => {
      accidentals.forEach((accidental) => {
        Array.from({ length: 9 }, (_, octave) => octave).forEach((octave) => {
          const name = `${letter}${accidental}${String(octave)}`;
          const result = parsePitchName('clips.a', name);
          if (E.isRight(result)) {
            expect(result.right).toBeGreaterThanOrEqual(12);
            expect(result.right).toBeLessThanOrEqual(119);
          } else {
            expect(result.left.map((error) => error.detail.kind)).toEqual(['pitch-out-of-range']);
          }
        });
      });
    });
  });
});

describe('fuzzing: arbitrary input never throws and always returns Either', () => {
  it('note notation, arbitrary and notation-shaped', async () => {
    await fc.assert(
      fc.property(fc.oneof(fc.string({ maxLength: 200 }), notationish), (text) => {
        const result = parseNoteNotation(
          { path: 'clips.a', timeSignature: FOUR_FOUR, bars: barsOf(2) },
          text,
        );
        if (E.isRight(result)) {
          // Anything accepted lies inside the clip, in range, whole ticks.
          result.right.forEach((note) => {
            expect(note.start).toBeGreaterThanOrEqual(0);
            expect(note.start + note.duration).toBeLessThanOrEqual(3840);
            expect(Number.isSafeInteger(note.start)).toBe(true);
            expect(Number.isSafeInteger(note.duration)).toBe(true);
            expect(note.pitch).toBeGreaterThanOrEqual(12);
            expect(note.pitch).toBeLessThanOrEqual(119);
            expect(note.velocity).toBeGreaterThanOrEqual(1);
            expect(note.velocity).toBeLessThanOrEqual(127);
          });
        } else {
          expect(result.left.length).toBeGreaterThan(0);
        }
      }),
      { numRuns: 300, seed: 20261219 },
    );
  }, 30_000);

  it('drum lanes, strings and arrays', async () => {
    await fc.assert(
      fc.property(
        fc.oneof(
          fc.string({ maxLength: 80 }),
          fc.array(fc.constantFrom('x', '>', 'o', '.', 'q'), { maxLength: 40 }).map((c) => c.join('')),
          fc.array(fc.string({ maxLength: 40 }), { maxLength: 4 }),
        ),
        (lane) => {
          const result = parseDrumLane(
            { path: 'clips.d.steps.kick', timeSignature: FOUR_FOUR, bars: barsOf(2), sound: 'kick' },
            lane,
          );
          if (E.isRight(result)) {
            result.right.forEach((hit) => {
              expect(hit.start).toBeGreaterThanOrEqual(0);
              expect(hit.start).toBeLessThan(3840);
              expect(hit.start % 60).toBe(0);
              expect([55, 100, 127]).toContain(hit.velocity);
            });
          } else {
            expect(result.left.length).toBeGreaterThan(0);
          }
        },
      ),
      { numRuns: 300, seed: 20261219 },
    );
  }, 30_000);

  it('chord bars, chord symbols, keys, pitches, and time signatures', async () => {
    await fc.assert(
      fc.property(fc.oneof(fc.string({ maxLength: 80 }), notationish), (text) => {
        const bar = parseChordBar({ path: 'sections[0].chords[0]', timeSignature: FOUR_FOUR }, text);
        if (E.isRight(bar)) {
          expect([1, 4]).toContain(bar.right.length);
        }
        const meter = parseTimeSignatureString('timeSignature', text);
        if (E.isRight(meter)) {
          expect(meter.right.numerator).toBeGreaterThanOrEqual(1);
          expect(meter.right.numerator).toBeLessThanOrEqual(32);
          expect([2, 4, 8]).toContain(meter.right.denominator);
        }
        // The rest must simply answer, never throw.
        expect(E.isLeft(parseChordSymbol('chords[0]', text)) || E.isRight(parseChordSymbol('chords[0]', text))).toBe(true);
        expect(E.isLeft(parseKeyName('key', text)) || E.isRight(parseKeyName('key', text))).toBe(true);
        expect(E.isLeft(parsePitchName('clips.a', text)) || E.isRight(parsePitchName('clips.a', text))).toBe(true);
      }),
      { numRuns: 300, seed: 20261219 },
    );
  }, 30_000);
});

describe('generated valid notation', () => {
  it('any eight eighth-note events fill a 4/4 bar exactly', async () => {
    await fc.assert(
      fc.property(
        fc.array(fc.constantFrom('C4', 'F#4', 'Gb4', 'C4+E4+G4', 'A5!80', '.'), {
          minLength: 8,
          maxLength: 8,
        }),
        (events) => {
          const text = events.map((event, index) => (index === 0 ? `${event} 8n` : event)).join(' ');
          const notes = rightOf(
            parseNoteNotation({ path: 'clips.a', timeSignature: FOUR_FOUR, bars: barsOf(1) }, text),
          );
          notes.forEach((note) => {
            expect(note.duration).toBe(240);
            expect(note.start % 240).toBe(0);
          });
        },
      ),
      { numRuns: 100, seed: 20261219 },
    );
  }, 30_000);

  it('any step string of a legal length parses, and one step off never does', async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom(...ALL_METERS),
        fc.array(fc.constantFrom('x', '>', 'o', '.'), { minLength: 512, maxLength: 512 }),
        (meter, characters) => {
          const steps = drumStepsPerBar(meter);
          /** One lane under the generated meter. */
          const lane = (text: string) =>
            parseDrumLane(
              { path: 'clips.d.steps.hat', timeSignature: meter, bars: barsOf(1), sound: 'hat' },
              text,
            );
          expect(E.isRight(lane(characters.slice(0, steps.sixteenths).join('')))).toBe(true);
          expect(E.isRight(lane(characters.slice(0, steps.thirtySeconds).join('')))).toBe(true);
          expect(E.isLeft(lane(characters.slice(0, steps.sixteenths + 1).join('')))).toBe(true);
        },
      ),
      { numRuns: 50, seed: 20261219 },
    );
  }, 30_000);
});
