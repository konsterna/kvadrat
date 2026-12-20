import type { ChordSymbol, TimeSignature } from '@kvadrat/domain/music';
import { barTicks, beatTicks } from '@kvadrat/domain/music';
import type { DurationTicks, Tick } from '@kvadrat/domain/primitives';
import { addDuration, isDurationTicks, isTick, PPQ } from '@kvadrat/domain/primitives';
import type { Clip, Placement, Project } from '@kvadrat/domain/project';
import type { ChordState } from '@kvadrat/domain/timeline';
import { resolveChords, sectionStartTicks } from '@kvadrat/domain/timeline';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import { parseTrackIndex, TRACK_COUNT } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

/**
 * The pure geometry of the arrangement timeline: zoom and scale, ticks
 * to pixels and back, snapping, the bar and beat grid, track rows, the
 * section and chord lanes, and placement rectangles. No DOM, no React,
 * no clock: a component states a project, a scale, and a row height,
 * and gets back the numbers it draws with, so every sentence here is
 * tested without a browser.
 *
 * Coordinates are CSS pixels from the timeline's own origin - tick zero
 * at pixel zero, track zero at the top - before scroll, headers, or
 * device pixel ratio, which are the drawing shell's to add. Pixels are
 * fractional on purpose: rounding to whole pixels is a drawing choice,
 * and rounding here would make a gesture mean different ticks at
 * different zooms. Ticks in are plain numbers where a fractional or
 * signed value is real (a playhead between ticks, a drag delta), and
 * the branded domain {@link Tick} where a position is stated.
 *
 * Nothing here judges music. Snapping is this layer's behavior over a
 * domain that allows any tick (ADR 0011), sections and chords are read
 * from the domain's own resolution, and whether a placement may stand
 * where a gesture puts it is the domain's refusal to make, never a
 * second copy of its rules in screen code.
 */

/**
 * The zoom levels the arrangement offers, in pixels per quarter note
 * (480 ticks), each twice the last: six pixels a quarter reads a whole
 * song, 192 edits a beat. Pixels per quarter, not per bar, so changing
 * the meter changes how wide a bar is rather than silently re-zooming
 * the song under the user.
 */
export const ARRANGE_ZOOM_LEVELS = [6, 12, 24, 48, 96, 192] as const;

/** One of the stated zoom levels, in pixels per quarter note. */
export type ArrangeZoomLevel = (typeof ARRANGE_ZOOM_LEVELS)[number];

/** The zoom a song opens at: 24 pixels a quarter, 96 a 4/4 bar. */
export const DEFAULT_ARRANGE_ZOOM: ArrangeZoomLevel = 24;

/**
 * How wide time is drawn, in pixels per quarter note. A record rather
 * than a bare number, so a row height can never be passed where a scale
 * belongs, and free of the zoom levels, so a fit-to-window scale is the
 * same type a level is. State it through {@link scaleAtZoomLevel} or
 * {@link scaleForPixelsPerQuarter}, which keep it positive and finite.
 */
export type ArrangeScale = { readonly pixelsPerQuarter: number };

/** The narrowest free scale, in pixels per quarter note. */
const MIN_PIXELS_PER_QUARTER = 3;

/** The widest free scale, in pixels per quarter note. */
const MAX_PIXELS_PER_QUARTER = 384;

/**
 * A hair over the floating point error a tick count can carry through a
 * pixel conversion, in ticks. Added before rounding to a grid, so a
 * drag that states exactly a half step at one zoom cannot arrive a
 * billionth of a tick under it at another and snap the other way. A
 * millionth of a tick is invisible at every zoom; a pointer cannot
 * state it on purpose.
 */
const TICK_EPSILON = 1e-6;

/** A pointer or layout number, read as zero when it is not finite. */
const finiteOrZero = (value: number): number => (Number.isFinite(value) ? value : 0);

/** A number held between two bounds, the bounds themselves included. */
const clamped = (value: number, low: number, high: number): number =>
  Math.min(Math.max(value, low), high);

/**
 * Brands a tick a formula here has already proven, clamped to the safe
 * integers a tick can be. Reaching the throw is a programmer bug.
 */
export const tickOfProven = (value: number): Tick => {
  const tick = clamped(Math.round(finiteOrZero(value)), 0, Number.MAX_SAFE_INTEGER);
  if (!isTick(tick)) {
    throw new Error(`Proven tick was not a tick: ${String(value)}`);
  }
  return tick;
};

/**
 * Brands a duration a formula here has already proven positive.
 * Reaching the throw is a programmer bug, not bad input.
 */
export const durationOfProven = (value: number): DurationTicks => {
  if (!isDurationTicks(value)) {
    throw new Error(`Proven duration was not a duration: ${String(value)}`);
  }
  return value;
};

/** The scale one zoom level states. */
export const scaleAtZoomLevel = (level: ArrangeZoomLevel): ArrangeScale => ({
  pixelsPerQuarter: level,
});

/**
 * A free scale from pixels per quarter note - a fit-to-window width,
 * say - clamped to a usable range, with a non-finite request read as
 * the default zoom rather than a timeline of no width.
 */
export const scaleForPixelsPerQuarter = (pixelsPerQuarter: number): ArrangeScale => ({
  pixelsPerQuarter: Number.isFinite(pixelsPerQuarter)
    ? clamped(pixelsPerQuarter, MIN_PIXELS_PER_QUARTER, MAX_PIXELS_PER_QUARTER)
    : DEFAULT_ARRANGE_ZOOM,
});

/** The level a stated number of steps from another, standing still at the ends. */
const zoomLevelStepped = (level: ArrangeZoomLevel, steps: number): ArrangeZoomLevel =>
  ARRANGE_ZOOM_LEVELS[
    clamped(ARRANGE_ZOOM_LEVELS.indexOf(level) + steps, 0, ARRANGE_ZOOM_LEVELS.length - 1)
  ] ?? DEFAULT_ARRANGE_ZOOM;

/** One zoom level wider, or the widest level itself. */
export const zoomLevelIn = (level: ArrangeZoomLevel): ArrangeZoomLevel =>
  zoomLevelStepped(level, 1);

/** One zoom level narrower, or the narrowest level itself. */
export const zoomLevelOut = (level: ArrangeZoomLevel): ArrangeZoomLevel =>
  zoomLevelStepped(level, -1);

/** Pixels one tick is drawn as. */
export const pixelsPerTick = (scale: ArrangeScale): number => scale.pixelsPerQuarter / PPQ;

/**
 * Pixels one beat is drawn as. A beat is the meter's denominator unit,
 * so an eighth in 13/8 and a half note in 3/2, exactly as the domain
 * counts them.
 */
export const pixelsPerBeat = (scale: ArrangeScale, signature: TimeSignature): number =>
  beatTicks(signature) * pixelsPerTick(scale);

/** Pixels one bar is drawn as, in the stated meter. */
export const pixelsPerBar = (scale: ArrangeScale, signature: TimeSignature): number =>
  barTicks(signature) * pixelsPerTick(scale);

/**
 * The pixel a tick count stands at. Fractional and signed ticks are
 * real here - a playhead between ticks, a drag delta backwards - and
 * the result is fractional pixels, unrounded.
 */
export const tickToPixels = (scale: ArrangeScale, ticks: number): number =>
  finiteOrZero(ticks) * pixelsPerTick(scale);

/**
 * The tick count a pixel stands at, fractional and signed, the exact
 * inverse of {@link tickToPixels}. Rounding to a whole tick or a grid
 * is {@link tickAtPixels} and {@link snapTick}, stated where a position
 * is meant rather than hidden in the conversion.
 */
export const pixelsToTicks = (scale: ArrangeScale, pixels: number): number =>
  finiteOrZero(pixels) / pixelsPerTick(scale);

/** The nearest whole tick a pixel states, never before the song. */
export const tickAtPixels = (scale: ArrangeScale, pixels: number): Tick =>
  tickOfProven(pixelsToTicks(scale, pixels) + TICK_EPSILON);

/**
 * The pixel the playhead is drawn at, from the fractional tick playback
 * states. Held inside the song: interpolation can state a frame before
 * the start, and the effect tail sounds past the end, but neither is a
 * place on the timeline to draw a line.
 */
export const playheadPixels = (
  scale: ArrangeScale,
  fractionalTick: number,
  songEnd: Tick,
): number => tickToPixels(scale, clamped(finiteOrZero(fractionalTick), 0, songEnd));

/**
 * What a gesture's ticks are held to: nothing, the beat, or the bar.
 * A screen behavior over a domain that allows any tick, so turning it
 * off is a mode like the others, not an absence.
 */
export type SnapMode = 'off' | 'beat' | 'bar';

/** The ticks one snap step holds: one tick off, a beat, or a bar. */
export const snapStepTicks = (mode: SnapMode, signature: TimeSignature): number => {
  switch (mode) {
    case 'off':
      return 1;
    case 'beat':
      return beatTicks(signature);
    case 'bar':
      return barTicks(signature);
  }
};

/**
 * A tick count snapped to the nearest line of the stated grid, a half
 * step to the later line, never before the song. Idempotent, and off
 * still states a whole tick, because a placement stands on ticks
 * whatever the screen held the drag to. The song end is deliberately
 * not a bound here: a block dragged past it is the domain's refusal to
 * make and the screen's to show.
 */
export const snapTick = (mode: SnapMode, signature: TimeSignature, ticks: number): Tick => {
  const step = snapStepTicks(mode, signature);
  return tickOfProven(Math.round((finiteOrZero(ticks) + TICK_EPSILON) / step) * step);
};

/** A bar count as drawn: whole bars, none of them negative. */
const wholeBars = (bars: number): number => Math.max(0, Math.trunc(finiteOrZero(bars)));

/**
 * One line of the timeline grid. A bar line carries the 1-based bar it
 * opens, a beat line the bar and 1-based beat inside it - never beat
 * one, which is the bar line itself - and the song end is its own case,
 * so no screen labels a bar the song does not contain.
 */
export type GridLine =
  | { readonly kind: 'bar'; readonly tick: Tick; readonly pixels: number; readonly bar: number }
  | {
      readonly kind: 'beat';
      readonly tick: Tick;
      readonly pixels: number;
      readonly bar: number;
      readonly beat: number;
    }
  | { readonly kind: 'song-end'; readonly tick: Tick; readonly pixels: number };

/**
 * Every grid line of a song of the stated bars, in tick order, in any
 * legal meter: a bar line a bar, a beat line for each beat after the
 * first, and the song end. Whether beat lines are worth drawing at a
 * zoom is the drawing shell's reading of {@link pixelsPerBeat}; the
 * geometry states them all rather than deciding what is readable.
 */
export const gridLines = (
  scale: ArrangeScale,
  signature: TimeSignature,
  bars: number,
): readonly GridLine[] => {
  const count = wholeBars(bars);
  const bar = barTicks(signature);
  const beat = beatTicks(signature);
  /** One line at a proven tick, with its pixel beside it. */
  const at = (tick: number): { readonly tick: Tick; readonly pixels: number } => ({
    tick: tickOfProven(tick),
    pixels: tickToPixels(scale, tick),
  });
  return [
    ...Array.from({ length: count }, (_, barIndex) => barIndex).flatMap(
      (barIndex): readonly GridLine[] => [
        { kind: 'bar', ...at(barIndex * bar), bar: barIndex + 1 },
        ...Array.from({ length: signature.numerator - 1 }, (_, index) => index + 1).map(
          (beatIndex): GridLine => ({
            kind: 'beat',
            ...at(barIndex * bar + beatIndex * beat),
            bar: barIndex + 1,
            beat: beatIndex + 1,
          }),
        ),
      ],
    ),
    { kind: 'song-end', ...at(count * bar) },
  ];
};

/** The pixels a song of the stated bars is drawn wide. */
export const timelineWidthPixels = (
  scale: ArrangeScale,
  signature: TimeSignature,
  bars: number,
): number => wholeBars(bars) * pixelsPerBar(scale, signature);

/**
 * One track's row: which track, where its top stands, and how tall it
 * is, in pixels from the top of the track area. The row height is the
 * screen's to state - a design token, not a geometry fact - so it is an
 * argument everywhere rows are read.
 */
export type TrackRow = {
  readonly track: TrackIndex;
  readonly topPixels: number;
  readonly heightPixels: number;
};

/** A row height as drawn: positive, or zero when the screen stated none. */
const rowHeightOf = (rowHeightPixels: number): number =>
  Number.isFinite(rowHeightPixels) && rowHeightPixels > 0 ? rowHeightPixels : 0;

/** The track index a row position states; reaching the throw is a programmer bug. */
const trackOfProven = (index: number): TrackIndex => {
  const parsed = parseTrackIndex(index);
  if (E.isLeft(parsed)) {
    throw new Error(`Proven track was not a track: ${String(index)}`);
  }
  return parsed.right;
};

/** The pixel a track's row starts at. */
export const trackRowTopPixels = (rowHeightPixels: number, track: TrackIndex): number =>
  track * rowHeightOf(rowHeightPixels);

/** All eight track rows, in track order. */
export const trackRows = (rowHeightPixels: number): readonly TrackRow[] =>
  Array.from({ length: TRACK_COUNT }, (_, index) => ({
    track: trackOfProven(index),
    topPixels: index * rowHeightOf(rowHeightPixels),
    heightPixels: rowHeightOf(rowHeightPixels),
  }));

/** The pixels all eight rows stand tall. */
export const tracksHeightPixels = (rowHeightPixels: number): number =>
  TRACK_COUNT * rowHeightOf(rowHeightPixels);

/**
 * The track whose row a pixel from the top of the track area stands in,
 * absent above the first row, below the last, or at no row height.
 * Half-open rows: a row's bottom edge is the next row's top.
 */
export const trackAtPixels = (rowHeightPixels: number, pixels: number): Option<TrackIndex> => {
  const height = rowHeightOf(rowHeightPixels);
  const index = height === 0 ? -1 : Math.floor(finiteOrZero(pixels) / height);
  return index >= 0 && index < TRACK_COUNT ? O.some(trackOfProven(index)) : O.none;
};

/**
 * The nearest track to a pixel, clamped to the eight rows. A drag with
 * a captured pointer leaves the track area all the time, and the block
 * should stand on the nearest row rather than vanish or freeze; a
 * click that must land on a row reads {@link trackAtPixels} instead.
 */
export const nearestTrackAtPixels = (rowHeightPixels: number, pixels: number): TrackIndex => {
  const height = rowHeightOf(rowHeightPixels);
  return trackOfProven(
    height === 0 ? 0 : clamped(Math.floor(finiteOrZero(pixels) / height), 0, TRACK_COUNT - 1),
  );
};

/**
 * One section marker as drawn: its position in song order, its name,
 * the half-open ticks it tiles, its 1-based first bar and bar count,
 * and its pixels. A marker over the music, never a container of it.
 */
export type SectionSpan = {
  readonly index: number;
  readonly name: string;
  readonly startTick: Tick;
  readonly endTick: Tick;
  readonly startBar: number;
  readonly bars: number;
  readonly leftPixels: number;
  readonly widthPixels: number;
};

/**
 * Every section span of a project, in song order, from the domain's own
 * section starts: sections tile the song, so each span ends where the
 * next begins and the last ends at the song end.
 */
export const sectionSpans = (project: Project, scale: ArrangeScale): readonly SectionSpan[] => {
  const starts = sectionStartTicks(project);
  const bar = barTicks(project.timeSignature);
  return project.sections.map((section, index) => {
    const startTick = starts[index] ?? tickOfProven(0);
    const endTick = tickOfProven(startTick + section.bars * bar);
    return {
      index,
      name: section.name,
      startTick,
      endTick,
      startBar: startTick / bar + 1,
      bars: section.bars,
      leftPixels: tickToPixels(scale, startTick),
      widthPixels: tickToPixels(scale, endTick - startTick),
    };
  });
};

/** Pitch class names with sharps, C first, for screen labels. */
const SHARP_NAMES: readonly string[] = [
  'C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B',
];

/**
 * One chord symbol as a screen label: sharps always, the plain triad
 * with no suffix, a slash bass stated. Display spelling only, and
 * deliberately not the JSON export's key-aware spelling, which is that
 * format's private rule: a lane label that changed when the stated key
 * changed would be a surprise, and the sounding chord is the domain
 * value beside the label either way. If the screen ever wants key-aware
 * names, the formatter moves out of the format package once, rather
 * than being copied here.
 */
export const chordSymbolLabel = (chord: ChordSymbol): string =>
  (SHARP_NAMES[chord.root] ?? 'C') +
  (chord.quality === 'major' ? '' : chord.quality) +
  (O.isSome(chord.bass) ? `/${SHARP_NAMES[chord.bass.value] ?? 'C'}` : '');

/**
 * How one chord lane slot is presented: labeled where its state starts,
 * continued where the state before it already said it, or unstated
 * where the section states no progression. No chord is a state like
 * any chord, labeled `N.C.` where it starts.
 */
export type ChordLanePresentation =
  | { readonly kind: 'labeled'; readonly label: string }
  | { readonly kind: 'continued' }
  | { readonly kind: 'unstated' };

/**
 * One beat of the chord lane: its half-open ticks, 1-based bar and
 * beat, pixels, the domain's resolved state, and how it is presented.
 * Continuation is already resolved by the domain; what is decided here
 * is only where a label is worth drawing.
 */
export type ChordLaneSlot = {
  readonly startTick: Tick;
  readonly endTick: Tick;
  readonly bar: number;
  readonly beat: number;
  readonly leftPixels: number;
  readonly widthPixels: number;
  readonly state: ChordState;
  readonly presentation: ChordLanePresentation;
};

/** Whether two resolved chord states are the same state, slash bass included. */
const sameChordState = (first: ChordState, second: ChordState): boolean =>
  first.kind === 'unstated' && second.kind === 'unstated'
    ? true
    : first.kind === 'no-chord' && second.kind === 'no-chord'
      ? true
      : first.kind === 'chord' &&
        second.kind === 'chord' &&
        first.chord.root === second.chord.root &&
        first.chord.quality === second.chord.quality &&
        O.isSome(first.chord.bass) === O.isSome(second.chord.bass) &&
        (!O.isSome(first.chord.bass) ||
          !O.isSome(second.chord.bass) ||
          first.chord.bass.value === second.chord.bass.value);

/** How a slot is presented, given the state of the beat before it. */
const chordPresentation = (
  state: ChordState,
  before: Option<ChordState>,
): ChordLanePresentation => {
  switch (state.kind) {
    case 'unstated':
      return { kind: 'unstated' };
    case 'chord':
    case 'no-chord':
      return O.isSome(before) && sameChordState(before.value, state)
        ? { kind: 'continued' }
        : {
            kind: 'labeled',
            label: state.kind === 'chord' ? chordSymbolLabel(state.chord) : 'N.C.',
          };
  }
};

/**
 * The chord lane of a project, one slot a beat of the whole song, from
 * the domain's resolved progression: a label where a chord or no chord
 * starts, silence where it continues, and unstated beats kept distinct
 * from both, because a section that says nothing and a drum break that
 * says `N.C.` are different music.
 */
export const chordLaneSlots = (project: Project, scale: ArrangeScale): readonly ChordLaneSlot[] => {
  const beat = beatTicks(project.timeSignature);
  const resolved = resolveChords(project);
  return resolved.map((placed, index) => ({
    startTick: placed.start,
    endTick: tickOfProven(placed.start + beat),
    bar: placed.bar,
    beat: placed.beat,
    leftPixels: tickToPixels(scale, placed.start),
    widthPixels: tickToPixels(scale, beat),
    state: placed.state,
    presentation: chordPresentation(placed.state, O.fromNullable(resolved[index - 1]?.state)),
  }));
};

/** The tick a placement ends at, half-open: the next block may start there. */
export const placementEndTick = (placement: Placement): Tick =>
  addDuration(placement.start, placement.length);

/** A clip's whole length in ticks, its bars in the song's meter. */
export const clipLengthTicks = (signature: TimeSignature, clip: Clip): DurationTicks =>
  durationOfProven(clip.bars * barTicks(signature));

/**
 * One placement block as drawn, in pixels from the timeline origin and
 * the top of the track area. Inset, border, and label room are the
 * component's; this is the block's true span, so a trim edge drawn from
 * it stands on the tick it edits.
 */
export type PlacementRect = {
  readonly leftPixels: number;
  readonly widthPixels: number;
  readonly topPixels: number;
  readonly heightPixels: number;
};

/** The rectangle one placement stands in, at a scale and a row height. */
export const placementRect = (
  scale: ArrangeScale,
  rowHeightPixels: number,
  placement: Placement,
): PlacementRect => ({
  leftPixels: tickToPixels(scale, placement.start),
  widthPixels: tickToPixels(scale, placement.length),
  topPixels: trackRowTopPixels(rowHeightPixels, placement.track),
  heightPixels: rowHeightOf(rowHeightPixels),
});
