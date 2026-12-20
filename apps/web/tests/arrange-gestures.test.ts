import * as fc from 'fast-check';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import type { GestureGrid } from '../src/arrange/gestures';
import {
  barAtPixels,
  DEFAULT_EDGE_WIDTH_PIXELS,
  duplicatePlacementAfterCommand,
  duplicatePlacementCommand,
  loopEntry,
  loopRangeForBars,
  loopRangeForPixelSelection,
  movePlacementCommand,
  placementZoneAtOffset,
  seekTickAtPixels,
  trimPlacementEndCommand,
  trimPlacementStartCommand,
} from '../src/arrange/gestures';
import type { SnapMode } from '../src/arrange/geometry';
import {
  ARRANGE_ZOOM_LEVELS,
  scaleAtZoomLevel,
  snapStepTicks,
  tickToPixels,
} from '../src/arrange/geometry';
import {
  FOUR_FOUR,
  durationOf,
  idOf,
  meterOf,
  placementOf,
  tickOf,
  trackOf,
} from './arrange-fixtures';

/** The grid most examples drag on: default zoom, 4/4, a stated snap. */
const gridOf = (snap: SnapMode): GestureGrid => ({
  scale: scaleAtZoomLevel(24),
  timeSignature: FOUR_FOUR,
  snap,
});

/** Meters of each denominator shape, for the gesture properties. */
const gestureMeter = fc.constantFrom(FOUR_FOUR, meterOf(13, 8), meterOf(3, 2), meterOf(1, 4));

/** Any snap mode. */
const anySnap: fc.Arbitrary<SnapMode> = fc.constantFrom('off', 'beat', 'bar');

/**
 * A valid placement span by construction, with material left on both
 * sides of the window, and the clip length that contains it. Starts
 * and trims land off the grid as often as on it.
 */
const anySpan = fc
  .record({
    start: fc.integer({ min: 0, max: 40_000 }),
    offset: fc.integer({ min: 0, max: 8_000 }),
    length: fc.integer({ min: 1, max: 12_000 }),
    after: fc.integer({ min: 0, max: 8_000 }),
  })
  .map((span) => ({
    placement: placementOf(span),
    clipLength: durationOf(span.offset + span.length + span.after),
  }));

describe('moving a placement', () => {
  it('snaps the start a drag states and takes the row it ends on', () => {
    const placement = placementOf({ start: 1920, offset: 0, length: 1920 });
    // 100 pixels at 24 a quarter is 2000 ticks: bar snap lands bar three.
    expect(movePlacementCommand(gridOf('bar'), placement, 100, trackOf(3))).toEqual({
      kind: 'move-placement', placement: placement.id, track: 3, start: 3840,
    });
    expect(movePlacementCommand(gridOf('off'), placement, 100, trackOf(0)).start).toBe(3920);
    expect(movePlacementCommand(gridOf('beat'), placement, -20, trackOf(0)).start).toBe(1440);
  });

  it('never states a tick before the song, and leaves the song end to the domain', () => {
    const placement = placementOf({ start: 1920, offset: 0, length: 1920 });
    expect(movePlacementCommand(gridOf('bar'), placement, -10_000, trackOf(0)).start).toBe(0);
    // Past any song end on purpose: the domain refuses it by name and the
    // screen shows that, instead of a second copy of the rule here.
    expect(movePlacementCommand(gridOf('bar'), placement, 10_000, trackOf(0)).start).toBe(
      201_600,
    );
  });

  it(
    'gives the same command for the same musical drag at any zoom',
    async () => {
      await fc.assert(
        fc.property(
          gestureMeter,
          anySnap,
          anySpan,
          fc.integer({ min: -30_000, max: 30_000 }),
          (timeSignature, snap, { placement }, deltaTicks) => {
            const starts = ARRANGE_ZOOM_LEVELS.map((zoom) => {
              const scale = scaleAtZoomLevel(zoom);
              return movePlacementCommand(
                { scale, timeSignature, snap },
                placement,
                tickToPixels(scale, deltaTicks),
                trackOf(1),
              ).start;
            });
            expect(new Set(starts).size).toBe(1);
          },
        ),
        { seed: 20261222, numRuns: 300 },
      );
    },
    30_000,
  );
});

describe('trimming a placement', () => {
  it('trims the start by moving start, offset, and length together, end fixed', () => {
    const placement = placementOf({ start: 1920, offset: 960, length: 3840 });
    // One bar later: a bar less plays, a bar more is trimmed off the clip.
    expect(trimPlacementStartCommand(gridOf('bar'), placement, 96)).toEqual({
      kind: 'set-placement-span', placement: placement.id,
      start: 3840, offset: 2880, length: 1920,
    });
    // Dragging far earlier stops where the clip material runs out.
    expect(trimPlacementStartCommand(gridOf('off'), placement, -10_000)).toEqual({
      kind: 'set-placement-span', placement: placement.id,
      start: 960, offset: 0, length: 4800,
    });
    // Dragging through the end stops at one snap step of music.
    expect(trimPlacementStartCommand(gridOf('beat'), placement, 10_000).length).toBe(480);
  });

  it('stops a start trim at the song start when the offset reaches past it', () => {
    const placement = placementOf({ start: 480, offset: 1920, length: 1920 });
    expect(trimPlacementStartCommand(gridOf('off'), placement, -10_000)).toEqual({
      kind: 'set-placement-span', placement: placement.id,
      start: 0, offset: 1440, length: 2400,
    });
  });

  it('trims the end inside the clip material, start and offset untouched', () => {
    const placement = placementOf({ start: 1920, offset: 960, length: 3840 });
    const clipLength = durationOf(7680);
    expect(trimPlacementEndCommand(gridOf('bar'), placement, clipLength, 96)).toEqual({
      kind: 'set-placement-span', placement: placement.id,
      start: 1920, offset: 960, length: 5760,
    });
    // The clip has 6720 ticks left after the offset, and no drag invents more.
    expect(trimPlacementEndCommand(gridOf('off'), placement, clipLength, 10_000).length).toBe(
      6720,
    );
    expect(trimPlacementEndCommand(gridOf('bar'), placement, clipLength, -10_000).length).toBe(
      1920,
    );
  });

  it('never shrinks a block shorter than the grid below what it already is', () => {
    const placement = placementOf({ start: 3840, offset: 0, length: 480 });
    expect(trimPlacementEndCommand(gridOf('bar'), placement, durationOf(1920), -10_000).length)
      .toBe(480);
    expect(trimPlacementStartCommand(gridOf('bar'), placement, 10_000).length).toBe(480);
  });

  it(
    'keeps every trim inside its material, positive, and at least its minimum',
    async () => {
      await fc.assert(
        fc.property(
          gestureMeter,
          anySnap,
          anySpan,
          fc.double({ min: -5_000, max: 5_000, noNaN: true }),
          (timeSignature, snap, { placement, clipLength }, deltaPixels) => {
            const grid: GestureGrid = { scale: scaleAtZoomLevel(24), timeSignature, snap };
            const minimum = Math.min(snapStepTicks(snap, timeSignature), placement.length);
            const fromStart = trimPlacementStartCommand(grid, placement, deltaPixels);
            // The end and the clip window's end are exactly where they were.
            expect(fromStart.start + fromStart.length).toBe(placement.start + placement.length);
            expect(fromStart.offset + fromStart.length).toBe(placement.offset + placement.length);
            expect(fromStart.length).toBeGreaterThanOrEqual(minimum);
            const fromEnd = trimPlacementEndCommand(grid, placement, clipLength, deltaPixels);
            expect(fromEnd.start).toBe(placement.start);
            expect(fromEnd.offset).toBe(placement.offset);
            expect(fromEnd.length).toBeGreaterThanOrEqual(minimum);
            expect(fromEnd.offset + fromEnd.length).toBeLessThanOrEqual(clipLength);
          },
        ),
        { seed: 20261223, numRuns: 500 },
      );
    },
    30_000,
  );
});

describe('duplicating a placement', () => {
  it('repeats a block where it ends, or where an option drag states', () => {
    const placement = placementOf({ start: 1920, offset: 480, length: 2880, track: 2 });
    expect(duplicatePlacementAfterCommand(placement, idOf('block-2'))).toEqual({
      kind: 'duplicate-placement', source: placement.id, id: idOf('block-2'),
      track: 2, start: 4800,
    });
    expect(
      duplicatePlacementCommand(gridOf('bar'), placement, idOf('block-2'), 96, trackOf(4)),
    ).toEqual({
      kind: 'duplicate-placement', source: placement.id, id: idOf('block-2'),
      track: 4, start: 3840,
    });
  });
});

describe('pointer zones, seeking, and loop selection', () => {
  it('reads trim edges and a body, thirds when the block is narrow', () => {
    expect(DEFAULT_EDGE_WIDTH_PIXELS).toBe(8);
    expect(placementZoneAtOffset(96, 0)).toEqual(O.some('trim-start'));
    expect(placementZoneAtOffset(96, 7.9)).toEqual(O.some('trim-start'));
    expect(placementZoneAtOffset(96, 8)).toEqual(O.some('body'));
    expect(placementZoneAtOffset(96, 88)).toEqual(O.some('trim-end'));
    expect(placementZoneAtOffset(96, 96)).toEqual(O.none);
    expect(placementZoneAtOffset(96, -1)).toEqual(O.none);
    // Twelve pixels wide: three zones of four, so the body never vanishes.
    expect(placementZoneAtOffset(12, 3.9)).toEqual(O.some('trim-start'));
    expect(placementZoneAtOffset(12, 6)).toEqual(O.some('body'));
    expect(placementZoneAtOffset(12, 8)).toEqual(O.some('trim-end'));
    expect(placementZoneAtOffset(96, 15, 20)).toEqual(O.some('trim-start'));
  });

  it('seeks to the snapped tick a ruler pixel states, inside the song', () => {
    expect(seekTickAtPixels(gridOf('bar'), 100, tickOf(11520))).toBe(1920);
    expect(seekTickAtPixels(gridOf('off'), -10, tickOf(11520))).toBe(0);
    expect(seekTickAtPixels(gridOf('off'), 99_999, tickOf(11520))).toBe(11520);
  });

  it('reads bars from pixels, clamped to the song', () => {
    const scale = scaleAtZoomLevel(24);
    expect(barAtPixels(scale, FOUR_FOUR, 0, 6)).toEqual(O.some(1));
    expect(barAtPixels(scale, FOUR_FOUR, 95.9, 6)).toEqual(O.some(1));
    expect(barAtPixels(scale, FOUR_FOUR, 96, 6)).toEqual(O.some(2));
    expect(barAtPixels(scale, FOUR_FOUR, -500, 6)).toEqual(O.some(1));
    expect(barAtPixels(scale, FOUR_FOUR, 99_999, 6)).toEqual(O.some(6));
    expect(barAtPixels(scale, FOUR_FOUR, 0, 0)).toEqual(O.none);
  });

  it('turns an inclusive bar selection, either way round, into a loop range', () => {
    expect(loopRangeForBars(FOUR_FOUR, 2, 4, 6)).toEqual(O.some({ start: 1920, end: 7680 }));
    expect(loopRangeForBars(FOUR_FOUR, 4, 2, 6)).toEqual(O.some({ start: 1920, end: 7680 }));
    expect(loopRangeForBars(FOUR_FOUR, 3, 3, 6)).toEqual(O.some({ start: 3840, end: 5760 }));
    expect(loopRangeForBars(FOUR_FOUR, -5, 99, 6)).toEqual(O.some({ start: 0, end: 11520 }));
    expect(loopRangeForBars(FOUR_FOUR, 1, 1, 0)).toEqual(O.none);
    expect(loopRangeForBars(meterOf(13, 8), 2, 2, 4)).toEqual(O.some({ start: 3120, end: 6240 }));
  });

  it('turns a pixel drag over the ruler into the bars it touches', () => {
    const scale = scaleAtZoomLevel(24);
    expect(loopRangeForPixelSelection(scale, FOUR_FOUR, 100, 300, 6)).toEqual(
      O.some({ start: 1920, end: 7680 }),
    );
    expect(loopRangeForPixelSelection(scale, FOUR_FOUR, 300, 100, 6)).toEqual(
      O.some({ start: 1920, end: 7680 }),
    );
    expect(loopRangeForPixelSelection(scale, FOUR_FOUR, 0, 0, 0)).toEqual(O.none);
  });

  it(
    'always states a nonempty, bar-aligned loop inside the song',
    async () => {
      await fc.assert(
        fc.property(
          gestureMeter,
          fc.integer({ min: 1, max: 512 }),
          fc.integer({ min: -20, max: 600 }),
          fc.integer({ min: -20, max: 600 }),
          (timeSignature, bars, first, last) => {
            const range = loopRangeForBars(timeSignature, first, last, bars);
            expect(O.isSome(range)).toBe(true);
            if (O.isSome(range)) {
              const bar = snapStepTicks('bar', timeSignature);
              expect(range.value.start % bar).toBe(0);
              expect(range.value.end % bar).toBe(0);
              expect(range.value.start).toBeLessThan(range.value.end);
              expect(range.value.end).toBeLessThanOrEqual(bars * bar);
              expect(loopRangeForBars(timeSignature, last, first, bars)).toEqual(range);
            }
          },
        ),
        { seed: 20261224, numRuns: 300 },
      );
    },
    30_000,
  );
});

describe('entering a loop range', () => {
  const range = { start: tickOf(1920), end: tickOf(7680) };

  it('stays where the playhead already stands inside the half-open range', () => {
    expect(loopEntry(range, 1920)).toEqual({ kind: 'stay' });
    expect(loopEntry(range, 4000.5)).toEqual({ kind: 'stay' });
    expect(loopEntry(range, 7679.999)).toEqual({ kind: 'stay' });
  });

  it('seeks to the start from before, at the end, and past the end', () => {
    // At or past the end is the reported silence: the engine rightly
    // never loops a position stated there, so enabling the range is
    // the moment the screen must bring the playhead inside it.
    expect(loopEntry(range, 0)).toEqual({ kind: 'seek-to-start', tick: 1920 });
    expect(loopEntry(range, 1919.999)).toEqual({ kind: 'seek-to-start', tick: 1920 });
    expect(loopEntry(range, 7680)).toEqual({ kind: 'seek-to-start', tick: 1920 });
    expect(loopEntry(range, 30_000)).toEqual({ kind: 'seek-to-start', tick: 1920 });
    expect(loopEntry(range, Number.NaN)).toEqual({ kind: 'seek-to-start', tick: 1920 });
  });

  it(
    'always lands inside the range, and only moves a playhead outside it',
    async () => {
      await fc.assert(
        fc.property(
          fc.integer({ min: 0, max: 40_000 }),
          fc.integer({ min: 1, max: 20_000 }),
          fc.double({ min: -1_000, max: 80_000, noNaN: true }),
          (start, length, current) => {
            const stated = { start: tickOf(start), end: tickOf(start + length) };
            const entry = loopEntry(stated, current);
            const landed = entry.kind === 'stay' ? current : entry.tick;
            expect(landed).toBeGreaterThanOrEqual(start);
            expect(landed).toBeLessThan(start + length);
            expect(entry.kind).toBe(
              current >= start && current < start + length ? 'stay' : 'seek-to-start',
            );
          },
        ),
        { seed: 20261220, numRuns: 300 },
      );
    },
    30_000,
  );
});
