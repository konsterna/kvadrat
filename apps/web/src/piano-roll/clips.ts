import type { LoopSetting } from '@kvadrat/audio-core/transport';
import type { Command } from '@kvadrat/domain/commands';
import { barTicks } from '@kvadrat/domain/music';
import type { Preset, PresetSlotState } from '@kvadrat/domain/preset';
import type { BarCount, Identifier, PresetSlot, Tick } from '@kvadrat/domain/primitives';
import { isPresetSlot } from '@kvadrat/domain/primitives';
import type { Clip, Placement, Project, Track } from '@kvadrat/domain/project';
import { MAX_CLIP_BARS, MAX_CLIPS } from '@kvadrat/domain/project';
import { songTicks } from '@kvadrat/domain/timeline';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import { pipe } from 'fp-ts/lib/function.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import { clipLengthTicks, tickOfProven } from '../arrange/geometry';
import { freshIdentifier } from '../state/editor-state';
import type { NoteClip } from './geometry';

/**
 * What a piano roll session needs from the project around its clip,
 * purely: a new empty clip to write in, the note clips and chip tracks
 * to choose among, the track's preset slots, and how the clip loops in
 * playback. The clip's own geometry and edits are the sibling modules;
 * this one is where the clip meets the song.
 *
 * Two model facts shape it. A clip belongs to a track kind, not a
 * track, and carries no name beside its identifier - so a new clip is
 * a fresh identifier and a length, any note clip may open on any chip
 * track, and the preset is always the track's: one clip placed on two
 * tracks sounds through two presets, and no clip edit can change a
 * sound. And playback loops song ticks, never clips: the transport
 * holds one half-open range inside the song, so looping a clip means
 * looping a placement of it, window and all. A clip placed nowhere
 * has no loop to state, and this module says so as data instead of
 * inventing a placement, a shadow project, or a second transport.
 */

/** One chip track, the only kind the piano roll opens. */
export type ChipTrack = Extract<Track, { readonly kind: 'chip' }>;

/** The domain command adding a clip whole. */
export type AddClipCommand = Extract<Command, { readonly kind: 'add-clip' }>;

/** The domain command stating a chip track's preset slot. */
export type SetTrackPresetCommand = Extract<Command, { readonly kind: 'set-track-preset' }>;

/**
 * Why a new clip was refused: more bars than a clip holds, or a project
 * already at the domain's clip count, each with the bound it met.
 */
export type NewNoteClipError =
  | { readonly kind: 'clip-bars-out-of-range'; readonly bars: number; readonly max: number }
  | { readonly kind: 'clip-count'; readonly count: number; readonly max: number };

/** A new clip and the one command that adds it, stated together. */
export type NewNoteClip = { readonly clip: NoteClip; readonly command: AddClipCommand };

/**
 * A new empty note clip of the stated bars, under an identifier no
 * track, clip, or placement in the project uses - the prefix numbered
 * from one until one is free, deterministically, by the editor state's
 * own rule. The prefix is the screen's to state, a track identifier or
 * role usually, so a song's clips read as the parts they were written
 * for; a clip has no name beside its identifier, and renaming one is a
 * domain decision that does not exist yet, not a field to fake here.
 * Empty is legal material about to be written, and placing the clip is
 * the arrangement's gesture, never bundled into this command: one
 * gesture, one undoable command.
 */
export const newNoteClip = (
  project: Project,
  prefix: string,
  bars: BarCount,
): Either<NewNoteClipError, NewNoteClip> => {
  if (bars > MAX_CLIP_BARS) {
    return E.left({ kind: 'clip-bars-out-of-range', bars, max: MAX_CLIP_BARS });
  }
  if (project.clips.length >= MAX_CLIPS) {
    return E.left({ kind: 'clip-count', count: project.clips.length, max: MAX_CLIPS });
  }
  const clip: NoteClip = { kind: 'note', id: freshIdentifier(project, prefix), bars, notes: [] };
  return E.right({ clip, command: { kind: 'add-clip', clip } });
};

/** Every note clip of a project, in project order. */
export const noteClips = (project: Project): readonly NoteClip[] =>
  project.clips.flatMap((clip) => (clip.kind === 'note' ? [clip] : []));

/** Every chip track of a project, in track order. */
export const chipTracks = (project: Project): readonly ChipTrack[] =>
  project.tracks
    .flatMap((track) => (track.kind === 'chip' ? [track] : []))
    .toSorted((a, b) => a.index - b.index);

/** The chip track an index names, absent for the drum track. */
const chipTrackAt = (project: Project, track: TrackIndex): Option<ChipTrack> =>
  O.fromNullable(chipTracks(project).find((candidate) => candidate.index === track));

/**
 * Brands a slot a list position here has already proven: a project
 * carries exactly the 256 slots, in order. Reaching the throw is a
 * programmer bug.
 */
const slotOfProven = (value: number): PresetSlot => {
  if (!isPresetSlot(value)) {
    throw new Error(`Proven preset slot was not a slot: ${String(value)}`);
  }
  return value;
};

/**
 * One preset slot as a screen offers it: which slot, the domain's state
 * whole - empty, or the preset with its name and voice - and whether
 * the track already sounds through it. Empty slots stand in the list
 * because a track may point at one, and hiding the selected slot would
 * be a screen lying about its own state; how a menu groups or filters
 * them is the screen's reading of this list.
 */
export type PresetOption = {
  readonly slot: PresetSlot;
  readonly state: PresetSlotState;
  readonly selection: 'selected' | 'available';
};

/**
 * All 256 preset slots for a chip track, its own marked selected,
 * absent for the drum track, which has no preset to state.
 */
export const presetOptions = (
  project: Project,
  track: TrackIndex,
): Option<readonly PresetOption[]> =>
  pipe(
    chipTrackAt(project, track),
    O.map((chip) =>
      project.presets.map((state, index) => {
        const slot = slotOfProven(index);
        return {
          slot,
          state,
          selection: slot === chip.preset ? ('selected' as const) : ('available' as const),
        };
      }),
    ),
  );

/**
 * The command stating a chip track's preset slot, absent for the drum
 * track. The preset is the track's, so this is a track command beside
 * the clip edits, one undoable gesture of its own; an empty slot is a
 * legal choice the domain accepts - the track is silent until a preset
 * is chosen, by the plan compiler's stated rule - not this module's to
 * pre-empt.
 */
export const setTrackPresetCommand = (
  project: Project,
  track: TrackIndex,
  preset: PresetSlot,
): Option<SetTrackPresetCommand> =>
  pipe(
    chipTrackAt(project, track),
    O.map((): SetTrackPresetCommand => ({ kind: 'set-track-preset', track, preset })),
  );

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

/**
 * The preset a chip track sounds through, absent where its slot is
 * empty or the track is the drums. An empty slot is silence by the
 * model, so an audition states that instead of borrowing a sound.
 */
export const trackPreset = (project: Project, track: TrackIndex): Option<Preset> =>
  pipe(
    chipTrackAt(project, track),
    O.chain((chip) => {
      const slot = project.presets[chip.preset];
      return slot?.kind === 'occupied' ? O.some(slot.preset) : O.none;
    }),
  );

/**
 * The first bar-aligned home for a whole note clip: chip tracks in
 * order, bars in order, the clip entire and overlapping nothing, or
 * absent where the song holds no such gap. A convenience reading for
 * a new or unplaced clip, never a rule - the domain still judges the
 * placement command the screen states from it, and a person may move
 * the block anywhere a placement may stand.
 */
export const freePlacementFor = (
  project: Project,
  clip: NoteClip,
  id: Identifier,
): Option<Placement> => {
  const length = clipLengthTicks(project.timeSignature, clip);
  const bar = barTicks(project.timeSignature);
  const total = songTicks(project);
  const starts = Array.from(
    { length: Math.max(0, Math.floor((total - length) / bar) + 1) },
    (_, index) => index * bar,
  );
  const candidates = chipTracks(project).flatMap((track) =>
    starts.map((start) => ({ track: track.index, start })),
  );
  const free = candidates.find(
    (candidate) =>
      !project.placements.some(
        (placed) =>
          placed.track === candidate.track &&
          placed.start < candidate.start + length &&
          candidate.start < placed.start + placed.length,
      ),
  );
  return free === undefined
    ? O.none
    : O.some({
        id,
        track: free.track,
        clip: clip.id,
        start: tickOfProven(free.start),
        offset: tickOfProven(0),
        length,
      });
};
