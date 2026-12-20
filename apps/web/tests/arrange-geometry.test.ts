import { barTicks, beatTicks } from '@kvadrat/domain/music';
import { parseBarCount } from '@kvadrat/domain/primitives';
import * as fc from 'fast-check';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import type { ArrangeZoomLevel, SnapMode } from '../src/arrange/geometry';
import {
  ARRANGE_ZOOM_LEVELS,
  chordLaneSlots,
  chordSymbolLabel,
  clipLengthTicks,
  DEFAULT_ARRANGE_ZOOM,
  gridLines,
  nearestTrackAtPixels,
  pixelsPerBar,
  pixelsPerBeat,
  pixelsPerTick,
  pixelsToTicks,
  placementEndTick,
  placementRect,
  playheadPixels,
  scaleAtZoomLevel,
  scaleForPixelsPerQuarter,
  sectionSpans,
  snapStepTicks,
  snapTick,
  tickAtPixels,
  tickToPixels,
  timelineWidthPixels,
  trackAtPixels,
  trackRows,
  trackRowTopPixels,
  tracksHeightPixels,
  zoomLevelIn,
  zoomLevelOut,
} from '../src/arrange/geometry';
import {
  ALL_METERS,
  FOUR_FOUR,
  durationOf,
  idOf,
  laneProject,
  meterOf,
  pitchClassOf,
  placementOf,
  tickOf,
  trackOf,
  unwrap,
} from './arrange-fixtures';

/** Any legal meter, sampled from the enumeration rather than re-stated. */
const anyMeter = fc.constantFrom(...ALL_METERS);

/** Any zoom level the screen offers. */
const anyZoom = fc.constantFrom(...ARRANGE_ZOOM_LEVELS);

/** Any snap mode. */
const anySnap: fc.Arbitrary<SnapMode> = fc.constantFrom('off', 'beat', 'bar');

describe('arrange scale and zoom', () => {
  it('states pixels per tick, beat, and bar from pixels per quarter', () => {
    const scale = scaleAtZoomLevel(DEFAULT_ARRANGE_ZOOM);
    expect(DEFAULT_ARRANGE_ZOOM).toBe(24);
    expect(pixelsPerTick(scale)).toBe(24 / 480);
    expect(pixelsPerBeat(scale, FOUR_FOUR)).toBe(24);
    expect(pixelsPerBar(scale, FOUR_FOUR)).toBe(96);
    // A beat is the denominator unit: an eighth in 13/8, a half in 3/2.
    expect(pixelsPerBeat(scale, meterOf(13, 8))).toBe(12);
    expect(pixelsPerBar(scale, meterOf(13, 8))).toBe(156);
    expect(pixelsPerBeat(scale, meterOf(3, 2))).toBe(48);
    expect(tickToPixels(scale, 1920)).toBe(96);
    expect(pixelsToTicks(scale, 96)).toBe(1920);
    expect(timelineWidthPixels(scale, FOUR_FOUR, 6)).toBe(576);
  });

  it('steps zoom levels and stands still at both ends', () => {
    expect(ARRANGE_ZOOM_LEVELS).toEqual([6, 12, 24, 48, 96, 192]);
    expect(zoomLevelIn(24)).toBe(48);
    expect(zoomLevelOut(24)).toBe(12);
    expect(zoomLevelIn(192)).toBe(192);
    expect(zoomLevelOut(6)).toBe(6);
  });

  it('clamps a free scale to a usable range and reads nonsense as the default', () => {
    expect(scaleForPixelsPerQuarter(30).pixelsPerQuarter).toBe(30);
    expect(scaleForPixelsPerQuarter(0).pixelsPerQuarter).toBe(3);
    expect(scaleForPixelsPerQuarter(10_000).pixelsPerQuarter).toBe(384);
    expect(scaleForPixelsPerQuarter(Number.NaN).pixelsPerQuarter).toBe(DEFAULT_ARRANGE_ZOOM);
  });

  it(
    'round-trips pixels to ticks to pixels at every zoom',
    async () => {
      await fc.assert(
        fc.property(
          anyZoom,
          fc.double({ min: -20_000, max: 20_000, noNaN: true }),
          (zoom: ArrangeZoomLevel, pixels) => {
            const scale = scaleAtZoomLevel(zoom);
            expect(tickToPixels(scale, pixelsToTicks(scale, pixels))).toBeCloseTo(pixels, 6);
            expect(pixelsToTicks(scale, tickToPixels(scale, pixels))).toBeCloseTo(pixels, 6);
          },
        ),
        { seed: 20261220, numRuns: 300 },
      );
    },
    30_000,
  );

  it('reads a pixel as the nearest whole tick, never before the song', () => {
    const scale = scaleAtZoomLevel(24);
    expect(tickAtPixels(scale, 96)).toBe(1920);
    expect(tickAtPixels(scale, -50)).toBe(0);
    expect(tickAtPixels(scale, 0.1)).toBe(2);
  });

  it('stands the playhead inside the song, fractional tick and all', () => {
    const scale = scaleAtZoomLevel(24);
    expect(playheadPixels(scale, 960.5, tickOf(11520))).toBeCloseTo(48.025, 9);
    expect(playheadPixels(scale, -10, tickOf(11520))).toBe(0);
    // The effect tail past the end stands at the end, not past the timeline.
    expect(playheadPixels(scale, 99_999, tickOf(11520))).toBe(576);
  });
});

describe('snapping', () => {
  it('snaps to the nearest bar or beat, a half step to the later line', () => {
    expect(snapStepTicks('off', FOUR_FOUR)).toBe(1);
    expect(snapStepTicks('beat', FOUR_FOUR)).toBe(480);
    expect(snapStepTicks('bar', meterOf(13, 8))).toBe(3120);
    expect(snapTick('bar', FOUR_FOUR, 959)).toBe(0);
    expect(snapTick('bar', FOUR_FOUR, 960)).toBe(1920);
    expect(snapTick('beat', FOUR_FOUR, 2000)).toBe(1920);
    expect(snapTick('off', FOUR_FOUR, 1234.6)).toBe(1235);
    expect(snapTick('bar', FOUR_FOUR, -5000)).toBe(0);
  });

  it(
    'is idempotent, on its grid, and within a half step, in every meter shape',
    async () => {
      await fc.assert(
        fc.property(
          anyMeter,
          anySnap,
          fc.integer({ min: 0, max: 2_000_000 }),
          (signature, mode, ticks) => {
            const snapped = snapTick(mode, signature, ticks);
            const step = snapStepTicks(mode, signature);
            expect(snapTick(mode, signature, snapped)).toBe(snapped);
            expect(snapped % step).toBe(0);
            expect(Math.abs(snapped - ticks)).toBeLessThanOrEqual(step / 2);
          },
        ),
        { seed: 20261221, numRuns: 500 },
      );
    },
    30_000,
  );
});

describe('grid lines', () => {
  it('draws bars, the beats inside them, and one song end', () => {
    const lines = gridLines(scaleAtZoomLevel(24), FOUR_FOUR, 2);
    expect(lines.map((line) => line.kind)).toEqual([
      'bar', 'beat', 'beat', 'beat', 'bar', 'beat', 'beat', 'beat', 'song-end',
    ]);
    expect(lines[0]).toEqual({ kind: 'bar', tick: 0, pixels: 0, bar: 1 });
    expect(lines[1]).toEqual({ kind: 'beat', tick: 480, pixels: 24, bar: 1, beat: 2 });
    expect(lines[4]).toEqual({ kind: 'bar', tick: 1920, pixels: 96, bar: 2 });
    expect(lines[8]).toEqual({ kind: 'song-end', tick: 3840, pixels: 192 });
    // One beat a bar has no beat lines to draw inside it.
    expect(gridLines(scaleAtZoomLevel(24), meterOf(1, 8), 3).map((line) => line.kind)).toEqual([
      'bar', 'bar', 'bar', 'song-end',
    ]);
    expect(gridLines(scaleAtZoomLevel(24), FOUR_FOUR, 0)).toEqual([
      { kind: 'song-end', tick: 0, pixels: 0 },
    ]);
  });

  it('counts and places the grid exactly in all 96 legal meters', () => {
    const violations = ALL_METERS.flatMap((signature) => {
      const bars = 3;
      const lines = gridLines(scaleAtZoomLevel(12), signature, bars);
      const bar = barTicks(signature);
      const beat = beatTicks(signature);
      const expectedTicks = [
        ...Array.from({ length: bars }, (_, barIndex) => barIndex).flatMap((barIndex) =>
          Array.from(
            { length: signature.numerator },
            (_, beatIndex) => barIndex * bar + beatIndex * beat,
          ),
        ),
        bars * bar,
      ];
      const name = `${String(signature.numerator)}/${String(signature.denominator)}`;
      return [
        ...(lines.length === bars * signature.numerator + 1 ? [] : [`${name}: count`]),
        ...(lines.map((line) => line.tick).join() === expectedTicks.join()
          ? []
          : [`${name}: ticks`]),
        ...(lines.filter((line) => line.kind === 'bar').length === bars
          ? []
          : [`${name}: bars`]),
        ...(lines.every(
          (line, index) => index === 0 || (lines[index - 1]?.tick ?? -1) < line.tick,
        )
          ? []
          : [`${name}: order`]),
      ];
    });
    expect(violations).toEqual([]);
  });
});

describe('track rows', () => {
  it('stacks eight rows of the stated height and reads a pixel back', () => {
    expect(trackRows(56)).toHaveLength(8);
    expect(trackRows(56)[3]).toEqual({ track: 3, topPixels: 168, heightPixels: 56 });
    expect(trackRowTopPixels(56, trackOf(7))).toBe(392);
    expect(tracksHeightPixels(56)).toBe(448);
    expect(trackAtPixels(56, 0)).toEqual(O.some(trackOf(0)));
    expect(trackAtPixels(56, 167.9)).toEqual(O.some(trackOf(2)));
    expect(trackAtPixels(56, 168)).toEqual(O.some(trackOf(3)));
    expect(trackAtPixels(56, 448)).toEqual(O.none);
    expect(trackAtPixels(56, -1)).toEqual(O.none);
    expect(trackAtPixels(0, 10)).toEqual(O.none);
  });

  it('clamps a captured drag to the nearest row instead of losing it', () => {
    expect(nearestTrackAtPixels(56, -500)).toBe(0);
    expect(nearestTrackAtPixels(56, 200)).toBe(3);
    expect(nearestTrackAtPixels(56, 99_999)).toBe(7);
  });
});

describe('section and chord lanes', () => {
  it('spans each section marker over the bars it tiles', () => {
    expect(sectionSpans(laneProject(), scaleAtZoomLevel(24))).toEqual([
      {
        index: 0, name: 'Intro', startTick: 0, endTick: 7680, startBar: 1, bars: 4,
        leftPixels: 0, widthPixels: 384,
      },
      {
        index: 1, name: 'Outro', startTick: 7680, endTick: 11520, startBar: 5, bars: 2,
        leftPixels: 384, widthPixels: 192,
      },
    ]);
  });

  it('labels a chord where it starts, continues it silently, and leaves unstated unstated', () => {
    const slots = chordLaneSlots(laneProject(), scaleAtZoomLevel(24));
    expect(slots).toHaveLength(24);
    expect(slots[0]).toEqual({
      startTick: 0, endTick: 480, bar: 1, beat: 1, leftPixels: 0, widthPixels: 24,
      state: { kind: 'chord', chord: { root: 0, quality: 'major', bass: O.none } },
      presentation: { kind: 'labeled', label: 'C' },
    });
    // A minor seven enters on beat three of bar two, the seventh beat.
    expect(slots[6]?.presentation).toEqual({ kind: 'labeled', label: 'Am7' });
    expect(slots[6]?.bar).toBe(2);
    expect(slots[6]?.beat).toBe(3);
    expect(slots[7]?.presentation).toEqual({ kind: 'continued' });
    expect(slots[11]?.presentation).toEqual({ kind: 'continued' });
    expect(slots[12]?.presentation).toEqual({ kind: 'labeled', label: 'N.C.' });
    expect(slots[13]?.presentation).toEqual({ kind: 'continued' });
    expect(slots[16]?.presentation).toEqual({ kind: 'unstated' });
    expect(slots[16]?.state).toEqual({ kind: 'unstated' });
    expect(slots[23]?.endTick).toBe(11520);
  });

  it('spells chord labels with sharps, the plain triad bare, a slash bass stated', () => {
    expect(chordSymbolLabel({ root: pitchClassOf(6), quality: 'major', bass: O.none })).toBe('F#');
    expect(chordSymbolLabel({ root: pitchClassOf(10), quality: 'm7b5', bass: O.none })).toBe(
      'A#m7b5',
    );
    expect(
      chordSymbolLabel({ root: pitchClassOf(0), quality: 'maj7', bass: O.some(pitchClassOf(4)) }),
    ).toBe('Cmaj7/E');
  });
});

describe('placement rectangles', () => {
  it('places a block at its tick and row, and knows its end and clip length', () => {
    const placement = placementOf({ start: 1920, offset: 480, length: 2880, track: 2 });
    expect(placementEndTick(placement)).toBe(4800);
    expect(placementRect(scaleAtZoomLevel(24), 56, placement)).toEqual({
      leftPixels: 96, widthPixels: 144, topPixels: 112, heightPixels: 56,
    });
    expect(
      clipLengthTicks(meterOf(13, 8), {
        kind: 'note', id: idOf('riff'), bars: unwrap(parseBarCount(2)), notes: [],
      }),
    ).toBe(durationOf(6240));
  });
});
