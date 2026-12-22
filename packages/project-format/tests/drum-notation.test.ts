import * as E from 'fp-ts/lib/Either.js';
import { describe, expect, it } from 'vitest';

import type { DrumLaneContext } from '../src/drum-notation.ts';
import { drumStepsPerBar, parseDrumLane } from '../src/drum-notation.ts';
import { notationError } from '../src/json-errors.ts';
import { barsOf, rightOf } from './notation-fixtures.ts';

const FOUR_FOUR = { numerator: 4, denominator: 4 } as const;

/**
 * A one-bar 4/4 kick lane context.
 */
const context = (overrides: Partial<DrumLaneContext> = {}): DrumLaneContext => ({
  path: 'clips.drums-a.steps.kick',
  timeSignature: FOUR_FOUR,
  bars: barsOf(1),
  sound: 'kick',
  ...overrides,
});

describe('drumStepsPerBar', () => {
  it('is the formula, at the specification examples and extremes', () => {
    expect(drumStepsPerBar({ numerator: 1, denominator: 8 })).toEqual({
      sixteenths: 2,
      thirtySeconds: 4,
    });
    expect(drumStepsPerBar({ numerator: 7, denominator: 8 })).toEqual({
      sixteenths: 14,
      thirtySeconds: 28,
    });
    expect(drumStepsPerBar({ numerator: 13, denominator: 8 })).toEqual({
      sixteenths: 26,
      thirtySeconds: 52,
    });
    expect(drumStepsPerBar({ numerator: 2, denominator: 2 })).toEqual({
      sixteenths: 16,
      thirtySeconds: 32,
    });
    expect(drumStepsPerBar({ numerator: 32, denominator: 2 })).toEqual({
      sixteenths: 256,
      thirtySeconds: 512,
    });
  });
});

describe('parseDrumLane', () => {
  it('reads sixteenths with accent, normal, and ghost velocities', () => {
    expect(rightOf(parseDrumLane(context(), '>...x...o.......'))).toEqual([
      { sound: 'kick', start: 0, velocity: 127 },
      { sound: 'kick', start: 480, velocity: 100 },
      { sound: 'kick', start: 960, velocity: 55 },
    ]);
  });

  it('reads thirty-seconds by length alone', () => {
    const hits = rightOf(parseDrumLane(context(), 'x.x.............................'));
    expect(hits).toEqual([
      { sound: 'kick', start: 0, velocity: 100 },
      { sound: 'kick', start: 120, velocity: 100 },
    ]);
  });

  it('repeats one string every bar, and reads one string per bar', () => {
    const twoBars = context({ bars: barsOf(2) });
    expect(rightOf(parseDrumLane(twoBars, 'x...............')).map((hit) => hit.start)).toEqual([
      0, 1920,
    ]);
    expect(
      rightOf(parseDrumLane(twoBars, ['x...............', '..x.............'])).map(
        (hit) => hit.start,
      ),
    ).toEqual([0, 2160]);
  });

  it('mixes resolutions between bars of one lane', () => {
    const twoBars = context({ bars: barsOf(2) });
    const hits = rightOf(
      parseDrumLane(twoBars, ['x...............', '.x..............................']),
    );
    expect(hits.map((hit) => hit.start)).toEqual([0, 1980]);
  });

  it('reads the 7/8 fixture lane and an all-rest lane', () => {
    const sevenEight = context({ timeSignature: { numerator: 7, denominator: 8 } });
    expect(rightOf(parseDrumLane(sevenEight, 'x.....x.......')).map((hit) => hit.start)).toEqual([
      0, 720,
    ]);
    expect(rightOf(parseDrumLane(context(), '................'))).toEqual([]);
  });

  it('reads velocity suffixes as their step, at any velocity (format 0.2)', () => {
    expect(rightOf(parseDrumLane(context(), 'x!118..o!52..>!90..x......'))).toEqual([
      { sound: 'kick', start: 0, velocity: 118 },
      { sound: 'kick', start: 360, velocity: 52 },
      { sound: 'kick', start: 720, velocity: 90 },
      { sound: 'kick', start: 1080, velocity: 100 },
    ]);
    // A suffix states its level exactly, suffix or not: x!100 is x.
    expect(rightOf(parseDrumLane(context(), 'x!100...............'))).toEqual([
      { sound: 'kick', start: 0, velocity: 100 },
    ]);
  });

  it('rejects bad suffixes by name, and counts steps, not characters', () => {
    const bad = parseDrumLane(context(), 'x!0................');
    expect(E.isLeft(bad) ? bad.left.map((error) => error.detail.kind) : []).toEqual([
      'invalid-velocity',
    ]);
    const leading = parseDrumLane(context(), 'x!01................');
    expect(E.isLeft(leading) ? leading.left.map((error) => error.detail.kind) : []).toEqual([
      'invalid-velocity',
    ]);
    // 17 characters but 16 steps is a lane, not a count error.
    expect(rightOf(parseDrumLane(context(), 'x!118...............'))).toHaveLength(1);
  });

  it('rejects a wrong step count with both expected counts', () => {
    expect(parseDrumLane(context({ path: 'clips.drums-a.steps.hat', sound: 'hat' }), 'x'.repeat(15))).toEqual(
      E.left([
        notationError('clips.drums-a.steps.hat', {
          kind: 'step-count-mismatch',
          steps: 15,
          sixteenths: 16,
          thirtySeconds: 32,
          timeSignature: FOUR_FOUR,
        }),
      ]),
    );
    expect(E.isLeft(parseDrumLane(context(), ''))).toBe(true);
    expect(E.isLeft(parseDrumLane(context(), 'x'.repeat(513)))).toBe(true);
  });

  it('names the bar of a bad string in an array, and collects bad bars', () => {
    const result = parseDrumLane(context({ bars: barsOf(2) }), ['x'.repeat(15), 'x'.repeat(17)]);
    expect(E.isLeft(result) ? result.left.map((error) => error.path) : []).toEqual([
      'clips.drums-a.steps.kick[0]',
      'clips.drums-a.steps.kick[1]',
    ]);
  });

  it('rejects a lane array that is not one string per bar', () => {
    expect(
      parseDrumLane(context({ bars: barsOf(2) }), [
        'x...............',
        'x...............',
        'x...............',
      ]),
    ).toEqual(
      E.left([
        notationError('clips.drums-a.steps.kick', {
          kind: 'lane-bar-count-mismatch',
          bars: 2,
          strings: 3,
        }),
      ]),
    );
    expect(E.isLeft(parseDrumLane(context(), []))).toBe(true);
  });

  it('rejects characters that are not steps, by position, before counting', () => {
    expect(parseDrumLane(context(), 'x.q.............')).toEqual(
      E.left([
        notationError('clips.drums-a.steps.kick', {
          kind: 'invalid-step-character',
          character: 'q',
          stepIndex: 2,
        }),
      ]),
    );
  });
});
