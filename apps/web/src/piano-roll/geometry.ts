import type { TimeSignature } from '@kvadrat/domain/music';
import { barTicks, beatTicks } from '@kvadrat/domain/music';
import type { DurationTicks, Pitch, Tick, Velocity } from '@kvadrat/domain/primitives';
import { isPitch, isVelocity, PPQ } from '@kvadrat/domain/primitives';
import type { Clip, Note } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { ArrangeScale } from '../arrange/geometry';
import {
  durationOfProven,
  pixelsToTicks,
  scaleForPixelsPerQuarter,
  tickOfProven,
  tickToPixels,
} from '../arrange/geometry';
import { placementZoneAtOffset } from '../arrange/gestures';

/**
 * The pure geometry of the piano roll: zoom and row height, clip ticks
 * and pitches to pixels and back, note snapping, the clip grid, note
 * rectangles, hit testing, marquee selection, drag interpretation, and
 * the velocity lane. No Canvas, no DOM, no React: a component states a
 * clip, a meter, and a layout, and gets back the numbers it draws with
 * and the musical facts a pointer states, so every sentence here is
 * tested without a browser.
 *
 * Coordinates are CSS pixels from the roll's own origin - clip tick
 * zero at pixel zero, the highest pitch at the top - before scroll,
 * keyboard gutter, headers, or device pixel ratio, which are the
 * drawing shell's to add. Pixels are fractional on purpose, as in the
 * arrangement geometry this module builds on: rounding to whole pixels
 * is a drawing choice, and rounding here would make a gesture mean
 * different ticks at different zooms. Time is clip-relative ticks at
 * PPQ 480 throughout; where a clip stands in the song is a placement's
 * fact, never this module's.
 *
 * Note identity is the design to read first. Domain notes carry no
 * identifier, a clip's notes stand in no promised order, and two notes
 * may be identical in every field - the domain allows overlapping and
 * duplicate notes and states no polyphony limit. The only honest name
 * a note has is therefore its {@link NoteIndex} in one revision of one
 * clip. Nothing here or in the editing module sorts a clip: edits
 * transform notes in place, append new ones, and hand back the
 * selection that survives them, so an index keeps meaning the note the
 * user grabbed. A selection carried across an undo, a load, or another
 * screen's edit is stale until pruned through {@link selectionInClip},
 * and an edit asked to act on a stale selection refuses it by name
 * rather than guessing.
 *
 * Snapping is this layer's behavior over a domain that allows any tick
 * (ADR 0011). The stated divisions all divide every legal bar, so the
 * grid anchored at clip tick zero never drifts across a bar line;
 * triplets are deliberately absent for now, because an eighth triplet
 * does not divide a 13/8 bar and whether its grid anchors at the clip
 * or at each bar is a decision to take with the screen, not under it.
 */

/** A clip of pitched notes, the only kind the piano roll edits. */
export type NoteClip = Extract<Clip, { readonly kind: 'note' }>;

declare const noteIndexBrand: unique symbol;

/**
 * A note's position in one revision of one clip, a non-negative safe
 * integer. Not a durable identity: see the module note on why an index
 * is the only name a domain note has, and when it goes stale.
 */
export type NoteIndex = number & { readonly [noteIndexBrand]: 'NoteIndex' };

/** Why a number is not a note index, carrying the number as written. */
export type NoteIndexError = { readonly kind: 'invalid-note-index'; readonly value: number };

/** Type predicate carrying the {@link NoteIndex} brand without an assertion. */
const isNoteIndex = (value: number): value is NoteIndex =>
  Number.isSafeInteger(value) && value >= 0;

/**
 * Parses untrusted input into a {@link NoteIndex}. A fractional index
 * is refused, never rounded into a note nobody named.
 */
export const parseNoteIndex = (value: number): Either<NoteIndexError, NoteIndex> =>
  isNoteIndex(value) ? E.right(value) : E.left({ kind: 'invalid-note-index', value });

/**
 * Brands an index a list position has already proven - a position in
 * a clip's notes, or the end of them where a note is about to stand.
 * Reaching the throw is a programmer bug, not bad input.
 */
export const noteIndexOfProven = (value: number): NoteIndex => {
  if (!isNoteIndex(value)) {
    throw new Error(`Proven note index was not an index: ${String(value)}`);
  }
  return value;
};

/**
 * The notes a screen has selected in one clip revision: indexes sorted
 * and unique, which every constructor here states and no caller should
 * state by hand. Empty is a selection like any other, not an absence.
 */
export type NoteSelection = { readonly indices: readonly NoteIndex[] };

/** A selection from indexes in any order, sorted with repeats dropped. */
export const selectionOf = (indices: readonly NoteIndex[]): NoteSelection => ({
  indices: [...new Set(indices)].toSorted((a, b) => a - b),
});

/** The selection of nothing. */
export const emptySelection = (): NoteSelection => ({ indices: [] });

/** The selection of one note, what a plain click states. */
export const singleNoteSelection = (index: NoteIndex): NoteSelection => ({ indices: [index] });

/** Whether a selection holds a note. */
export const selectionIncludes = (selection: NoteSelection, index: NoteIndex): boolean =>
  selection.indices.includes(index);

/** A selection with one note added, or removed where it already stood. */
export const toggleNoteSelection = (
  selection: NoteSelection,
  index: NoteIndex,
): NoteSelection =>
  selectionIncludes(selection, index)
    ? { indices: selection.indices.filter((held) => held !== index) }
    : selectionOf([...selection.indices, index]);

/** Two selections as one, what a shift-marquee states. */
export const unionSelections = (first: NoteSelection, second: NoteSelection): NoteSelection =>
  selectionOf([...first.indices, ...second.indices]);

/** Every note of a clip, in clip order. */
export const allNotesSelection = (clip: NoteClip): NoteSelection => ({
  indices: clip.notes.map((_, index) => noteIndexOfProven(index)),
});

/**
 * A selection pruned to the notes a clip still holds. The screen's
 * stated repair after an undo, a load, or an edit it did not make;
 * an edit itself refuses a stale selection instead of pruning quietly.
 */
export const selectionInClip = (clip: NoteClip, selection: NoteSelection): NoteSelection => ({
  indices: selection.indices.filter((index) => index < clip.notes.length),
});

/**
 * The zoom levels the piano roll offers, in pixels per quarter note
 * (480 ticks), each twice the last. Finer at the top than the
 * arrangement, because a thirty-second is the material here: 24 reads
 * a whole clip, 384 gives a thirty-second 48 pixels. Pixels per
 * quarter, not per bar, so a meter changes how wide a bar is rather
 * than re-zooming the clip under the user.
 */
export const PIANO_ROLL_ZOOM_LEVELS = [24, 48, 96, 192, 384] as const;

/** One of the stated piano roll zoom levels, in pixels per quarter note. */
export type PianoRollZoomLevel = (typeof PIANO_ROLL_ZOOM_LEVELS)[number];

/** The zoom a clip opens at: 96 pixels a quarter, 24 a sixteenth. */
export const DEFAULT_PIANO_ROLL_ZOOM: PianoRollZoomLevel = 96;

/** The row height a clip opens at, in pixels a semitone. */
export const DEFAULT_ROW_HEIGHT_PIXELS = 14;

/** The shortest usable row, in pixels a semitone. */
const MIN_ROW_HEIGHT_PIXELS = 6;

/** The tallest usable row, in pixels a semitone. */
const MAX_ROW_HEIGHT_PIXELS = 32;

/**
 * How the roll is drawn: the arrangement's time scale, so a tick means
 * the same pixels wherever it is converted, and a row height in pixels
 * a semitone. State it through {@link pianoRollLayout} or
 * {@link pianoRollLayoutAtZoom}, which keep the row height usable.
 */
export type PianoRollLayout = {
  readonly scale: ArrangeScale;
  readonly rowHeightPixels: number;
};

/** A pointer or layout number, read as zero when it is not finite. */
const finiteOrZero = (value: number): number => (Number.isFinite(value) ? value : 0);

/** A number held between two bounds, the bounds themselves included. */
const clamped = (value: number, low: number, high: number): number =>
  Math.min(Math.max(value, low), high);

/**
 * A layout from a time scale and a row height, the height clamped to a
 * usable range and a non-finite request read as the default rather
 * than a roll of no height.
 */
export const pianoRollLayout = (
  scale: ArrangeScale,
  rowHeightPixels: number,
): PianoRollLayout => ({
  scale,
  rowHeightPixels: Number.isFinite(rowHeightPixels)
    ? clamped(rowHeightPixels, MIN_ROW_HEIGHT_PIXELS, MAX_ROW_HEIGHT_PIXELS)
    : DEFAULT_ROW_HEIGHT_PIXELS,
});

/** A layout at one stated zoom level and row height. */
export const pianoRollLayoutAtZoom = (
  level: PianoRollZoomLevel,
  rowHeightPixels: number,
): PianoRollLayout => pianoRollLayout(scaleForPixelsPerQuarter(level), rowHeightPixels);

/** The level a stated number of steps from another, standing still at the ends. */
const zoomLevelStepped = (level: PianoRollZoomLevel, steps: number): PianoRollZoomLevel =>
  PIANO_ROLL_ZOOM_LEVELS[
    clamped(PIANO_ROLL_ZOOM_LEVELS.indexOf(level) + steps, 0, PIANO_ROLL_ZOOM_LEVELS.length - 1)
  ] ?? DEFAULT_PIANO_ROLL_ZOOM;

/** One zoom level wider, or the widest level itself. */
export const pianoRollZoomIn = (level: PianoRollZoomLevel): PianoRollZoomLevel =>
  zoomLevelStepped(level, 1);

/** One zoom level narrower, or the narrowest level itself. */
export const pianoRollZoomOut = (level: PianoRollZoomLevel): PianoRollZoomLevel =>
  zoomLevelStepped(level, -1);

/**
 * Brands a pitch a formula here has already proven inside the domain
 * range. Reaching the throw is a programmer bug.
 */
const pitchOfProven = (value: number): Pitch => {
  if (!isPitch(value)) {
    throw new Error(`Proven pitch was not a pitch: ${String(value)}`);
  }
  return value;
};

/** The lowest pitch the domain states, C0, the roll's bottom row. */
export const PIANO_ROLL_LOWEST_PITCH: Pitch = pitchOfProven(12);

/** The highest pitch the domain states, B8, the roll's top row. */
export const PIANO_ROLL_HIGHEST_PITCH: Pitch = pitchOfProven(119);

/** The semitone rows the whole domain pitch range draws. */
export const PITCH_ROW_COUNT = PIANO_ROLL_HIGHEST_PITCH - PIANO_ROLL_LOWEST_PITCH + 1;

/**
 * The pixel a clip tick count stands at. Fractional and signed ticks
 * are real here - a playhead between ticks, a drag delta backwards.
 */
export const clipTickToPixels = (layout: PianoRollLayout, ticks: number): number =>
  tickToPixels(layout.scale, ticks);

/** The clip tick count a pixel stands at, fractional and signed. */
export const pixelsToClipTicks = (layout: PianoRollLayout, pixels: number): number =>
  pixelsToTicks(layout.scale, pixels);

/** A bar count as drawn: whole bars, none of them negative. */
const wholeBars = (bars: number): number => Math.max(0, Math.trunc(finiteOrZero(bars)));

/** The pixels a clip of the stated bars is drawn wide, in the stated meter. */
export const clipWidthPixels = (
  layout: PianoRollLayout,
  signature: TimeSignature,
  bars: number,
): number => clipTickToPixels(layout, wholeBars(bars) * barTicks(signature));

/** The pixels every pitch row stands tall together. */
export const pianoRollHeightPixels = (layout: PianoRollLayout): number =>
  PITCH_ROW_COUNT * layout.rowHeightPixels;

/** The pixel a pitch's row starts at, the highest pitch at zero. */
export const pitchTopPixels = (layout: PianoRollLayout, pitch: Pitch): number =>
  (PIANO_ROLL_HIGHEST_PITCH - pitch) * layout.rowHeightPixels;

/**
 * The pitch whose row a pixel from the top stands in, absent above the
 * highest row or below the lowest. Half-open rows: a row's bottom edge
 * is the next row's top, so a click on a line states the lower pitch.
 */
export const pitchAtPixels = (layout: PianoRollLayout, pixels: number): Option<Pitch> => {
  const row = Math.floor(finiteOrZero(pixels) / layout.rowHeightPixels);
  return row >= 0 && row < PITCH_ROW_COUNT
    ? O.some(pitchOfProven(PIANO_ROLL_HIGHEST_PITCH - row))
    : O.none;
};

/**
 * The nearest pitch to a pixel, clamped to the domain range. A drag
 * with a captured pointer leaves the roll all the time, and the note
 * should stand on the nearest row rather than vanish; a click that
 * must land on a row reads {@link pitchAtPixels} instead.
 */
export const nearestPitchAtPixels = (layout: PianoRollLayout, pixels: number): Pitch =>
  pitchOfProven(
    PIANO_ROLL_HIGHEST_PITCH -
      clamped(Math.floor(finiteOrZero(pixels) / layout.rowHeightPixels), 0, PITCH_ROW_COUNT - 1),
  );

/**
 * The scroll top that centers a pitch's row in a viewport of the stated
 * height, held to the roll: how a clip opens on middle C, or on its own
 * notes, without the component restating the clamp. A viewport taller
 * than the roll scrolls nowhere.
 */
export const pitchScrollTopPixels = (
  layout: PianoRollLayout,
  pitch: Pitch,
  viewportHeightPixels: number,
): number => {
  const viewport = Math.max(0, finiteOrZero(viewportHeightPixels));
  return clamped(
    pitchTopPixels(layout, pitch) + layout.rowHeightPixels / 2 - viewport / 2,
    0,
    Math.max(0, pianoRollHeightPixels(layout) - viewport),
  );
};

/** Pitch class names with sharps, C first, for screen labels. */
const SHARP_NAMES: readonly string[] = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
];

/**
 * One pitch as a screen label: sharps always, middle C as C4, so the
 * domain range reads C0 to B8. Display spelling only, as in the
 * arrangement's chord labels; the sounding pitch is the domain value.
 */
export const pitchLabel = (pitch: Pitch): string =>
  `${SHARP_NAMES[pitch % 12] ?? 'C'}${String(Math.floor(pitch / 12) - 1)}`;

/** Which key of a keyboard a pitch stands on. */
export type PitchKeyKind = 'white' | 'black';

/** Whether a pitch class is one of the five black keys. */
export const pitchKeyKind = (pitch: Pitch): PitchKeyKind =>
  [1, 3, 6, 8, 10].includes(pitch % 12) ? 'black' : 'white';

/**
 * One semitone row as drawn: its pitch, pixels, key, and label, so the
 * gutter keyboard and the row shading read one list rather than two
 * copies of the same arithmetic.
 */
export type PitchRow = {
  readonly pitch: Pitch;
  readonly topPixels: number;
  readonly heightPixels: number;
  readonly key: PitchKeyKind;
  readonly label: string;
};

/** Every pitch row, highest first, as the roll draws them. */
export const pitchRows = (layout: PianoRollLayout): readonly PitchRow[] =>
  Array.from({ length: PITCH_ROW_COUNT }, (_, row) => {
    const pitch = pitchOfProven(PIANO_ROLL_HIGHEST_PITCH - row);
    return {
      pitch,
      topPixels: pitchTopPixels(layout, pitch),
      heightPixels: layout.rowHeightPixels,
      key: pitchKeyKind(pitch),
      label: pitchLabel(pitch),
    };
  });

/**
 * What a note gesture's ticks are held to: nothing, the bar, the beat,
 * or a fixed division of the quarter note. A screen behavior over a
 * domain that allows any tick, so turning it off is a mode like the
 * others, not an absence. The beat is the meter's denominator unit
 * while an eighth is an eighth in any meter, so the two agree in 13/8
 * and differ in 3/2, exactly as the music does.
 */
export type NoteSnap = 'off' | 'bar' | 'beat' | 'eighth' | 'sixteenth' | 'thirty-second';

/** Every snap as a menu states them: off first, then coarse to fine. */
export const NOTE_SNAPS: readonly NoteSnap[] = [
  'off',
  'bar',
  'beat',
  'eighth',
  'sixteenth',
  'thirty-second',
];

/** The snap a clip opens with: sixteenths, chiptune's working grid. */
export const DEFAULT_NOTE_SNAP: NoteSnap = 'sixteenth';

/**
 * The ticks one snap step holds: one tick off, a bar or a beat in the
 * stated meter, or a division of the 480-tick quarter - 240, 120, and
 * 60, whole at PPQ 480 with no rounding anywhere. Every step divides
 * every legal bar, which the property tests state over all meters.
 */
export const noteSnapStepTicks = (snap: NoteSnap, signature: TimeSignature): DurationTicks => {
  switch (snap) {
    case 'off':
      return durationOfProven(1);
    case 'bar':
      return barTicks(signature);
    case 'beat':
      return beatTicks(signature);
    case 'eighth':
      return durationOfProven(PPQ / 2);
    case 'sixteenth':
      return durationOfProven(PPQ / 4);
    case 'thirty-second':
      return durationOfProven(PPQ / 8);
  }
};

/**
 * A hair over the floating point error a tick count can carry through a
 * pixel conversion, in ticks, as in the arrangement geometry: a drag
 * stating exactly a half step at one zoom cannot arrive a billionth of
 * a tick under it at another and snap the other way.
 */
const TICK_EPSILON = 1e-6;

/**
 * A tick count snapped to the nearest line of the stated grid, a half
 * step to the later line, never before the clip. Idempotent, and off
 * still states a whole tick. The clip end is deliberately not a bound
 * here: holding a gesture inside the clip is the editing module's
 * group clamp, stated where the notes are known.
 */
export const snapClipTick = (snap: NoteSnap, signature: TimeSignature, ticks: number): Tick => {
  const step = noteSnapStepTicks(snap, signature);
  return tickOfProven(Math.round((finiteOrZero(ticks) + TICK_EPSILON) / step) * step);
};

/**
 * The start of the grid cell a tick count stands in, never before the
 * clip. What a click adding a note means: the cell under the pointer,
 * where {@link snapClipTick} would state the next cell for a click in
 * this cell's second half. Off floors to the whole tick stated.
 */
export const clipTickCellStart = (
  snap: NoteSnap,
  signature: TimeSignature,
  ticks: number,
): Tick => {
  const step = noteSnapStepTicks(snap, signature);
  return tickOfProven(Math.floor((finiteOrZero(ticks) + TICK_EPSILON) / step) * step);
};

/** The snapped tick a pixel states, nearest line. */
export const snappedTickAtPixels = (
  layout: PianoRollLayout,
  snap: NoteSnap,
  signature: TimeSignature,
  pixels: number,
): Tick => snapClipTick(snap, signature, pixelsToClipTicks(layout, pixels));

/** The grid cell start a pixel stands in, what a click adding a note states. */
export const cellTickAtPixels = (
  layout: PianoRollLayout,
  snap: NoteSnap,
  signature: TimeSignature,
  pixels: number,
): Tick => clipTickCellStart(snap, signature, pixelsToClipTicks(layout, pixels));

/**
 * One line of the clip grid. A bar line carries the 1-based bar it
 * opens, a beat line the bar and 1-based beat inside it - never beat
 * one, which is the bar line itself - a subdivision is a snap line
 * that is neither, and the clip end is its own case, so no screen
 * labels a bar the clip does not contain.
 */
export type ClipGridLine =
  | { readonly kind: 'bar'; readonly tick: Tick; readonly pixels: number; readonly bar: number }
  | {
      readonly kind: 'beat';
      readonly tick: Tick;
      readonly pixels: number;
      readonly bar: number;
      readonly beat: number;
    }
  | { readonly kind: 'subdivision'; readonly tick: Tick; readonly pixels: number }
  | { readonly kind: 'clip-end'; readonly tick: Tick; readonly pixels: number };

/**
 * Every grid line of a clip of the stated bars, in tick order, each
 * tick once with the strongest line winning: bars, beats, the snap
 * lines between them, and the clip end. Off draws bars and beats only,
 * and a snap no finer than the beat - eighths in 13/8, say - adds
 * nothing, because its lines already stand. Whether subdivisions are
 * worth drawing at a zoom is the drawing shell's reading; the geometry
 * states them all rather than deciding what is readable.
 */
export const clipGridLines = (
  layout: PianoRollLayout,
  signature: TimeSignature,
  bars: number,
  snap: NoteSnap,
): readonly ClipGridLine[] => {
  const count = wholeBars(bars);
  const bar = barTicks(signature);
  const beat = beatTicks(signature);
  const total = count * bar;
  /** One line at a proven tick, with its pixel beside it. */
  const at = (tick: number): { readonly tick: Tick; readonly pixels: number } => ({
    tick: tickOfProven(tick),
    pixels: clipTickToPixels(layout, tick),
  });
  const structural: readonly ClipGridLine[] = Array.from(
    { length: count },
    (_, barIndex) => barIndex,
  ).flatMap((barIndex): readonly ClipGridLine[] => [
    { kind: 'bar', ...at(barIndex * bar), bar: barIndex + 1 },
    ...Array.from({ length: signature.numerator - 1 }, (_, index) => index + 1).map(
      (beatIndex): ClipGridLine => ({
        kind: 'beat',
        ...at(barIndex * bar + beatIndex * beat),
        bar: barIndex + 1,
        beat: beatIndex + 1,
      }),
    ),
  ]);
  const step = noteSnapStepTicks(snap, signature);
  const subdivisions: readonly ClipGridLine[] =
    snap === 'off'
      ? []
      : Array.from({ length: Math.max(0, total / step - 1) }, (_, index) => (index + 1) * step)
          .filter((tick) => tick % beat !== 0)
          .map((tick): ClipGridLine => ({ kind: 'subdivision', ...at(tick) }));
  return [...structural, ...subdivisions, { kind: 'clip-end' as const, ...at(total) }].toSorted(
    (a, b) => a.tick - b.tick,
  );
};

/** One point in roll pixels, from the roll's own origin. */
export type PixelPoint = { readonly xPixels: number; readonly yPixels: number };

/**
 * One note as drawn: which note, and its true span in pixels. Inset,
 * border, and corner room are the component's; this is the span a trim
 * edge stands on, however narrow the note is drawn.
 */
export type NoteRect = {
  readonly index: NoteIndex;
  readonly leftPixels: number;
  readonly widthPixels: number;
  readonly topPixels: number;
  readonly heightPixels: number;
};

/** The rectangle one note stands in, at a layout. */
export const noteRect = (layout: PianoRollLayout, index: NoteIndex, note: Note): NoteRect => ({
  index,
  leftPixels: clipTickToPixels(layout, note.start),
  widthPixels: clipTickToPixels(layout, note.duration),
  topPixels: pitchTopPixels(layout, note.pitch),
  heightPixels: layout.rowHeightPixels,
});

/**
 * Every note rectangle of a clip, in clip order. Drawing in this order
 * is what makes hit testing honest: the later note is on top in both.
 */
export const noteRects = (layout: PianoRollLayout, clip: NoteClip): readonly NoteRect[] =>
  clip.notes.map((note, index) => noteRect(layout, noteIndexOfProven(index), note));

/** What a pointer on a note grabs: either resize edge, or the body that moves it. */
export type NoteZone = 'resize-start' | 'body' | 'resize-end';

/** The pixels a resize edge reaches into a note, before narrow notes share. */
export const DEFAULT_NOTE_EDGE_PIXELS = 6;

/**
 * The narrowest span a note can be grabbed by, in pixels. A
 * thirty-second at the widest zoom-out is 3 pixels of music; the hit
 * span grows to this from the note's start so the note stays movable
 * and resizable, at the stated price that a click just past a tiny
 * note may grab it - the later drawn note still wins where spans meet.
 */
export const MIN_NOTE_HIT_WIDTH_PIXELS = 8;

/** One note a pointer stands on: which note, the note whole, and the zone grabbed. */
export type NoteHit = {
  readonly index: NoteIndex;
  readonly note: Note;
  readonly zone: NoteZone;
};

/**
 * The note a point stands on, absent over empty roll. Rows are exact -
 * a note is its semitone - while the horizontal span is the true span
 * widened to {@link MIN_NOTE_HIT_WIDTH_PIXELS}, split into edges and
 * body by the arrangement's own zone rule, so a narrow note keeps all
 * three zones. Where notes overlap, the later in clip order answers,
 * because that is the one drawn on top.
 */
export const noteAtPixels = (
  layout: PianoRollLayout,
  clip: NoteClip,
  point: PixelPoint,
): Option<NoteHit> => {
  const hits = clip.notes.flatMap((note, position): readonly NoteHit[] => {
    const index = noteIndexOfProven(position);
    const rect = noteRect(layout, index, note);
    const inRow =
      finiteOrZero(point.yPixels) >= rect.topPixels &&
      finiteOrZero(point.yPixels) < rect.topPixels + rect.heightPixels;
    const zone = placementZoneAtOffset(
      Math.max(rect.widthPixels, MIN_NOTE_HIT_WIDTH_PIXELS),
      finiteOrZero(point.xPixels) - rect.leftPixels,
      DEFAULT_NOTE_EDGE_PIXELS,
    );
    return inRow && O.isSome(zone)
      ? [
          {
            index,
            note,
            zone:
              zone.value === 'trim-start'
                ? 'resize-start'
                : zone.value === 'trim-end'
                  ? 'resize-end'
                  : 'body',
          },
        ]
      : [];
  });
  return O.fromNullable(hits[hits.length - 1]);
};

/**
 * The notes a marquee crosses: true spans, not hit spans, so what is
 * selected is what the rectangle visibly touches - and a bare touch on
 * an edge, or a marquee of no area, selects nothing. Either way round:
 * a drag backwards or upwards states the same rectangle.
 */
export const notesInMarquee = (
  layout: PianoRollLayout,
  clip: NoteClip,
  anchor: PixelPoint,
  current: PixelPoint,
): NoteSelection => {
  const left = Math.min(finiteOrZero(anchor.xPixels), finiteOrZero(current.xPixels));
  const right = Math.max(finiteOrZero(anchor.xPixels), finiteOrZero(current.xPixels));
  const top = Math.min(finiteOrZero(anchor.yPixels), finiteOrZero(current.yPixels));
  const bottom = Math.max(finiteOrZero(anchor.yPixels), finiteOrZero(current.yPixels));
  return right <= left || bottom <= top
    ? emptySelection()
    : selectionOf(
        noteRects(layout, clip)
          .filter(
            (rect) =>
              rect.leftPixels < right &&
              rect.leftPixels + rect.widthPixels > left &&
              rect.topPixels < bottom &&
              rect.topPixels + rect.heightPixels > top,
          )
          .map((rect) => rect.index),
      );
};

/**
 * The tick delta a horizontal drag states, snapped absolutely on the
 * grabbed tick: the anchor - a moved note's start, a resized edge -
 * lands on the grid, so a note that stood off the grid lands on it when
 * dragged with snapping on, and every other selected note keeps its
 * distance from the anchor. Deltas are read through the scale in one
 * step from the gesture's start, never accumulated event by event, so
 * the same musical drag states the same delta at any zoom. Signed and
 * whole; holding the result inside the clip is the editing module's
 * group clamp.
 */
export const snappedDragDeltaTicks = (
  layout: PianoRollLayout,
  snap: NoteSnap,
  signature: TimeSignature,
  anchorTick: Tick,
  deltaXPixels: number,
): number =>
  snapClipTick(snap, signature, anchorTick + pixelsToClipTicks(layout, deltaXPixels)) -
  anchorTick;

/**
 * The semitones a vertical drag states: whole rows from the gesture's
 * start, up as higher, a half row to the row dragged toward.
 */
export const pitchDeltaForDrag = (layout: PianoRollLayout, deltaYPixels: number): number =>
  0 - Math.round(finiteOrZero(deltaYPixels) / layout.rowHeightPixels);

/**
 * The duration drawing a note states: from its start through the grid
 * cell under the pointer, so a press with no drag is one step and
 * dragging right grows cell by cell. Never less than one step, however
 * far back the pointer goes; off reads the pointer's whole tick, one
 * tick at the least. The clip end is not a bound here: adding the note
 * holds it inside the clip, where the clip is known.
 */
export const noteDurationForDrag = (
  layout: PianoRollLayout,
  snap: NoteSnap,
  signature: TimeSignature,
  start: Tick,
  currentXPixels: number,
): DurationTicks => {
  const step = noteSnapStepTicks(snap, signature);
  const ticks = pixelsToClipTicks(layout, currentXPixels);
  const end =
    snap === 'off'
      ? Math.round(finiteOrZero(ticks))
      : clipTickCellStart(snap, signature, ticks) + step;
  return durationOfProven(Math.max(step, end - start));
};

/** A velocity lane height as drawn: positive, or zero when none was stated. */
const laneHeightOf = (laneHeightPixels: number): number =>
  Number.isFinite(laneHeightPixels) && laneHeightPixels > 0 ? laneHeightPixels : 0;

/**
 * The pixel a velocity's stem reaches to, from the lane's top: 127 at
 * the top, and even velocity 1 a stem of some height, because zero is
 * a rest in the domain and never a note to draw.
 */
export const velocityTopPixels = (laneHeightPixels: number, velocity: Velocity): number =>
  (1 - velocity / 127) * laneHeightOf(laneHeightPixels);

/**
 * Brands a velocity a formula here has already proven inside 1 to 127.
 * Reaching the throw is a programmer bug.
 */
const velocityOfProven = (value: number): Velocity => {
  if (!isVelocity(value)) {
    throw new Error(`Proven velocity was not a velocity: ${String(value)}`);
  }
  return value;
};

/**
 * The velocity a pixel in the lane states, clamped to 1 to 127 so a
 * captured drag past either edge stands at the edge. The exact inverse
 * of {@link velocityTopPixels} for every velocity; a lane of no height
 * states the quietest note rather than dividing by nothing.
 */
export const velocityAtPixels = (laneHeightPixels: number, pixels: number): Velocity => {
  const height = laneHeightOf(laneHeightPixels);
  return velocityOfProven(
    height === 0 ? 1 : clamped(Math.round((1 - finiteOrZero(pixels) / height) * 127), 1, 127),
  );
};

/**
 * One note's stem in the velocity lane: which note, the pixel its start
 * stands at, and how far its velocity reaches. Stem width and head are
 * the component's; a stem is a position and a level, not a span.
 */
export type VelocityStem = {
  readonly index: NoteIndex;
  readonly xPixels: number;
  readonly topPixels: number;
  readonly heightPixels: number;
};

/** Every velocity stem of a clip, in clip order. */
export const velocityStems = (
  layout: PianoRollLayout,
  clip: NoteClip,
  laneHeightPixels: number,
): readonly VelocityStem[] =>
  clip.notes.map((note, index) => {
    const topPixels = velocityTopPixels(laneHeightPixels, note.velocity);
    return {
      index: noteIndexOfProven(index),
      xPixels: clipTickToPixels(layout, note.start),
      topPixels,
      heightPixels: laneHeightOf(laneHeightPixels) - topPixels,
    };
  });

/** The pixels a pointer may stand from a stem and still grab it. */
export const VELOCITY_HIT_TOLERANCE_PIXELS = 6;

/**
 * The note whose stem a pixel grabs: the nearest stem within
 * {@link VELOCITY_HIT_TOLERANCE_PIXELS}, the later drawn where stems
 * share a start - a chord's stems stand on one pixel, and the lane
 * alone cannot say which note of it was meant, so a screen that knows
 * the selection should prefer editing the selected notes' velocity and
 * read this only for a click on an unselected stem.
 */
export const velocityStemAtPixels = (
  layout: PianoRollLayout,
  clip: NoteClip,
  xPixels: number,
): Option<NoteIndex> => {
  const within = clip.notes
    .map((note, index) => ({
      index: noteIndexOfProven(index),
      distance: Math.abs(clipTickToPixels(layout, note.start) - finiteOrZero(xPixels)),
    }))
    .filter((stem) => stem.distance <= VELOCITY_HIT_TOLERANCE_PIXELS)
    .toSorted((a, b) => (a.distance !== b.distance ? a.distance - b.distance : b.index - a.index));
  return O.map((stem: { readonly index: NoteIndex }) => stem.index)(O.fromNullable(within[0]));
};
