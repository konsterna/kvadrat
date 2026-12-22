import type { Command } from '@kvadrat/domain/commands';
import { applyCommand } from '@kvadrat/domain/commands';
import type { DomainError } from '@kvadrat/domain/errors';
import type { MixerState } from '@kvadrat/domain/preset';
import type { Identifier } from '@kvadrat/domain/primitives';
import { parseIdentifier } from '@kvadrat/domain/primitives';
import type { Project } from '@kvadrat/domain/project';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

/**
 * The editor's project state, pure: one immutable project and the
 * snapshots undo and redo walk. View state (selection, zoom, scroll,
 * mode) is deliberately not here; screens own it, it never enters a
 * project file, and undo must never move a scrollbar. Every edit is
 * a domain command through {@link dispatchCommand}; no component
 * mutates or rebuilds a project itself (ADR 0006).
 */

/**
 * How many snapshots undo remembers. Bounded, because a snapshot is
 * a whole project and a long session must not grow without limit;
 * 100 gestures is far past what a person walks back, and the oldest
 * falls off plainly rather than the tab running out of memory.
 */
export const HISTORY_LIMIT = 100;

/**
 * A project with its history: `past` oldest first, `future` nearest
 * first, so undo takes the end of one and redo the head of the other.
 */
export type EditorState = {
  readonly project: Project;
  readonly past: readonly Project[];
  readonly future: readonly Project[];
};

/** A refused command: the domain error whole, and its readable words. */
export type CommandRefusal = {
  readonly error: DomainError;
  readonly message: string;
};

/**
 * A domain error in words a screen can show as they stand, naming
 * what was written and the bound it broke. Exhaustive, so a new
 * domain variant cannot reach a user as a raw kind string.
 */
export const renderDomainError = (error: DomainError): string => {
  switch (error.kind) {
    case 'out-of-range':
      return `${error.field} is ${String(error.value)}; it must be ${String(error.min)} to ${String(error.max)}.`;
    case 'not-an-integer':
      return `${error.field} must be a whole number, not ${String(error.value)}.`;
    case 'invalid-identifier':
      return `"${error.value}" is not a legal identifier.`;
    case 'invalid-time-signature':
      return `${String(error.numerator)}/${String(error.denominator)} is not a legal time signature.`;
    case 'invalid-duty-cycle':
      return `${String(error.value)} is not a duty cycle (12.5, 25, 50, or 75).`;
    case 'empty':
      return `${error.field} must not be empty.`;
    case 'too-long':
      return `${error.field} is ${String(error.length)} long; the most is ${String(error.max)}.`;
    case 'duplicate':
      return `${error.field} "${error.value}" already exists.`;
    case 'not-found':
      return `${error.field} "${error.value}" does not exist.`;
    case 'wrong-clip-kind':
      return `Clip "${error.clip}" cannot sit on track ${String(error.track + 1)}.`;
    case 'track-count':
      return `A project has 8 tracks, not ${String(error.count)}.`;
    case 'multiple-drum-tracks':
      return 'A project has exactly one drum track.';
    case 'preset-slot-count':
      return `A project has 256 preset slots, not ${String(error.count)}.`;
    case 'section-count':
      return `${String(error.count)} sections is outside 1 to 64.`;
    case 'song-too-long':
      return `The song would be ${String(error.bars)} bars; the most is 512.`;
    case 'placement-count':
      return `${String(error.count)} placements is more than 4096.`;
    case 'placement-outside-song':
      return `Placement "${error.placement}" would run past the end of its section.`;
    case 'placement-outside-clip':
      return `Placement "${error.placement}" would play past clip "${error.clip}".`;
    case 'placements-overlap':
      return `Placements "${error.first}" and "${error.second}" would overlap on track ${String(error.track + 1)}.`;
    case 'chord-chain-broken':
      return 'The chord lane does not chain: a continuation has no chord before it.';
    case 'chord-slot-count':
      return `A section states ${String(error.slots)} chord slots, which its bars do not hold.`;
    case 'note-outside-clip':
      return `A note would fall outside clip "${error.clip}".`;
    case 'hit-outside-clip':
      return `A drum hit would fall outside clip "${error.clip}".`;
    case 'clip-count':
      return `${String(error.count)} clips is more than 256.`;
    case 'scene-count':
      return `${String(error.count)} scenes is more than 32.`;
    case 'envelope-loop-out-of-range':
      return `An envelope loop at ${String(error.loopStart)} is outside its ${String(error.length)} values.`;
    case 'invalid-envelope':
      return `Invalid envelope: ${error.reason}.`;
    case 'draft-no-chords':
      return `Section "${error.section}" states no chords to draft from. State its chord lane first.`;
    case 'draft-no-parts':
      return 'Choose at least one draft part.';
    case 'draft-no-track':
      return `No track has the role the draft ${error.part} plays on.`;
    case 'draft-track-occupied':
      return `Track ${String(error.track + 1)} already holds material in this section, so the draft ${error.part} was not written. Choose Replace to replace it.`;
    case 'template-would-discard':
      return `Section "${error.section}" already holds placed clips, so a structure template would discard them.`;
    case 'pattern-does-not-fit':
      return `The pattern "${error.pattern}" states more steps than this meter gives it, so it was not added.`;
    case 'draft-section-too-long':
      return `Section "${error.section}" is ${String(error.bars)} bars; a draft clip holds at most 32.`;
    case 'invalid-project':
      return `Invalid project: ${error.reason}.`;
  }
};

/**
 * A project as a fresh editor: no history. This is also loading,
 * opening, and restoring - a different song's snapshots are never
 * undoable into.
 */
export const editorStateOf = (project: Project): EditorState => ({ project, past: [], future: [] });

/**
 * Applies one gesture. Success pushes the snapshot before it
 * (bounded by {@link HISTORY_LIMIT}) and discards the redo branch,
 * because the branch was a future of a project that no longer
 * stands. Refusal is data and the state is the caller's, untouched.
 */
export const dispatchCommand = (
  state: EditorState,
  command: Command,
): Either<CommandRefusal, EditorState> => {
  const applied = applyCommand(state.project, command);
  return E.isLeft(applied)
    ? E.left({ error: applied.left, message: renderDomainError(applied.left) })
    : E.right({
        project: applied.right,
        past: [...state.past, state.project].slice(-HISTORY_LIMIT),
        future: [],
      });
};

/** Whether undo has a snapshot to return to. */
export const canUndo = (state: EditorState): boolean => state.past.length > 0;

/** Whether redo has a snapshot to return to. */
export const canRedo = (state: EditorState): boolean => state.future.length > 0;

/** The snapshot before the last command, or the state itself at the start. */
export const undo = (state: EditorState): EditorState => {
  const previous = state.past[state.past.length - 1];
  return previous === undefined
    ? state
    : { project: previous, past: state.past.slice(0, -1), future: [state.project, ...state.future] };
};

/** The snapshot undo stepped away from, or the state itself at the end. */
export const redo = (state: EditorState): EditorState => {
  const next = state.future[0];
  return next === undefined
    ? state
    : { project: next, past: [...state.past, state.project], future: state.future.slice(1) };
};

/**
 * An identifier nothing in the project uses - no track, clip, section
 * definition, sequence instance, definition placement, or expanded
 * placement (placement ids are globally unique, ADR 0028):
 * the prefix numbered from one until one is free. Deterministic, so
 * the same gesture on the same project names the same block, and no
 * clock or randomness enters an edit. A prefix that is not itself
 * identifier-shaped falls back to `id`, stated here rather than
 * refused mid-gesture.
 */
export const freshIdentifier = (project: Project, prefix: string): Identifier => {
  const taken = new Set<string>([
    ...project.tracks.map((track) => track.id),
    ...project.clips.map((clip) => clip.id),
    ...project.placements.map((placement) => placement.id),
    ...project.sectionDefinitions.map((section) => section.id),
    ...project.sectionDefinitions.flatMap((section) =>
      section.placements.map((placement) => placement.id),
    ),
    ...project.sequence.map((instance) => instance.id),
  ]);
  const base = E.isRight(parseIdentifier(`${prefix}-1`)) ? prefix : 'id';
  /** The first numbered candidate that is legal and free. */
  const seek = (attempt: number): Identifier => {
    const candidate = parseIdentifier(`${base}-${String(attempt)}`);
    return E.isRight(candidate) && !taken.has(candidate.right)
      ? candidate.right
      : seek(attempt + 1);
  };
  return seek(1);
};

/**
 * The command that mutes, solos, or reopens one track, keeping its
 * volume, pan, and sends. Mute and solo are project data, not player
 * state, so they undo, autosave, and sound identically in playback
 * and WAV export; the plan compiler owns audibility. Absent only
 * where the index names no track, which a valid project prevents.
 */
export const mixerStateCommand = (
  project: Project,
  track: TrackIndex,
  state: MixerState,
): Option<Command> =>
  O.map((found: Project['tracks'][number]): Command => ({
    kind: 'set-track-mixer',
    track,
    mixer: { ...found.mixer, state },
  }))(O.fromNullable(project.tracks.find((candidate) => candidate.index === track)));
