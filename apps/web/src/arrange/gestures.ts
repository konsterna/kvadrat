import type { Command } from '@kvadrat/domain/commands';
import type { TimeSignature } from '@kvadrat/domain/music';
import { barTicks } from '@kvadrat/domain/music';
import type { DurationTicks, Identifier, Tick } from '@kvadrat/domain/primitives';
import type { Placement } from '@kvadrat/domain/project';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { ArrangeScale, SnapMode } from './geometry';
import {
  durationOfProven,
  pixelsToTicks,
  placementEndTick,
  snapStepTicks,
  snapTick,
  tickOfProven,
} from './geometry';

/**
 * Arrange gestures read purely: a pointer drag, stated as pixels and a
 * row, becomes the one domain command the gesture means, or the tick or
 * range a ruler gesture states. The component captures the pointer,
 * shows the preview the command already describes, and commits one
 * command a gesture, so undo matches what the user did; nothing here
 * touches the DOM, and a cancelled gesture is simply a command never
 * applied.
 *
 * What is clamped here, and what is not, is the design:
 *
 * - A tick before the song cannot be stated at all, so starts stop at
 *   zero.
 * - A trim stops where the clip material runs out and at a minimum
 *   length, because the material is what the user is dragging against:
 *   a block with no more clip behind it should stop growing, not grow
 *   into a refusal.
 * - Overlap and the song end are never pre-empted. A block dragged onto
 *   its neighbor or past the last bar states exactly that command, the
 *   domain refuses it by name, and the screen shows the refusal -
 *   one copy of the rules, in the domain (ADR 0011).
 *
 * Snapping holds the tick the gesture states - a moved block's start, a
 * trimmed edge - to the grid absolutely, so a block that stood off the
 * grid lands on it when dragged with snapping on. A press that never
 * became a drag is the component's to drop by its drag threshold,
 * before any command is asked for.
 */

/**
 * The grid one gesture is read against: how wide time is drawn, the
 * song's meter, and what ticks are held to. The song end is absent on
 * purpose: no placement gesture here is bounded by it.
 */
export type GestureGrid = {
  readonly scale: ArrangeScale;
  readonly timeSignature: TimeSignature;
  readonly snap: SnapMode;
};

/** The domain command a move gesture states. */
export type MovePlacementCommand = Extract<Command, { readonly kind: 'move-placement' }>;

/** The domain command a trim of either edge states, the whole span once. */
export type SetPlacementSpanCommand = Extract<
  Command,
  { readonly kind: 'set-placement-span' }
>;

/** The domain command a duplication states. */
export type DuplicatePlacementCommand = Extract<
  Command,
  { readonly kind: 'duplicate-placement' }
>;

/** A number held between two bounds, the bounds themselves included. */
const clamped = (value: number, low: number, high: number): number =>
  Math.min(Math.max(value, low), high);

/**
 * The tick a drag of the stated pixels moves a position to, snapped.
 * Deltas are read through the scale in one step from the gesture's
 * start, never accumulated event by event, so the same musical drag
 * states the same tick at any zoom.
 */
const draggedTick = (grid: GestureGrid, from: number, deltaXPixels: number): Tick =>
  snapTick(grid.snap, grid.timeSignature, from + pixelsToTicks(grid.scale, deltaXPixels));

/**
 * The command dragging a block states: its start snapped where the
 * horizontal drag puts it, on the row the pointer stands on. The row is
 * a track already - a component reads a captured pointer through
 * `nearestTrackAtPixels`, so a drag below the last row stands on it
 * rather than losing the block. Offset and length are untouched, which
 * is what the domain's move command says.
 */
export const movePlacementCommand = (
  grid: GestureGrid,
  placement: Placement,
  deltaXPixels: number,
  targetTrack: TrackIndex,
): MovePlacementCommand => ({
  kind: 'move-placement',
  placement: placement.id,
  track: targetTrack,
  start: draggedTick(grid, placement.start, deltaXPixels),
});

/**
 * The shortest a trim leaves a block: one snap step of music, or the
 * block's own length when it is already shorter than the grid, because
 * a one-beat block under bar snapping cannot be trimmed finer than it
 * is - that is a finer snap mode's work - and must never grow from a
 * drag that meant to shrink it.
 */
const minimumLength = (grid: GestureGrid, placement: Placement): number =>
  Math.min(snapStepTicks(grid.snap, grid.timeSignature), placement.length);

/**
 * The command dragging a block's start edge states. The end stands
 * exactly where it was, and start, offset, and length move together:
 * later trims material off the clip's front, earlier gives it back,
 * stopping where the offset runs out or the song starts, whichever
 * comes first, and never through the minimum length. No clip length is
 * needed: the offset is all the material behind the window.
 */
export const trimPlacementStartCommand = (
  grid: GestureGrid,
  placement: Placement,
  deltaXPixels: number,
): SetPlacementSpanCommand => {
  const end = placementEndTick(placement);
  const start = clamped(
    draggedTick(grid, placement.start, deltaXPixels),
    Math.max(0, placement.start - placement.offset),
    end - minimumLength(grid, placement),
  );
  return {
    kind: 'set-placement-span',
    placement: placement.id,
    start: tickOfProven(start),
    offset: tickOfProven(placement.offset + start - placement.start),
    length: durationOfProven(end - start),
  };
};

/**
 * The command dragging a block's end edge states. Start and offset
 * stand where they were; the end snaps where the drag puts it, stopping
 * where the clip material runs out - there is no looping inside a
 * placement to grow into (ADR 0011) - and never through the minimum
 * length. The clip length is stated by the caller, who holds the clip:
 * `clipLengthTicks` in the geometry reads it from the meter.
 */
export const trimPlacementEndCommand = (
  grid: GestureGrid,
  placement: Placement,
  clipLength: DurationTicks,
  deltaXPixels: number,
): SetPlacementSpanCommand => {
  const end = clamped(
    draggedTick(grid, placementEndTick(placement), deltaXPixels),
    placement.start + minimumLength(grid, placement),
    placement.start + Math.max(placement.length, clipLength - placement.offset),
  );
  return {
    kind: 'set-placement-span',
    placement: placement.id,
    start: placement.start,
    offset: placement.offset,
    length: durationOfProven(end - placement.start),
  };
};

/**
 * The command repeating a block where it ends, on its own track: the
 * duplication a keyboard or a button states. The fresh identifier is
 * the shell's to pass in, and a repeat past the song end or onto a
 * neighbor is the domain's refusal, shown like any other.
 */
export const duplicatePlacementAfterCommand = (
  placement: Placement,
  id: Identifier,
): DuplicatePlacementCommand => ({
  kind: 'duplicate-placement',
  source: placement.id,
  id,
  track: placement.track,
  start: placementEndTick(placement),
});

/**
 * The command an option drag states: a copy of the block where the drag
 * puts it, read exactly as a move is, the original untouched. The copy
 * keeps the source's offset and length, which is the domain's
 * duplication.
 */
export const duplicatePlacementCommand = (
  grid: GestureGrid,
  placement: Placement,
  id: Identifier,
  deltaXPixels: number,
  targetTrack: TrackIndex,
): DuplicatePlacementCommand => ({
  kind: 'duplicate-placement',
  source: placement.id,
  id,
  track: targetTrack,
  start: draggedTick(grid, placement.start, deltaXPixels),
});

/**
 * What a pointer on a placement block grabs: either trim edge, or the
 * body that moves it.
 */
export type PlacementZone = 'trim-start' | 'body' | 'trim-end';

/** The pixels a trim edge reaches into a block, before narrow blocks share. */
export const DEFAULT_EDGE_WIDTH_PIXELS = 8;

/**
 * The zone a pointer stands in, from its offset inside the block - a
 * DOM block's own pointer offset, no timeline arithmetic needed.
 * Absent outside the block. A block narrower than three edges is split
 * in thirds, so the body never vanishes at a wide zoom out and every
 * block stays movable as well as trimmable.
 */
export const placementZoneAtOffset = (
  widthPixels: number,
  offsetPixels: number,
  edgeWidthPixels: number = DEFAULT_EDGE_WIDTH_PIXELS,
): Option<PlacementZone> => {
  if (
    !Number.isFinite(widthPixels) ||
    !Number.isFinite(offsetPixels) ||
    widthPixels <= 0 ||
    offsetPixels < 0 ||
    offsetPixels >= widthPixels
  ) {
    return O.none;
  }
  const edge = Math.min(
    Number.isFinite(edgeWidthPixels) && edgeWidthPixels > 0
      ? edgeWidthPixels
      : DEFAULT_EDGE_WIDTH_PIXELS,
    widthPixels / 3,
  );
  return O.some(
    offsetPixels < edge ? 'trim-start' : offsetPixels >= widthPixels - edge ? 'trim-end' : 'body',
  );
};

/**
 * The tick a ruler click seeks to: snapped as gestures are, and held
 * inside the song, because a cue is a place playback can stand and the
 * ruler is drawn no wider than the song. The song end itself is a legal
 * cue, as the transport reads it.
 */
export const seekTickAtPixels = (grid: GestureGrid, pixels: number, songEnd: Tick): Tick =>
  tickOfProven(
    Math.min(snapTick(grid.snap, grid.timeSignature, pixelsToTicks(grid.scale, pixels)), songEnd),
  );

/**
 * A half-open range of ticks, nonempty where one is stated here: what a
 * loop selection means, before a transport is asked to hold it.
 */
export type TickRange = { readonly start: Tick; readonly end: Tick };

/** A song's bar count as selected over: whole bars, none of them negative. */
const wholeBars = (bars: number): number =>
  Number.isFinite(bars) ? Math.max(0, Math.trunc(bars)) : 0;

/**
 * The 1-based bar a pixel stands in, clamped to the song, absent only
 * when the song has no bars to stand in. A bar line opens its bar, so
 * the pixel exactly on one reads the later bar.
 */
export const barAtPixels = (
  scale: ArrangeScale,
  signature: TimeSignature,
  pixels: number,
  songBarCount: number,
): Option<number> => {
  const bars = wholeBars(songBarCount);
  return bars === 0
    ? O.none
    : O.some(
        clamped(Math.floor(pixelsToTicks(scale, pixels) / barTicks(signature)) + 1, 1, bars),
      );
};

/**
 * The loop range an inclusive selection of 1-based bars states, either
 * way round - a drag backwards selects the same bars - clamped to the
 * song, absent only when the song has no bars. Bar-aligned and nonempty
 * by construction, so a transport asked to loop it is asked something
 * legal; a finer loop is a tick range stated some other way.
 */
export const loopRangeForBars = (
  signature: TimeSignature,
  firstBar: number,
  lastBar: number,
  songBarCount: number,
): Option<TickRange> => {
  const bars = wholeBars(songBarCount);
  if (bars === 0) {
    return O.none;
  }
  /** One selected bar, whole and inside the song. */
  const inside = (bar: number): number =>
    clamped(Number.isFinite(bar) ? Math.trunc(bar) : 1, 1, bars);
  const low = Math.min(inside(firstBar), inside(lastBar));
  const high = Math.max(inside(firstBar), inside(lastBar));
  const bar = barTicks(signature);
  return O.some({ start: tickOfProven((low - 1) * bar), end: tickOfProven(high * bar) });
};

/**
 * The loop range a drag over the ruler states: the bars its anchor and
 * its current pixel stand in, inclusive, either way round. A press with
 * no drag yet is its own bar, so the selection is never empty mid
 * gesture.
 */
export const loopRangeForPixelSelection = (
  scale: ArrangeScale,
  signature: TimeSignature,
  anchorPixels: number,
  currentPixels: number,
  songBarCount: number,
): Option<TickRange> => {
  const anchor = barAtPixels(scale, signature, anchorPixels, songBarCount);
  const current = barAtPixels(scale, signature, currentPixels, songBarCount);
  return O.isSome(anchor) && O.isSome(current)
    ? loopRangeForBars(signature, anchor.value, current.value, songBarCount)
    : O.none;
};

/**
 * What enabling a loop range does to the playhead: nothing, where it
 * already stands inside the range, or a seek to the range start.
 * A standing, not a flag, and the seek carries the tick it means.
 */
export type LoopEntry =
  | { readonly kind: 'stay' }
  | { readonly kind: 'seek-to-start'; readonly tick: Tick };

/**
 * Entering a loop range, read from the playhead in fractional ticks.
 *
 * The engine deliberately never loops a position at or past the loop
 * end: an explicit seek past the range is a hand asking to hear what
 * stands there, and dragging it back would overrule the hand. That
 * rule made enabling a range from past its end silent - the toggle
 * lit, bars 1-4 stood stated, and playback carried on to the song
 * end with nothing saying why. Enabling is the other gesture: the
 * hand asked for those bars, so a playhead outside the half-open
 * range - before it, at its end, past it, or no finite tick at all -
 * is brought to its start, and one inside is left exactly where it
 * sounds. Only enabling reads this; a seek stated afterward keeps
 * the engine's rule whole.
 */
export const loopEntry = (range: TickRange, currentTick: number): LoopEntry =>
  Number.isFinite(currentTick) && currentTick >= range.start && currentTick < range.end
    ? { kind: 'stay' }
    : { kind: 'seek-to-start', tick: range.start };
