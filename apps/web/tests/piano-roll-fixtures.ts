import type { Pitch, Velocity } from '@kvadrat/domain/primitives';
import { parseBarCount, parsePitch, parseVelocity } from '@kvadrat/domain/primitives';
import type { Note } from '@kvadrat/domain/project';

import type { NoteClip, NoteIndex, NoteSelection } from '../src/piano-roll/geometry';
import { noteIndexOfProven, selectionOf } from '../src/piano-roll/geometry';
import { durationOf, idOf, tickOf, unwrap } from './arrange-fixtures';

/**
 * Fixtures for the pure piano roll tests: branded values through the
 * parsers that own them, one note shape varied by record, and note
 * clips whose notes stand in the order a test states - order is the
 * identity these tests judge, so no fixture sorts anything.
 */

/** One pitch, through the parser. */
export const pitchOf = (value: number): Pitch => unwrap(parsePitch(value));

/** One velocity, through the parser. */
export const velocityOf = (value: number): Velocity => unwrap(parseVelocity(value));

/** One note index a test states as proven. */
export const noteIndexOf = (value: number): NoteIndex => noteIndexOfProven(value);

/** A selection from plain indexes, normalized as production states it. */
export const selectionOfNumbers = (indexes: readonly number[]): NoteSelection =>
  selectionOf(indexes.map(noteIndexOf));

/**
 * One note from plain numbers: middle C for a sixteenth at velocity
 * 100 unless a test states otherwise, so a test varies exactly the
 * field it is judging.
 */
export const noteOf = (note: {
  readonly pitch?: number;
  readonly start: number;
  readonly duration?: number;
  readonly velocity?: number;
}): Note => ({
  pitch: pitchOf(note.pitch ?? 60),
  start: tickOf(note.start),
  duration: durationOf(note.duration ?? 120),
  velocity: velocityOf(note.velocity ?? 100),
});

/** One note clip, two bars of `riff` unless a test states its bars. */
export const noteClipOf = (notes: readonly Note[], bars = 2): NoteClip => ({
  kind: 'note',
  id: idOf('riff'),
  bars: unwrap(parseBarCount(bars)),
  notes,
});

/** A note as plain numbers, so an expectation reads as music, not brands. */
export const plainNote = (
  note: Note,
): {
  readonly pitch: number;
  readonly start: number;
  readonly duration: number;
  readonly velocity: number;
} => ({
  pitch: note.pitch,
  start: note.start,
  duration: note.duration,
  velocity: note.velocity,
});
