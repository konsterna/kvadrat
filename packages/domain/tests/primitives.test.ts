import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { DomainError } from '../src/errors.js';
import {
  addDuration,
  parseBarCount,
  parseBarNumber,
  parseDurationTicks,
  parseIdentifier,
  parsePan,
  parsePercent,
  parsePitch,
  parsePresetSlot,
  parseSwing,
  parseTempo,
  parseTick,
  parseVelocity,
  PPQ,
  ZERO_TICK,
} from '../src/primitives.js';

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

describe('PPQ', () => {
  it('is 480 ticks per quarter note', () => {
    expect(PPQ).toBe(480);
  });
});

describe('integer primitive parsers', () => {
  const cases: readonly {
    readonly field: string;
    readonly parse: (value: number) => Either<DomainError, number>;
    readonly min: number;
    readonly max: number;
  }[] = [
    { field: 'tick', parse: parseTick, min: 0, max: Number.MAX_SAFE_INTEGER },
    {
      field: 'durationTicks',
      parse: parseDurationTicks,
      min: 1,
      max: Number.MAX_SAFE_INTEGER,
    },
    { field: 'tempo', parse: parseTempo, min: 40, max: 240 },
    { field: 'swing', parse: parseSwing, min: 0, max: 100 },
    { field: 'velocity', parse: parseVelocity, min: 1, max: 127 },
    { field: 'percent', parse: parsePercent, min: 0, max: 100 },
    { field: 'pan', parse: parsePan, min: -100, max: 100 },
    { field: 'barCount', parse: parseBarCount, min: 1, max: 64 },
    { field: 'barNumber', parse: parseBarNumber, min: 1, max: 64 },
    { field: 'presetSlot', parse: parsePresetSlot, min: 0, max: 255 },
    { field: 'pitch', parse: parsePitch, min: 12, max: 119 },
  ];

  cases.forEach(({ field, parse, min, max }) => {
    it(`${field} accepts both boundaries`, () => {
      expect(parse(min)).toEqual(E.right(min));
      expect(parse(max)).toEqual(E.right(max));
    });

    it(`${field} rejects one step outside each boundary exactly`, () => {
      expect(parse(min - 1)).toEqual(
        E.left({ kind: 'out-of-range', field, value: min - 1, min, max }),
      );
      expect(parse(max + 1)).toEqual(
        E.left({ kind: 'out-of-range', field, value: max + 1, min, max }),
      );
    });

    it(`${field} rejects non-integers instead of rounding them`, () => {
      expect(parse(min + 0.5)).toEqual(
        E.left({ kind: 'not-an-integer', field, value: min + 0.5 }),
      );
      expect(parse(Number.NaN)).toEqual(
        E.left({ kind: 'not-an-integer', field, value: Number.NaN }),
      );
      expect(parse(Number.POSITIVE_INFINITY)).toEqual(
        E.left({ kind: 'not-an-integer', field, value: Number.POSITIVE_INFINITY }),
      );
    });
  });

  it('pitch spans C0 to B8 with middle C at 60', () => {
    expect(parsePitch(12)).toEqual(E.right(12));
    expect(parsePitch(60)).toEqual(E.right(60));
    expect(parsePitch(119)).toEqual(E.right(119));
    expect(parsePitch(11)).toEqual(
      E.left({ kind: 'out-of-range', field: 'pitch', value: 11, min: 12, max: 119 }),
    );
  });

  it('accepts every preset slot and tempo in range', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 255 }),
        fc.integer({ min: 40, max: 240 }),
        (slot, tempo) => {
          expect(parsePresetSlot(slot)).toEqual(E.right(slot));
          expect(parseTempo(tempo)).toEqual(E.right(tempo));
        },
      ),
    );
  }, 30_000);
});

describe('parseIdentifier', () => {
  it('accepts lowercase hyphenated identifiers up to 32 characters', () => {
    expect(parseIdentifier('a')).toEqual(E.right('a'));
    expect(parseIdentifier('drums-fill-2')).toEqual(E.right('drums-fill-2'));
    expect(parseIdentifier('a'.repeat(32))).toEqual(E.right('a'.repeat(32)));
  });

  it('rejects anything outside the pattern exactly', () => {
    const invalid = ['', 'Lead', '2lead', '-lead', 'lead_a', 'lead a', 'a'.repeat(33), 'lead!'];
    invalid.forEach((value) => {
      expect(parseIdentifier(value)).toEqual(E.left({ kind: 'invalid-identifier', value }));
    });
  });
});

describe('tick arithmetic', () => {
  it('starts at zero and adds durations', () => {
    expect(ZERO_TICK).toBe(0);
    const quarter = rightOrThrow(parseDurationTicks(PPQ));
    expect(addDuration(ZERO_TICK, quarter)).toBe(480);
    expect(addDuration(rightOrThrow(parseTick(1920)), quarter)).toBe(2400);
  });

  it('never leaves the safe integer range', () => {
    const last = rightOrThrow(parseTick(Number.MAX_SAFE_INTEGER));
    expect(addDuration(last, rightOrThrow(parseDurationTicks(1)))).toBe(
      Number.MAX_SAFE_INTEGER,
    );
  });

  it('adding a duration moves forward by exactly that duration', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.integer({ min: 1, max: 1_000_000 }),
        (tick, duration) => {
          expect(
            addDuration(rightOrThrow(parseTick(tick)), rightOrThrow(parseDurationTicks(duration))),
          ).toBe(tick + duration);
        },
      ),
    );
  }, 30_000);
});
