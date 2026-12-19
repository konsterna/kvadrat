import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { DomainError } from '../src/errors.js';
import type { ChordSlot, Key } from '../src/music.js';
import {
  barTicks,
  barsToTicks,
  beatTicks,
  DEFAULT_TIME_SIGNATURE,
  DRUM_SOUNDS,
  parsePitchClass,
  parseTimeSignature,
  pitchClassOf,
  swingDelayTicks,
} from '../src/music.js';
import { parsePitch, parseSwing } from '../src/primitives.js';

/**
 * Unwraps a value a test has already established is valid, failing the
 * test loudly instead of hiding a parser rejection.
 */
const rightOrThrow = <T>(either: Either<DomainError, T>): T => {
  if (E.isLeft(either)) {
    throw new Error(`Expected a valid value, got ${JSON.stringify(either.left)}`);
  }
  return either.right;
};

describe('parseTimeSignature', () => {
  it('accepts any numerator from 1 to 32 over 2, 4, or 8', () => {
    expect(parseTimeSignature(4, 4)).toEqual(E.right({ numerator: 4, denominator: 4 }));
    expect(parseTimeSignature(1, 8)).toEqual(E.right({ numerator: 1, denominator: 8 }));
    expect(parseTimeSignature(13, 8)).toEqual(E.right({ numerator: 13, denominator: 8 }));
    expect(parseTimeSignature(32, 2)).toEqual(E.right({ numerator: 32, denominator: 2 }));
    expect(DEFAULT_TIME_SIGNATURE).toEqual({ numerator: 4, denominator: 4 });
  });

  it('rejects every other meter exactly, without rounding', () => {
    const invalid: readonly (readonly [number, number])[] = [
      [0, 4],
      [33, 4],
      [4, 3],
      [4, 16],
      [4, 1],
      [3.5, 4],
      [4, 4.5],
      [-4, 4],
    ];
    invalid.forEach(([numerator, denominator]) => {
      expect(parseTimeSignature(numerator, denominator)).toEqual(
        E.left({ kind: 'invalid-time-signature', numerator, denominator }),
      );
    });
  });
});

describe('bar and beat ticks', () => {
  it('derives lengths by formula at PPQ 480', () => {
    const fourFour = rightOrThrow(parseTimeSignature(4, 4));
    expect(beatTicks(fourFour)).toBe(480);
    expect(barTicks(fourFour)).toBe(1920);
    const thirteenEight = rightOrThrow(parseTimeSignature(13, 8));
    expect(beatTicks(thirteenEight)).toBe(240);
    expect(barTicks(thirteenEight)).toBe(3120);
    const twoTwo = rightOrThrow(parseTimeSignature(2, 2));
    expect(beatTicks(twoTwo)).toBe(960);
    expect(barTicks(twoTwo)).toBe(1920);
    expect(barTicks(rightOrThrow(parseTimeSignature(1, 8)))).toBe(240);
    expect(barTicks(rightOrThrow(parseTimeSignature(32, 2)))).toBe(30720);
  });

  it('every legal meter has whole ticks and bars add up', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 32 }),
        fc.constantFrom(2, 4, 8),
        fc.integer({ min: 0, max: 512 }),
        (numerator, denominator, bars) => {
          const signature = rightOrThrow(parseTimeSignature(numerator, denominator));
          expect(Number.isInteger(beatTicks(signature))).toBe(true);
          expect(Number.isInteger(barTicks(signature))).toBe(true);
          expect(barTicks(signature)).toBe(numerator * beatTicks(signature));
          expect(barTicks(signature)).toBe((numerator * 1920) / denominator);
          expect(barsToTicks(signature, bars)).toBe(bars * barTicks(signature));
        },
      ),
    );
  }, 30_000);

  it('barsToTicks is total: invalid counts clamp to the song start', () => {
    const fourFour = rightOrThrow(parseTimeSignature(4, 4));
    expect(barsToTicks(fourFour, 0)).toBe(0);
    expect(barsToTicks(fourFour, -3)).toBe(0);
    expect(barsToTicks(fourFour, 2.9)).toBe(3840);
    expect(barsToTicks(fourFour, Number.NaN)).toBe(0);
  });
});

describe('pitch classes, keys, and chords', () => {
  it('parses 0 to 11 and rejects the rest exactly', () => {
    expect(parsePitchClass(0)).toEqual(E.right(0));
    expect(parsePitchClass(11)).toEqual(E.right(11));
    expect(parsePitchClass(12)).toEqual(
      E.left({ kind: 'out-of-range', field: 'pitchClass', value: 12, min: 0, max: 11 }),
    );
    expect(parsePitchClass(-1)).toEqual(
      E.left({ kind: 'out-of-range', field: 'pitchClass', value: -1, min: 0, max: 11 }),
    );
    expect(parsePitchClass(1.5)).toEqual(
      E.left({ kind: 'not-an-integer', field: 'pitchClass', value: 1.5 }),
    );
  });

  it('reads the pitch class of a pitch, C as 0', () => {
    expect(pitchClassOf(rightOrThrow(parsePitch(60)))).toBe(0);
    expect(pitchClassOf(rightOrThrow(parsePitch(69)))).toBe(9);
    expect(pitchClassOf(rightOrThrow(parsePitch(119)))).toBe(11);
  });

  it('models a key and every chord slot state as data', () => {
    const key: Key = { root: 9, mode: 'minor' };
    const slots: readonly ChordSlot[] = [
      { kind: 'chord', chord: { root: 9, quality: 'm7', bass: O.none } },
      { kind: 'chord', chord: { root: 0, quality: 'major', bass: O.some(4) } },
      { kind: 'continuation' },
      { kind: 'no-chord' },
    ];
    expect(key).toEqual({ root: 9, mode: 'minor' });
    expect(slots.map((slot) => slot.kind)).toEqual([
      'chord',
      'chord',
      'continuation',
      'no-chord',
    ]);
  });
});

describe('drum sounds and swing', () => {
  it('has the twelve sounds both kits share, in layout order', () => {
    expect(DRUM_SOUNDS).toEqual([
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
    ]);
  });

  it('swing delays the odd sixteenth by swing / 100 * 40 ticks', () => {
    expect(swingDelayTicks(rightOrThrow(parseSwing(0)))).toBe(0);
    expect(swingDelayTicks(rightOrThrow(parseSwing(50)))).toBe(20);
    expect(swingDelayTicks(rightOrThrow(parseSwing(100)))).toBe(40);
    // Deliberately fractional: renderers convert absolute ticks to
    // samples once, so rounding here would only add drift.
    expect(swingDelayTicks(rightOrThrow(parseSwing(33)))).toBeCloseTo(13.2);
  });
});
