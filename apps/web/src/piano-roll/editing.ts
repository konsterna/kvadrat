import type { Command } from '@kvadrat/domain/commands';
import type { TimeSignature } from '@kvadrat/domain/music';
import { barTicks } from '@kvadrat/domain/music';
import type {
  BarCount,
  DurationTicks,
  Pitch,
  Tick,
  Velocity,
} from '@kvadrat/domain/primitives';
import { isPitch, isVelocity } from '@kvadrat/domain/primitives';
import type { Note } from '@kvadrat/domain/project';
import { MAX_CLIP_BARS } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import { clipLengthTicks, durationOfProven, tickOfProven } from '../arrange/geometry';
import type { NoteClip, NoteIndex, NoteSelection, NoteSnap } from './geometry';
import {
  clipTickCellStart,
  emptySelection,
  noteIndexOfProven,
  PIANO_ROLL_HIGHEST_PITCH,
  PIANO_ROLL_LOWEST_PITCH,
  selectionOf,
  singleNoteSelection,
  snapClipTick,
} from './geometry';

/**
 * Piano roll editing, purely: one gesture stated as a clip, a
 * selection, and a musical delta becomes the new clip, the selection
 * that survives it, and the one `replace-clip` command the gesture
 * means - or the exact refusal. The component captures the pointer,
 * previews the clip this module already describes, and commits one
 * command a gesture, so undo matches what the user did; a cancelled
 * gesture is simply a command never applied.
 *
 * Identity is the geometry module's {@link NoteIndex}, and the rules
 * that keep it honest live here: a clip is never sorted, notes are
 * transformed in place, new notes are appended, and every edit hands
 * back its selection - the same indexes for a move, the copies for a
 * duplication, nothing after a deletion. An empty or stale selection
 * is refused by name rather than succeeding by doing nothing, as the
 * domain refuses a command naming a clip that is not there.
 *
 * What is clamped here, and what is refused, is the design:
 *
 * - A drag clamps as one shape. The clip edges and the pitch range are
 *   what the user is dragging against, so a group stops there with its
 *   internal distances standing, rather than growing into a refusal or
 *   flattening against the wall note by note. A drawn note likewise
 *   stops at the clip end.
 * - A stated command refuses. Duplicating past the clip end, shrinking
 *   a clip past written notes, and adding a note at the clip end are
 *   refusals with names, because clamping them would silently state
 *   music nobody asked for.
 * - Overlap is never judged at all. The domain allows overlapping and
 *   identical notes and states no polyphony limit - every written note
 *   sounds and the limiter is the guard - so this module invents no
 *   monophony the model does not have. A chip voice stealing policy, if
 *   one is ever wanted, is a domain or engine decision, not a screen's.
 *
 * A clip alone does not know its length in ticks, so the song meter is
 * an argument wherever an edge is judged. Notes already outside the
 * clip under that meter - a clip read under a meter it was not written
 * in - are refused where a bound would be computed from them, because
 * no clamp over an inverted range is honest. What the domain still
 * judges on the command is everything project-shaped: the clip
 * existing, placements fitting a resized clip, and the rest of its
 * invariants, with its own errors.
 */

/** The domain command one piano roll gesture states, the clip whole. */
export type ReplaceClipCommand = Extract<Command, { readonly kind: 'replace-clip' }>;

/**
 * What one edit made: the new clip, the selection that survives it in
 * that clip's indexes, and the one command to dispatch. The command
 * carries the same clip, stated beside it so no caller rebuilds it.
 */
export type NoteEdit = {
  readonly clip: NoteClip;
  readonly selection: NoteSelection;
  readonly command: ReplaceClipCommand;
};

/**
 * Why an edit was refused, as data: a selection of nothing, a selection
 * naming a note the clip no longer holds, a note starting at or past
 * the clip end, selected notes already outside the clip under the
 * stated meter, a duplication that would not fit, more bars than a
 * clip holds, or a shrink past written notes, counted.
 */
export type NoteEditError =
  | { readonly kind: 'empty-selection' }
  | { readonly kind: 'stale-selection'; readonly index: NoteIndex; readonly noteCount: number }
  | {
      readonly kind: 'note-outside-clip';
      readonly start: Tick;
      readonly clipLength: DurationTicks;
    }
  | { readonly kind: 'selected-notes-outside-clip'; readonly clipLength: DurationTicks }
  | { readonly kind: 'duplicate-outside-clip'; readonly clipLength: DurationTicks }
  | { readonly kind: 'clip-bars-out-of-range'; readonly bars: number; readonly max: number }
  | { readonly kind: 'notes-past-new-clip-end'; readonly bars: number; readonly noteCount: number };

/** A note edit refusal in words a screen can show as they stand. */
export const renderNoteEditError = (error: NoteEditError): string => {
  switch (error.kind) {
    case 'empty-selection':
      return 'No notes are selected.';
    case 'stale-selection':
      return (
        `The selection names note ${String(error.index + 1)}, ` +
        `and the clip holds ${String(error.noteCount)} notes.`
      );
    case 'note-outside-clip':
      return (
        `A note at tick ${String(error.start)} does not fit ` +
        `a clip of ${String(error.clipLength)} ticks.`
      );
    case 'selected-notes-outside-clip':
      return `Selected notes stand outside this clip of ${String(error.clipLength)} ticks.`;
    case 'duplicate-outside-clip':
      return `The copies would not fit this clip of ${String(error.clipLength)} ticks.`;
    case 'clip-bars-out-of-range':
      return `A clip holds at most ${String(error.max)} bars, not ${String(error.bars)}.`;
    case 'notes-past-new-clip-end':
      return (
        `${String(error.noteCount)} notes stand past the end ` +
        `of a ${String(error.bars)}-bar clip.`
      );
  }
};

/** The command replacing a clip whole, what every gesture here dispatches. */
export const replaceClipCommand = (clip: NoteClip): ReplaceClipCommand => ({
  kind: 'replace-clip',
  clip,
});

/** One edit stated whole, its command built from its clip. */
const editOf = (clip: NoteClip, selection: NoteSelection): NoteEdit => ({
  clip,
  selection,
  command: replaceClipCommand(clip),
});

/** A number held between two bounds, the bounds themselves included. */
const clamped = (value: number, low: number, high: number): number =>
  Math.min(Math.max(value, low), high);

/** A stated delta as whole units: rounded, and no drag when not finite. */
const wholeDelta = (value: number): number => (Number.isFinite(value) ? Math.round(value) : 0);

/**
 * Brands a pitch a clamp here has already proven inside the domain
 * range. Reaching the throw is a programmer bug.
 */
const pitchOfProven = (value: number): Pitch => {
  if (!isPitch(value)) {
    throw new Error(`Proven pitch was not a pitch: ${String(value)}`);
  }
  return value;
};

/**
 * Brands a velocity a clamp here has already proven inside 1 to 127.
 * Reaching the throw is a programmer bug.
 */
const velocityOfProven = (value: number): Velocity => {
  if (!isVelocity(value)) {
    throw new Error(`Proven velocity was not a velocity: ${String(value)}`);
  }
  return value;
};

/** The first selected index a clip no longer holds, if one stands. */
const staleIndex = (clip: NoteClip, selection: NoteSelection): Option<NoteIndex> =>
  O.fromNullable(selection.indices.find((index) => index >= clip.notes.length));

/**
 * A selection an edit may act on: every index still in the clip, and
 * non-empty where the edit needs notes. The refusal names the first
 * stale index, so a screen can say what changed under it.
 */
const checkedSelection = (
  clip: NoteClip,
  selection: NoteSelection,
  needs: 'notes' | 'any',
): Either<NoteEditError, NoteSelection> => {
  const stale = staleIndex(clip, selection);
  return O.isSome(stale)
    ? E.left({ kind: 'stale-selection', index: stale.value, noteCount: clip.notes.length })
    : needs === 'notes' && selection.indices.length === 0
      ? E.left({ kind: 'empty-selection' })
      : E.right(selection);
};

/** The notes a checked selection names, in selection order. */
const selectedNotes = (clip: NoteClip, selection: NoteSelection): readonly Note[] =>
  selection.indices.flatMap((index) => {
    const note = clip.notes[index];
    return note === undefined ? [] : [note];
  });

/**
 * Selected notes judged inside the clip under the stated meter, before
 * a bound is computed from them. A project clip always passes; a clip
 * read under another meter may not, and that is a refusal, not a clamp
 * over an inverted range.
 */
const insideClip = (
  signature: TimeSignature,
  clip: NoteClip,
  selection: NoteSelection,
): Either<NoteEditError, DurationTicks> => {
  const length = clipLengthTicks(signature, clip);
  return selectedNotes(clip, selection).some((note) => note.start + note.duration > length)
    ? E.left({ kind: 'selected-notes-outside-clip', clipLength: length })
    : E.right(length);
};

/**
 * A clip with its selected notes transformed in place, order standing
 * and every other note the value it was.
 */
const withSelected = (
  clip: NoteClip,
  selection: NoteSelection,
  transform: (note: Note) => Note,
): NoteClip => ({
  ...clip,
  notes: clip.notes.map((note, index) =>
    selection.indices.some((held) => held === index) ? transform(note) : note,
  ),
});

/**
 * Adds one note: appended, so no standing index moves, selected, and
 * held inside the clip - a note drawn past the end stops at the end,
 * as a trim stops where the material runs out. A note starting at or
 * past the end is refused, because there is no clip there to draw in.
 * Overlapping and identical notes are legal music here, as in the
 * domain.
 */
export const addNote = (
  signature: TimeSignature,
  clip: NoteClip,
  note: Note,
): Either<NoteEditError, NoteEdit> => {
  const length = clipLengthTicks(signature, clip);
  return note.start >= length
    ? E.left({ kind: 'note-outside-clip', start: note.start, clipLength: length })
    : E.right(
        editOf(
          {
            ...clip,
            notes: [
              ...clip.notes,
              { ...note, duration: durationOfProven(Math.min(note.duration, length - note.start)) },
            ],
          },
          singleNoteSelection(noteIndexOfProven(clip.notes.length)),
        ),
      );
};

/**
 * How far a move or a duplication states: signed whole ticks and
 * semitones, read from a drag by the geometry or stated by a key.
 */
export type NoteDelta = { readonly deltaTicks: number; readonly deltaPitch: number };

/**
 * The tick delta a group can actually move: the stated delta held so
 * the earliest start stops at the clip start and the latest end at the
 * clip end, one delta for the whole shape.
 */
const groupTickDelta = (notes: readonly Note[], length: number, delta: number): number =>
  clamped(
    wholeDelta(delta),
    0 - Math.min(...notes.map((note) => note.start)),
    Math.min(...notes.map((note) => length - note.start - note.duration)),
  );

/** The semitone delta a group can actually move, held to the domain range as one shape. */
const groupPitchDelta = (notes: readonly Note[], delta: number): number =>
  clamped(
    wholeDelta(delta),
    PIANO_ROLL_LOWEST_PITCH - Math.min(...notes.map((note) => note.pitch)),
    PIANO_ROLL_HIGHEST_PITCH - Math.max(...notes.map((note) => note.pitch)),
  );

/**
 * Moves the selected notes by one delta, clamped as one shape at the
 * clip edges and the pitch range: internal distances, durations,
 * velocities, order, and the selection all stand. Transposing is this
 * edit with no tick delta, and nudging by a grid step is this edit with
 * the step stated, so a screen needs no second move.
 */
export const moveSelectedNotes = (
  signature: TimeSignature,
  clip: NoteClip,
  selection: NoteSelection,
  delta: NoteDelta,
): Either<NoteEditError, NoteEdit> => {
  const checked = checkedSelection(clip, selection, 'notes');
  if (E.isLeft(checked)) {
    return checked;
  }
  const length = insideClip(signature, clip, selection);
  if (E.isLeft(length)) {
    return length;
  }
  const notes = selectedNotes(clip, selection);
  const ticks = groupTickDelta(notes, length.right, delta.deltaTicks);
  const pitch = groupPitchDelta(notes, delta.deltaPitch);
  return E.right(
    editOf(
      withSelected(clip, selection, (note) => ({
        ...note,
        start: tickOfProven(note.start + ticks),
        pitch: pitchOfProven(note.pitch + pitch),
      })),
      selection,
    ),
  );
};

/**
 * One resize gesture: which edge was grabbed, the signed tick delta it
 * was dragged, and the shortest a note may become - one snap step,
 * usually, stated by the screen that knows the grid.
 */
export type NoteResize = {
  readonly edge: 'start' | 'end';
  readonly deltaTicks: number;
  readonly minimumDuration: DurationTicks;
};

/**
 * The shortest one note may become under a stated minimum: the minimum,
 * or the note's own duration where it is already shorter, because a
 * thirty-second under bar snapping must never grow from a drag that
 * meant to shrink it.
 */
const minimumOf = (resize: NoteResize, note: Note): number =>
  Math.min(resize.minimumDuration, note.duration);

/**
 * The delta a group resize can actually state. The end edge stops at
 * the clip end and at every note's minimum; the start edge stops at
 * the clip start and at every minimum, the ends standing. One delta
 * for the group, so a chord resized together stays a chord.
 */
const groupResizeDelta = (notes: readonly Note[], length: number, resize: NoteResize): number =>
  resize.edge === 'end'
    ? clamped(
        wholeDelta(resize.deltaTicks),
        Math.max(...notes.map((note) => minimumOf(resize, note) - note.duration)),
        Math.min(...notes.map((note) => length - note.start - note.duration)),
      )
    : clamped(
        wholeDelta(resize.deltaTicks),
        0 - Math.min(...notes.map((note) => note.start)),
        Math.min(...notes.map((note) => note.duration - minimumOf(resize, note))),
      );

/**
 * Resizes the selected notes by one delta on one edge, the other edge
 * standing exactly where it was, clamped to the clip and to each
 * note's minimum as one group. Setting every note to one duration is
 * deliberately not this edit: a drag states a delta, and a screen that
 * wants uniform lengths states that as its own gesture if it ever does.
 */
export const resizeSelectedNotes = (
  signature: TimeSignature,
  clip: NoteClip,
  selection: NoteSelection,
  resize: NoteResize,
): Either<NoteEditError, NoteEdit> => {
  const checked = checkedSelection(clip, selection, 'notes');
  if (E.isLeft(checked)) {
    return checked;
  }
  const length = insideClip(signature, clip, selection);
  if (E.isLeft(length)) {
    return length;
  }
  const delta = groupResizeDelta(selectedNotes(clip, selection), length.right, resize);
  return E.right(
    editOf(
      withSelected(clip, selection, (note) =>
        resize.edge === 'end'
          ? { ...note, duration: durationOfProven(note.duration + delta) }
          : {
              ...note,
              start: tickOfProven(note.start + delta),
              duration: durationOfProven(note.duration - delta),
            },
      ),
      selection,
    ),
  );
};

/**
 * Deletes the selected notes. The selection after a deletion is empty,
 * stated rather than left pointing at whichever notes shifted into the
 * old indexes - the one edit where indexes move, and the result says so.
 */
export const deleteSelectedNotes = (
  clip: NoteClip,
  selection: NoteSelection,
): Either<NoteEditError, NoteEdit> => {
  const checked = checkedSelection(clip, selection, 'notes');
  return E.isLeft(checked)
    ? checked
    : E.right(
        editOf(
          {
            ...clip,
            notes: clip.notes.filter(
              (_, index) => !selection.indices.some((held) => held === index),
            ),
          },
          emptySelection(),
        ),
      );
};

/** Sets every selected note to one velocity, what a lane click states. */
export const setSelectedVelocity = (
  clip: NoteClip,
  selection: NoteSelection,
  velocity: Velocity,
): Either<NoteEditError, NoteEdit> => {
  const checked = checkedSelection(clip, selection, 'notes');
  return E.isLeft(checked)
    ? checked
    : E.right(editOf(withSelected(clip, selection, (note) => ({ ...note, velocity })), selection));
};

/**
 * Shifts the selected velocities by one delta, clamped as one shape
 * between 1 and 127, so a lane drag over a chord keeps the balance the
 * author wrote instead of flattening it against the ceiling.
 */
export const shiftSelectedVelocity = (
  clip: NoteClip,
  selection: NoteSelection,
  deltaVelocity: number,
): Either<NoteEditError, NoteEdit> => {
  const checked = checkedSelection(clip, selection, 'notes');
  if (E.isLeft(checked)) {
    return checked;
  }
  const notes = selectedNotes(clip, selection);
  const delta = clamped(
    wholeDelta(deltaVelocity),
    1 - Math.min(...notes.map((note) => note.velocity)),
    127 - Math.max(...notes.map((note) => note.velocity)),
  );
  return E.right(
    editOf(
      withSelected(clip, selection, (note) => ({
        ...note,
        velocity: velocityOfProven(note.velocity + delta),
      })),
      selection,
    ),
  );
};

/**
 * Duplicates the selected notes by an exact delta: copies appended in
 * selection order and selected, the originals untouched. Exact, not
 * clamped - a duplication past the clip end or the pitch range is
 * refused by name, because a copy clamped onto the music it was meant
 * to repeat after is a surprise, not a gesture. A delta of nothing is
 * legal and states identical notes, as the domain allows; what delta a
 * key states - a bar, the selection's span - is the screen's choice.
 */
export const duplicateSelectedNotes = (
  signature: TimeSignature,
  clip: NoteClip,
  selection: NoteSelection,
  delta: NoteDelta,
): Either<NoteEditError, NoteEdit> => {
  const checked = checkedSelection(clip, selection, 'notes');
  if (E.isLeft(checked)) {
    return checked;
  }
  const length = insideClip(signature, clip, selection);
  if (E.isLeft(length)) {
    return length;
  }
  const ticks = wholeDelta(delta.deltaTicks);
  const pitch = wholeDelta(delta.deltaPitch);
  const notes = selectedNotes(clip, selection);
  const fits = notes.every(
    (note) =>
      note.start + ticks >= 0 &&
      note.start + ticks + note.duration <= length.right &&
      note.pitch + pitch >= PIANO_ROLL_LOWEST_PITCH &&
      note.pitch + pitch <= PIANO_ROLL_HIGHEST_PITCH,
  );
  if (!fits) {
    return E.left({ kind: 'duplicate-outside-clip', clipLength: length.right });
  }
  const copies = notes.map((note) => ({
    ...note,
    start: tickOfProven(note.start + ticks),
    pitch: pitchOfProven(note.pitch + pitch),
  }));
  const grown: NoteClip = { ...clip, notes: [...clip.notes, ...copies] };
  return E.right(
    editOf(
      grown,
      selectionOf(copies.map((_, offset) => noteIndexOfProven(clip.notes.length + offset))),
    ),
  );
};

/**
 * Quantizes the selected starts to the stated grid, durations and
 * pitches standing. Each start snaps to its nearest line; a note whose
 * snapped start would carry it past the clip end pulls back to the
 * last line that fits, on the grid rather than merely inside. Off is
 * the identity on whole ticks. Ends are not quantized: a duration the
 * author drew is music, and snapping both ends is a different gesture
 * a screen may state later from these pieces.
 */
export const quantizeSelectedStarts = (
  signature: TimeSignature,
  clip: NoteClip,
  selection: NoteSelection,
  snap: NoteSnap,
): Either<NoteEditError, NoteEdit> => {
  const checked = checkedSelection(clip, selection, 'notes');
  if (E.isLeft(checked)) {
    return checked;
  }
  const length = insideClip(signature, clip, selection);
  if (E.isLeft(length)) {
    return length;
  }
  return E.right(
    editOf(
      withSelected(clip, selection, (note) => {
        const snapped = snapClipTick(snap, signature, note.start);
        return {
          ...note,
          start:
            snapped + note.duration <= length.right
              ? snapped
              : clipTickCellStart(snap, signature, length.right - note.duration),
        };
      }),
      selection,
    ),
  );
};

/**
 * States a clip's length in bars, notes and selection standing. More
 * bars than a clip holds is refused with the domain's bound, and a
 * shrink past written notes is refused with their count, never a quiet
 * truncation. Whether placements still fit the resized clip is the
 * domain's judgment on the command, with its own error naming the
 * placement - this module does not keep a second copy of that rule.
 */
export const resizeNoteClipBars = (
  signature: TimeSignature,
  clip: NoteClip,
  selection: NoteSelection,
  bars: BarCount,
): Either<NoteEditError, NoteEdit> => {
  const checked = checkedSelection(clip, selection, 'any');
  if (E.isLeft(checked)) {
    return checked;
  }
  if (bars > MAX_CLIP_BARS) {
    return E.left({ kind: 'clip-bars-out-of-range', bars, max: MAX_CLIP_BARS });
  }
  const past = clip.notes.filter(
    (note) => note.start + note.duration > bars * barTicks(signature),
  ).length;
  return past > 0
    ? E.left({ kind: 'notes-past-new-clip-end', bars, noteCount: past })
    : E.right(editOf({ ...clip, bars }, selection));
};

/**
 * The music a selection covers: its half-open tick span and its lowest
 * and highest pitches. What a duplication key states its delta from,
 * a zoom-to-selection frames, and a status line counts.
 */
export type SelectedNotesBounds = {
  readonly startTick: Tick;
  readonly endTick: Tick;
  readonly lowestPitch: Pitch;
  readonly highestPitch: Pitch;
};

/**
 * The bounds of the selected notes a clip still holds, absent where
 * the selection names none. A reading, not an edit, so stale indexes
 * bound nothing here where an edit refuses them.
 */
export const selectedNotesBounds = (
  clip: NoteClip,
  selection: NoteSelection,
): Option<SelectedNotesBounds> => {
  const notes = selectedNotes(clip, selection);
  return notes.length === 0
    ? O.none
    : O.some({
        startTick: tickOfProven(Math.min(...notes.map((note) => note.start))),
        endTick: tickOfProven(Math.max(...notes.map((note) => note.start + note.duration))),
        lowestPitch: pitchOfProven(Math.min(...notes.map((note) => note.pitch))),
        highestPitch: pitchOfProven(Math.max(...notes.map((note) => note.pitch))),
      });
};
