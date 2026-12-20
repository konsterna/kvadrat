import { barTicks, beatTicks } from '@kvadrat/domain/music';
import * as fc from 'fast-check';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import { scaleAtZoomLevel } from '../src/arrange/geometry';
import type { NoteSnap } from '../src/piano-roll/geometry';
import {
  allNotesSelection,
  cellTickAtPixels,
  clipGridLines,
  clipTickCellStart,
  clipTickToPixels,
  clipWidthPixels,
  DEFAULT_NOTE_SNAP,
  DEFAULT_PIANO_ROLL_ZOOM,
  DEFAULT_ROW_HEIGHT_PIXELS,
  emptySelection,
  nearestPitchAtPixels,
  NOTE_SNAPS,
  noteAtPixels,
  noteDurationForDrag,
  noteRects,
  notesInMarquee,
  noteSnapStepTicks,
  parseNoteIndex,
  PIANO_ROLL_HIGHEST_PITCH,
  PIANO_ROLL_LOWEST_PITCH,
  PIANO_ROLL_ZOOM_LEVELS,
  pianoRollHeightPixels,
  pianoRollLayout,
  pianoRollLayoutAtZoom,
  pianoRollZoomIn,
  pianoRollZoomOut,
  PITCH_ROW_COUNT,
  pitchAtPixels,
  pitchDeltaForDrag,
  pitchKeyKind,
  pitchLabel,
  pitchRows,
  pitchScrollTopPixels,
  pitchTopPixels,
  pixelsToClipTicks,
  selectionInClip,
  selectionIncludes,
  selectionOf,
  singleNoteSelection,
  snapClipTick,
  snappedDragDeltaTicks,
  snappedTickAtPixels,
  toggleNoteSelection,
  unionSelections,
  velocityAtPixels,
  velocityStemAtPixels,
  velocityStems,
  velocityTopPixels,
} from '../src/piano-roll/geometry';
import { ALL_METERS, FOUR_FOUR, meterOf, tickOf } from './arrange-fixtures';
import {
  noteClipOf,
  noteIndexOf,
  noteOf,
  pitchOf,
  selectionOfNumbers,
  velocityOf,
} from './piano-roll-fixtures';

/** Any legal meter, sampled from the enumeration rather than re-stated. */
const anyMeter = fc.constantFrom(...ALL_METERS);

/** Any snap the piano roll offers. */
const anySnap: fc.Arbitrary<NoteSnap> = fc.constantFrom(...NOTE_SNAPS);

/** The default layout: 96 pixels a quarter, 14-pixel rows. */
const layout = pianoRollLayoutAtZoom(DEFAULT_PIANO_ROLL_ZOOM, DEFAULT_ROW_HEIGHT_PIXELS);

describe('note identity and selection', () => {
  it('parses a note index as a non-negative whole number, or refuses it by name', () => {
    expect(parseNoteIndex(0)).toEqual(E.right(0));
    expect(parseNoteIndex(41)).toEqual(E.right(41));
    expect(parseNoteIndex(-1)).toEqual(E.left({ kind: 'invalid-note-index', value: -1 }));
    expect(parseNoteIndex(1.5)).toEqual(E.left({ kind: 'invalid-note-index', value: 1.5 }));
  });

  it('normalizes a selection to sorted unique indexes, whatever order stated it', () => {
    expect(selectionOf([noteIndexOf(3), noteIndexOf(1), noteIndexOf(3), noteIndexOf(0)])).toEqual({
      indices: [0, 1, 3],
    });
    expect(emptySelection()).toEqual({ indices: [] });
    expect(singleNoteSelection(noteIndexOf(2))).toEqual({ indices: [2] });
    expect(selectionIncludes(selectionOfNumbers([1, 3]), noteIndexOf(3))).toBe(true);
    expect(selectionIncludes(selectionOfNumbers([1, 3]), noteIndexOf(2))).toBe(false);
  });

  it('toggles, unions, selects all, and prunes a selection to the clip it meets', () => {
    const clip = noteClipOf([noteOf({ start: 0 }), noteOf({ start: 120 }), noteOf({ start: 240 })]);
    expect(toggleNoteSelection(selectionOfNumbers([1]), noteIndexOf(2))).toEqual({
      indices: [1, 2],
    });
    expect(toggleNoteSelection(selectionOfNumbers([1, 2]), noteIndexOf(1))).toEqual({
      indices: [2],
    });
    expect(unionSelections(selectionOfNumbers([2]), selectionOfNumbers([0, 2]))).toEqual({
      indices: [0, 2],
    });
    expect(allNotesSelection(clip)).toEqual({ indices: [0, 1, 2] });
    // After an undo the clip may hold fewer notes; pruning is the screen's
    // stated repair, where an edit refuses a stale selection instead.
    expect(selectionInClip(clip, selectionOfNumbers([1, 5, 9]))).toEqual({ indices: [1] });
  });
});

describe('piano roll layout and pitch rows', () => {
  it('offers finer zooms than the arrangement and stands still at both ends', () => {
    expect(PIANO_ROLL_ZOOM_LEVELS).toEqual([24, 48, 96, 192, 384]);
    expect(DEFAULT_PIANO_ROLL_ZOOM).toBe(96);
    expect(pianoRollZoomIn(96)).toBe(192);
    expect(pianoRollZoomOut(96)).toBe(48);
    expect(pianoRollZoomIn(384)).toBe(384);
    expect(pianoRollZoomOut(24)).toBe(24);
    expect(layout.scale.pixelsPerQuarter).toBe(96);
    // A free arrange scale is the same scale type; row height is held usable.
    expect(pianoRollLayout(scaleAtZoomLevel(48), 2).rowHeightPixels).toBe(6);
    expect(pianoRollLayout(scaleAtZoomLevel(48), 100).rowHeightPixels).toBe(32);
    expect(pianoRollLayout(scaleAtZoomLevel(48), Number.NaN).rowHeightPixels).toBe(
      DEFAULT_ROW_HEIGHT_PIXELS,
    );
  });

  it('draws the whole domain pitch range, highest at the top', () => {
    expect(PIANO_ROLL_LOWEST_PITCH).toBe(12);
    expect(PIANO_ROLL_HIGHEST_PITCH).toBe(119);
    expect(PITCH_ROW_COUNT).toBe(108);
    expect(pianoRollHeightPixels(layout)).toBe(108 * 14);
    expect(pitchTopPixels(layout, pitchOf(119))).toBe(0);
    expect(pitchTopPixels(layout, pitchOf(12))).toBe(107 * 14);
    expect(pitchAtPixels(layout, 0)).toEqual(O.some(119));
    expect(pitchAtPixels(layout, 107 * 14 + 13.9)).toEqual(O.some(12));
    expect(pitchAtPixels(layout, -1)).toEqual(O.none);
    expect(pitchAtPixels(layout, 108 * 14)).toEqual(O.none);
    // A captured drag leaving the roll stands on the nearest row.
    expect(nearestPitchAtPixels(layout, -500)).toBe(119);
    expect(nearestPitchAtPixels(layout, 99_999)).toBe(12);
  });

  it('labels pitches with sharps and states which keys are black', () => {
    expect(pitchLabel(pitchOf(12))).toBe('C0');
    expect(pitchLabel(pitchOf(60))).toBe('C4');
    expect(pitchLabel(pitchOf(61))).toBe('C#4');
    expect(pitchLabel(pitchOf(69))).toBe('A4');
    expect(pitchLabel(pitchOf(119))).toBe('B8');
    expect(pitchKeyKind(pitchOf(60))).toBe('white');
    expect(pitchKeyKind(pitchOf(61))).toBe('black');
    expect(pitchKeyKind(pitchOf(66))).toBe('black');
    const rows = pitchRows(layout);
    expect(rows).toHaveLength(108);
    expect(rows[0]).toEqual({
      pitch: 119,
      topPixels: 0,
      heightPixels: 14,
      key: 'white',
      label: 'B8',
    });
    expect(rows[107]?.pitch).toBe(12);
  });

  it(
    'round-trips every pitch through its row and ticks through pixels',
    async () => {
      await fc.assert(
        fc.property(
          fc.integer({ min: 12, max: 119 }),
          fc.integer({ min: 6, max: 32 }),
          fc.constantFrom(...PIANO_ROLL_ZOOM_LEVELS),
          fc.double({ min: -20_000, max: 20_000, noNaN: true }),
          (pitch, rowHeight, zoom, pixels) => {
            const stated = pianoRollLayoutAtZoom(zoom, rowHeight);
            const top = pitchTopPixels(stated, pitchOf(pitch));
            expect(pitchAtPixels(stated, top + rowHeight / 2)).toEqual(O.some(pitch));
            expect(pitchAtPixels(stated, top)).toEqual(O.some(pitch));
            expect(clipTickToPixels(stated, pixelsToClipTicks(stated, pixels))).toBeCloseTo(
              pixels,
              6,
            );
          },
        ),
        { seed: 20261225, numRuns: 300 },
      );
    },
    30_000,
  );

  it('centers a pitch in a viewport, held to the roll', () => {
    const middle = pitchTopPixels(layout, pitchOf(60));
    expect(pitchScrollTopPixels(layout, pitchOf(60), 280)).toBe(middle + 7 - 140);
    expect(pitchScrollTopPixels(layout, pitchOf(119), 280)).toBe(0);
    expect(pitchScrollTopPixels(layout, pitchOf(12), 280)).toBe(108 * 14 - 280);
    // A viewport taller than the roll scrolls nowhere.
    expect(pitchScrollTopPixels(layout, pitchOf(60), 99_999)).toBe(0);
  });

  it('measures a clip in its meter, not in 4/4 by habit', () => {
    // 96 pixels a quarter: a 4/4 bar is 384, a 13/8 bar 624, a 3/2 bar 576.
    expect(clipWidthPixels(layout, FOUR_FOUR, 2)).toBe(768);
    expect(clipWidthPixels(layout, meterOf(13, 8), 1)).toBe(624);
    expect(clipWidthPixels(layout, meterOf(3, 2), 1)).toBe(576);
    expect(clipWidthPixels(layout, FOUR_FOUR, -2)).toBe(0);
  });
});

describe('note snapping', () => {
  it('derives every step from PPQ and the meter, eighths included', () => {
    expect(NOTE_SNAPS).toEqual([
      'off',
      'bar',
      'beat',
      'eighth',
      'sixteenth',
      'thirty-second',
    ]);
    expect(DEFAULT_NOTE_SNAP).toBe('sixteenth');
    expect(noteSnapStepTicks('off', FOUR_FOUR)).toBe(1);
    expect(noteSnapStepTicks('bar', FOUR_FOUR)).toBe(1920);
    expect(noteSnapStepTicks('beat', FOUR_FOUR)).toBe(480);
    expect(noteSnapStepTicks('eighth', FOUR_FOUR)).toBe(240);
    expect(noteSnapStepTicks('sixteenth', FOUR_FOUR)).toBe(120);
    expect(noteSnapStepTicks('thirty-second', FOUR_FOUR)).toBe(60);
    // The beat is the denominator unit; an eighth is an eighth in any meter,
    // so in 13/8 the two modes agree and in 3/2 they do not.
    expect(noteSnapStepTicks('beat', meterOf(13, 8))).toBe(240);
    expect(noteSnapStepTicks('eighth', meterOf(13, 8))).toBe(240);
    expect(noteSnapStepTicks('beat', meterOf(3, 2))).toBe(960);
    expect(noteSnapStepTicks('eighth', meterOf(3, 2))).toBe(240);
    expect(noteSnapStepTicks('bar', meterOf(13, 8))).toBe(3120);
  });

  it('snaps to the nearest line, a half step later, and floors to the cell stated', () => {
    expect(snapClipTick('sixteenth', FOUR_FOUR, 179)).toBe(120);
    expect(snapClipTick('sixteenth', FOUR_FOUR, 180)).toBe(240);
    expect(snapClipTick('sixteenth', FOUR_FOUR, -400)).toBe(0);
    expect(snapClipTick('off', FOUR_FOUR, 123.6)).toBe(124);
    // A click adding a note means the cell under the pointer, not the
    // nearest line: 239 is still the sixteenth that starts at 120.
    expect(clipTickCellStart('sixteenth', FOUR_FOUR, 239)).toBe(120);
    expect(clipTickCellStart('sixteenth', FOUR_FOUR, 240)).toBe(240);
    expect(clipTickCellStart('off', FOUR_FOUR, 123.9)).toBe(123);
    expect(clipTickCellStart('beat', FOUR_FOUR, -10)).toBe(0);
    // 96 pixels a quarter: one sixteenth is 24 pixels.
    expect(cellTickAtPixels(layout, 'sixteenth', FOUR_FOUR, 47)).toBe(120);
    expect(snappedTickAtPixels(layout, 'sixteenth', FOUR_FOUR, 36)).toBe(240);
  });

  it(
    'keeps snapping idempotent, on its grid, and within half a step in any meter',
    async () => {
      await fc.assert(
        fc.property(
          anyMeter,
          anySnap,
          fc.double({ min: 0, max: 100_000, noNaN: true }),
          (signature, snap, ticks) => {
            const step = noteSnapStepTicks(snap, signature);
            const snapped = snapClipTick(snap, signature, ticks);
            expect(snapped % step).toBe(0);
            expect(snapClipTick(snap, signature, snapped)).toBe(snapped);
            expect(Math.abs(snapped - ticks)).toBeLessThanOrEqual(step / 2 + 1e-6);
            const cell = clipTickCellStart(snap, signature, ticks);
            expect(cell % step).toBe(0);
            // Within the stated tick epsilon: a pointer a billionth of a
            // tick under a line, through a pixel conversion, is on it.
            expect(cell).toBeLessThanOrEqual(ticks + 1e-6);
            expect(ticks - cell).toBeLessThan(step);
            // Every stated division divides every legal bar, so the grid
            // never drifts across a bar line.
            expect(barTicks(signature) % step).toBe(0);
          },
        ),
        { seed: 20261226, numRuns: 500 },
      );
    },
    30_000,
  );
});

describe('clip grid lines', () => {
  it('states bars, beats, subdivisions, and the clip end, each tick once', () => {
    const lines = clipGridLines(layout, FOUR_FOUR, 1, 'sixteenth');
    expect(lines[0]).toEqual({ kind: 'bar', tick: 0, pixels: 0, bar: 1 });
    expect(lines.filter((line) => line.kind === 'beat').map((line) => line.tick)).toEqual([
      480, 960, 1440,
    ]);
    expect(lines.filter((line) => line.kind === 'subdivision')).toHaveLength(12);
    expect(lines[lines.length - 1]).toEqual({ kind: 'clip-end', tick: 1920, pixels: 384 });
    // Off and bar snapping draw no subdivision; beats still stand.
    expect(
      clipGridLines(layout, FOUR_FOUR, 2, 'off').filter((line) => line.kind === 'subdivision'),
    ).toEqual([]);
    expect(
      clipGridLines(layout, FOUR_FOUR, 2, 'bar').filter((line) => line.kind === 'bar'),
    ).toHaveLength(2);
    // In 13/8 an eighth is the beat, so eighth snapping adds nothing.
    expect(
      clipGridLines(layout, meterOf(13, 8), 1, 'eighth').filter(
        (line) => line.kind === 'subdivision',
      ),
    ).toEqual([]);
    expect(clipGridLines(layout, FOUR_FOUR, 0, 'sixteenth')).toEqual([
      { kind: 'clip-end', tick: 0, pixels: 0 },
    ]);
  });

  it(
    'keeps grid lines sorted and unique in any meter, bars and beats exact',
    async () => {
      await fc.assert(
        fc.property(
          anyMeter,
          anySnap,
          fc.integer({ min: 1, max: 4 }),
          (signature, snap, bars) => {
            const lines = clipGridLines(layout, signature, bars, snap);
            const ticks = lines.map((line) => line.tick);
            expect(ticks).toEqual(ticks.toSorted((a, b) => a - b));
            expect(new Set(ticks).size).toBe(ticks.length);
            expect(lines.filter((line) => line.kind === 'bar')).toHaveLength(bars);
            expect(lines.filter((line) => line.kind === 'beat')).toHaveLength(
              bars * (signature.numerator - 1),
            );
            expect(lines[lines.length - 1]).toEqual({
              kind: 'clip-end',
              tick: bars * barTicks(signature),
              pixels: clipWidthPixels(layout, signature, bars),
            });
            lines
              .filter((line) => line.kind === 'beat')
              .forEach((line) => {
                expect(line.tick % beatTicks(signature)).toBe(0);
                expect(line.tick % barTicks(signature)).not.toBe(0);
              });
          },
        ),
        { seed: 20261227, numRuns: 300 },
      );
    },
    30_000,
  );
});

describe('note rectangles, hit testing, and marquee', () => {
  /** Two notes, the second drawn over part of the first at the same pitch. */
  const overlapping = noteClipOf([
    noteOf({ start: 0, duration: 480 }),
    noteOf({ start: 240, duration: 480 }),
    noteOf({ pitch: 72, start: 960, duration: 120 }),
  ]);

  it('draws true spans in clip order, index beside each rectangle', () => {
    const rects = noteRects(layout, overlapping);
    expect(rects[0]).toEqual({
      index: 0,
      leftPixels: 0,
      widthPixels: 96,
      topPixels: pitchTopPixels(layout, pitchOf(60)),
      heightPixels: 14,
    });
    expect(rects.map((rect) => rect.index)).toEqual([0, 1, 2]);
  });

  it('hits body and both resize edges, the later note on top', () => {
    const y = pitchTopPixels(layout, pitchOf(60)) + 7;
    // Note 0 spans 0..96 pixels, note 1 spans 48..144; overlap is note 1.
    expect(noteAtPixels(layout, overlapping, { xPixels: 20, yPixels: y })).toMatchObject({
      _tag: 'Some',
      value: { index: 0, zone: 'body' },
    });
    expect(noteAtPixels(layout, overlapping, { xPixels: 60, yPixels: y })).toMatchObject({
      _tag: 'Some',
      value: { index: 1, zone: 'body' },
    });
    expect(noteAtPixels(layout, overlapping, { xPixels: 2, yPixels: y })).toMatchObject({
      _tag: 'Some',
      value: { index: 0, zone: 'resize-start' },
    });
    expect(noteAtPixels(layout, overlapping, { xPixels: 140, yPixels: y })).toMatchObject({
      _tag: 'Some',
      value: { index: 1, zone: 'resize-end' },
    });
    expect(noteAtPixels(layout, overlapping, { xPixels: 300, yPixels: y })).toEqual(O.none);
    expect(noteAtPixels(layout, overlapping, { xPixels: 20, yPixels: y + 14 })).toEqual(O.none);
  });

  it('gives a note narrower than a pointer a minimum hit width, body included', () => {
    const tiny = pianoRollLayoutAtZoom(24, 14);
    const clip = noteClipOf([noteOf({ start: 0, duration: 60 })]);
    const y = pitchTopPixels(tiny, pitchOf(60)) + 7;
    // The true span is 3 pixels; the hit span is 8, split so a body stands.
    expect(noteAtPixels(tiny, clip, { xPixels: 4, yPixels: y })).toMatchObject({
      _tag: 'Some',
      value: { index: 0, zone: 'body' },
    });
    expect(noteAtPixels(tiny, clip, { xPixels: 7.5, yPixels: y })).toMatchObject({
      _tag: 'Some',
      value: { index: 0, zone: 'resize-end' },
    });
    expect(noteAtPixels(tiny, clip, { xPixels: 9, yPixels: y })).toEqual(O.none);
  });

  it('selects what a marquee truly crosses, either way round, never a bare touch', () => {
    const top60 = pitchTopPixels(layout, pitchOf(60));
    const top72 = pitchTopPixels(layout, pitchOf(72));
    expect(
      notesInMarquee(
        layout,
        overlapping,
        { xPixels: 10, yPixels: top60 + 2 },
        { xPixels: 60, yPixels: top60 + 12 },
      ),
    ).toEqual({ indices: [0, 1] });
    // Dragged backwards and upwards, the same rectangle.
    expect(
      notesInMarquee(
        layout,
        overlapping,
        { xPixels: 60, yPixels: top60 + 12 },
        { xPixels: 10, yPixels: top60 + 2 },
      ),
    ).toEqual({ indices: [0, 1] });
    expect(
      notesInMarquee(
        layout,
        overlapping,
        { xPixels: 0, yPixels: top72 },
        { xPixels: 400, yPixels: top60 + 14 },
      ),
    ).toEqual({ indices: [0, 1, 2] });
    // Ending exactly on a note edge, and a marquee of no area, select nothing.
    expect(
      notesInMarquee(
        layout,
        overlapping,
        { xPixels: 144, yPixels: top60 },
        { xPixels: 200, yPixels: top60 + 14 },
      ),
    ).toEqual({ indices: [] });
    expect(
      notesInMarquee(
        layout,
        overlapping,
        { xPixels: 20, yPixels: top60 + 7 },
        { xPixels: 20, yPixels: top60 + 7 },
      ),
    ).toEqual({ indices: [] });
  });
});

describe('drag interpretation', () => {
  it('snaps the grabbed tick absolutely, so an off-grid note lands on the grid', () => {
    // The anchor stands at 130; dragging one sixteenth of pixels (24)
    // states 250, which snaps to 240 - a delta of 110, not 120.
    expect(snappedDragDeltaTicks(layout, 'sixteenth', FOUR_FOUR, tickOf(130), 24)).toBe(110);
    expect(snappedDragDeltaTicks(layout, 'sixteenth', FOUR_FOUR, tickOf(120), 0)).toBe(0);
    expect(snappedDragDeltaTicks(layout, 'off', FOUR_FOUR, tickOf(120), 48)).toBe(240);
    // The same musical drag at another zoom states the same delta.
    const wide = pianoRollLayoutAtZoom(384, 14);
    expect(snappedDragDeltaTicks(wide, 'sixteenth', FOUR_FOUR, tickOf(130), 96)).toBe(110);
  });

  it('reads vertical drags in whole semitones, up as higher', () => {
    expect(pitchDeltaForDrag(layout, -14)).toBe(1);
    expect(pitchDeltaForDrag(layout, 28)).toBe(-2);
    expect(pitchDeltaForDrag(layout, 6)).toBe(0);
    expect(pitchDeltaForDrag(layout, Number.NaN)).toBe(0);
  });

  it('draws a note through the cell under the pointer, one step at the least', () => {
    // Start at 120 (24 pixels); the pointer in the next cell ends at 360.
    expect(noteDurationForDrag(layout, 'sixteenth', FOUR_FOUR, tickOf(120), 60)).toBe(240);
    expect(noteDurationForDrag(layout, 'sixteenth', FOUR_FOUR, tickOf(120), 25)).toBe(120);
    // Dragging back past the start never states less than one step.
    expect(noteDurationForDrag(layout, 'sixteenth', FOUR_FOUR, tickOf(120), -100)).toBe(120);
    expect(noteDurationForDrag(layout, 'off', FOUR_FOUR, tickOf(120), 48)).toBe(120);
    expect(noteDurationForDrag(layout, 'beat', FOUR_FOUR, tickOf(0), 10)).toBe(480);
  });
});

describe('velocity lane', () => {
  it('round-trips every velocity through the lane and clamps outside it', () => {
    Array.from({ length: 127 }, (_, index) => index + 1).forEach((velocity) => {
      expect(velocityAtPixels(80, velocityTopPixels(80, velocityOf(velocity)))).toBe(velocity);
    });
    expect(velocityTopPixels(80, velocityOf(127))).toBe(0);
    expect(velocityAtPixels(80, -20)).toBe(127);
    expect(velocityAtPixels(80, 200)).toBe(1);
    expect(velocityAtPixels(0, 10)).toBe(1);
  });

  it('stands a stem at each note start and hits the nearest within reach', () => {
    const clip = noteClipOf([
      noteOf({ start: 0, velocity: 127 }),
      noteOf({ start: 480, velocity: 64 }),
      noteOf({ pitch: 64, start: 480, velocity: 90 }),
    ]);
    const stems = velocityStems(layout, clip, 80);
    expect(stems[0]).toEqual({ index: 0, xPixels: 0, topPixels: 0, heightPixels: 80 });
    expect(stems[1]?.xPixels).toBe(96);
    expect(velocityStemAtPixels(layout, clip, 3)).toEqual(O.some(0));
    // Two stems share tick 480; the later drawn answers, stated plainly.
    expect(velocityStemAtPixels(layout, clip, 98)).toEqual(O.some(2));
    expect(velocityStemAtPixels(layout, clip, 50)).toEqual(O.none);
  });
});
