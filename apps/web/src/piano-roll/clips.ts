import type { LoopSetting } from '@kvadrat/audio-core/transport';
import type { Identifier, Tick } from '@kvadrat/domain/primitives';
import type { Clip, Placement, Project, Track } from '@kvadrat/domain/project';
import { pipe } from 'fp-ts/lib/function.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import { clipLengthTicks, tickOfProven } from '../arrange/geometry';
import type { NoteClip } from './geometry';

/**
 * What a piano roll session needs from the project around its clip,
 * purely: the note clips and chip tracks to choose among, and how the
 * clip loops in playback. The clip's own geometry and edits are the
 * sibling modules; this one is where the clip meets the song.
 *
 * Two model facts shape it. A clip belongs to a track kind, not a
 * track: any note clip may open on any chip track, and the preset is
 * always the track's. And playback loops song ticks, never clips: the transport
 * holds one half-open range inside the song, so looping a clip means
 * looping a placement of it, window and all. A clip placed nowhere
 * has no loop to state, and this module says so as data instead of
 * inventing a placement, a shadow project, or a second transport.
 */

/** One chip track, the only kind the piano roll opens. */
export type ChipTrack = Extract<Track, { readonly kind: 'chip' }>;

/** Every note clip of a project, in project order. */
export const noteClips = (project: Project): readonly NoteClip[] =>
  project.clips.flatMap((clip) => (clip.kind === 'note' ? [clip] : []));

/** Every chip track of a project, in track order. */
export const chipTracks = (project: Project): readonly ChipTrack[] =>
  project.tracks
    .flatMap((track) => (track.kind === 'chip' ? [track] : []))
    .toSorted((a, b) => a.index - b.index);

/**
 * How one clip loops in playback. Placed: the placement it loops
 * through, the transport loop range in song ticks, the cue to seek to,
 * the clip window that placement plays, and whether that window is the
 * whole clip or only part of it - a trimmed placement loops its window,
 * and a screen must be able to say the rest is not sounding. Unplaced:
 * no loop, no cue, no invented placement.
 *
 * The range is a placement's span in a valid project, so it is
 * nonempty and inside the song by the domain's invariants, which is
 * exactly what the transport asks of a loop; the player still checks
 * it against the song it holds, as it checks every loop.
 */
export type ClipLoopPlan =
  | {
      readonly kind: 'placed';
      readonly placement: Placement;
      readonly loop: Extract<LoopSetting, { readonly kind: 'range' }>;
      readonly cue: Tick;
      readonly clipWindow: { readonly start: Tick; readonly end: Tick };
      readonly coverage: 'whole-clip' | 'placement-window';
    }
  | { readonly kind: 'unplaced'; readonly clip: Identifier };

/**
 * Placements in the order a loop prefers them: earliest in the song,
 * then lowest track, then identifier, so the choice is deterministic
 * however the project lists them.
 */
const bySongOrder = (a: Placement, b: Placement): number =>
  a.start !== b.start
    ? a.start - b.start
    : a.track !== b.track
      ? a.track - b.track
      : a.id < b.id
        ? -1
        : a.id > b.id
          ? 1
          : 0;

/**
 * The loop plan for a clip of either kind - the transport loops song
 * ticks, so the drum sequencer states this same plan rather than a
 * second reading of it - through the placement it was opened from
 * where that placement still stands and still plays this clip, else
 * the earliest placement of it, else unplaced. A stale context falls
 * back rather than refusing: the clip is what the user opened, and any
 * placement of it plays the same notes through its own track - whose
 * preset and mixer that is, the placement in the plan states.
 *
 * What an unplaced clip's play button does is the screen's decision,
 * with the honest options stated here: place the clip first, through
 * the arrangement's own command, or wait for an engine audition slice
 * - the worklet protocol carries plans and transport only today, with
 * no one-shot note or shadow song, and compiling a temporary project
 * into the player would replace the song being edited. This module
 * will not fake either.
 */
export const clipLoopPlan = (
  project: Project,
  clip: Clip,
  context: Option<Identifier>,
): ClipLoopPlan => {
  const placements = project.placements
    .filter((placement) => placement.clip === clip.id)
    .toSorted(bySongOrder);
  const chosen = pipe(
    context,
    O.chain((id) => O.fromNullable(placements.find((placement) => placement.id === id))),
    O.alt(() => O.fromNullable(placements[0])),
  );
  return pipe(
    chosen,
    O.match(
      (): ClipLoopPlan => ({ kind: 'unplaced', clip: clip.id }),
      (placement): ClipLoopPlan => ({
        kind: 'placed',
        placement,
        loop: {
          kind: 'range',
          start: placement.start,
          end: tickOfProven(placement.start + placement.length),
        },
        cue: placement.start,
        clipWindow: {
          start: placement.offset,
          end: tickOfProven(placement.offset + placement.length),
        },
        coverage:
          placement.offset === 0 &&
          placement.length === clipLengthTicks(project.timeSignature, clip)
            ? 'whole-clip'
            : 'placement-window',
      }),
    ),
  );
};

/**
 * The clip tick a song tick stands at under a loop plan, fractional as
 * a playhead states it, absent outside the placement's half-open span
 * or where the clip is unplaced. What the roll draws its playhead from:
 * the player's fractional song tick, read through the placement, never
 * a second clock.
 */
export const clipTickAtSongTick = (plan: ClipLoopPlan, songTick: number): Option<number> =>
  plan.kind === 'placed' &&
  Number.isFinite(songTick) &&
  songTick >= plan.loop.start &&
  songTick < plan.loop.end
    ? O.some(plan.clipWindow.start + songTick - plan.loop.start)
    : O.none;

/**
 * The song tick a clip tick sounds at under a loop plan, absent where
 * the placement's window does not play that tick or the clip is
 * unplaced. What a click in the roll seeks through, where it can.
 */
export const songTickAtClipTick = (plan: ClipLoopPlan, clipTick: Tick): Option<Tick> =>
  plan.kind === 'placed' && clipTick >= plan.clipWindow.start && clipTick < plan.clipWindow.end
    ? O.some(tickOfProven(plan.loop.start + clipTick - plan.clipWindow.start))
    : O.none;
