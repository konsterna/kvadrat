import type { Command } from '@kvadrat/domain/commands';
import { applyCommand } from '@kvadrat/domain/commands';
import type { Tick } from '@kvadrat/domain/primitives';
import type { Project } from '@kvadrat/domain/project';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import { tickOfProven } from '../arrange/geometry';

/**
 * Drag readings, purely (ADR 0032): where a reorder would land among
 * chips a screen measured, which track row a carried clip hangs over,
 * whether a press became a drag, and a cue held inside the material
 * it cues. The screens measure the DOM - rectangles, centers, the
 * pointer - and state the measurements here; what a gesture means is
 * read once, tested without a browser, and the same in every mode.
 * Pointer gestures, not HTML5 drag and drop: every gesture this
 * application already had is pointer capture and a preview, and a
 * second drag model with its own ghost, its own refusal shape, and no
 * touch story would be two hands to learn.
 */

/** A point in client pixels, as a pointer states it. */
export type ClientPoint = { readonly x: number; readonly y: number };

/**
 * Whether a press became a drag. Below the threshold a press is a
 * click and no command is asked for, so selecting a chip or picking a
 * clip up never moves anything by accident; a pointer stating no
 * finite place is a press, never a drag to nowhere.
 */
export const dragStanding = (
  start: ClientPoint,
  current: ClientPoint,
  thresholdPixels: number,
): 'press' | 'drag' =>
  Number.isFinite(current.x) &&
  Number.isFinite(current.y) &&
  Math.hypot(current.x - start.x, current.y - start.y) >= thresholdPixels
    ? 'drag'
    : 'press';

/**
 * The insertion place a pointer states among chips in a row: how many
 * chip centers stand at or before it, so dragging past a chip's
 * middle is what lands beyond it, either way round. Places run from
 * before the first chip to after the last, one more than the chips.
 */
export const insertionIndexAt = (centers: readonly number[], xPixels: number): number =>
  Number.isFinite(xPixels) ? centers.filter((center) => center <= xPixels).length : 0;

/**
 * The one `move-instance` destination an insertion place means, or
 * absent where nothing would move. The domain removes the instance
 * first and inserts it at the stated index, so an insertion past the
 * dragged chip shifts by one; its own place, stated from either
 * side, is no command at all rather than an undo step that changed
 * nothing. A place past the row is held to the row's end.
 */
export const moveIndexForInsertion = (
  from: number,
  insertion: number,
  count: number,
): Option<number> => {
  if (!Number.isInteger(from) || from < 0 || from >= count || count <= 0) {
    return O.none;
  }
  const place = Math.min(Math.max(Number.isFinite(insertion) ? Math.trunc(insertion) : 0, 0), count);
  const to = place > from ? place - 1 : place;
  return to === from ? O.none : O.some(to);
};

/** One track row as a screen measured it, in client pixels. */
export type DropRow = {
  readonly track: TrackIndex;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
};

/** Where a carried clip would drop: the track, and the pixels into its row. */
export type DropPlace = { readonly track: TrackIndex; readonly xPixels: number };

/**
 * The track row under a pointer, half-open like every span here: a
 * row's top edge is that row, its bottom edge the next. Over the
 * sticky headers, under the last row, or past the timeline no drop
 * stands, however near a row the pointer is - a clip dropped there
 * is put down, never placed at the nearest guess.
 */
export const dropRowAt = (
  rows: readonly DropRow[],
  xPixels: number,
  yPixels: number,
): Option<DropPlace> =>
  O.map((row: DropRow): DropPlace => ({ track: row.track, xPixels: xPixels - row.left }))(
    O.fromNullable(
      rows.find(
        (row) =>
          xPixels >= row.left && xPixels < row.right && yPixels >= row.top && yPixels < row.bottom,
      ),
    ),
  );

/**
 * A cue held inside the material it cues, in ticks. A looped
 * audition standing exactly at its end stands at its start, as the
 * loop itself reads it; past the end is held to the last tick that
 * sounds, and material of no length cues nothing but its start.
 */
export const cueTickInside = (tick: Tick, lengthTicks: number): Tick =>
  !Number.isFinite(lengthTicks) || lengthTicks <= 0 || tick === lengthTicks
    ? tickOfProven(0)
    : tickOfProven(Math.min(tick, Math.trunc(lengthTicks) - 1));

/**
 * Whether the domain would accept a command, judged by the domain
 * itself on the immutable project: what a drag ghost dresses by.
 * Overlap, a clip of the wrong kind, a part end - no screen keeps a
 * second copy of those rules to color a preview, and the refusal
 * words still arrive from the command itself where a hand lets go.
 */
export const commandStanding = (project: Project, command: Command): 'legal' | 'refused' =>
  E.isRight(applyCommand(project, command)) ? 'legal' : 'refused';
