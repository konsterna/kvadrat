import type { TimeSignature } from '@kvadrat/domain/music';
import type { DurationTicks, Pitch, Tick, Velocity } from '@kvadrat/domain/primitives';
import { isPitch, ZERO_TICK } from '@kvadrat/domain/primitives';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import { pipe } from 'fp-ts/lib/function.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import { clipLengthTicks, tickOfProven } from '../arrange/geometry';
import type { NoteEdit, NoteEditError } from './editing';
import { addNote, deleteSelectedNotes } from './editing';
import type { NoteClip } from './geometry';
import { noteIndexOfProven, selectionOf } from './geometry';

/**
 * The computer keyboard as an instrument, purely: physical keys to
 * pitches over two rows, octave shift, and step input as a small state
 * machine over the editing module. No DOM events here - a component
 * states a `KeyboardEvent.code` and gets a pitch or an absence, and
 * states a step action and gets the edit and the state after it.
 *
 * Keys are physical codes, never characters. `KeyZ` is the key right
 * of the left shift whatever letter a layout prints on it, so the rows
 * keep their shape on QWERTY, JIS, AZERTY, and the rest, and a screen
 * legend that wants printed letters reads them from the platform
 * rather than this module guessing a layout. The price is stated
 * plainly: on a layout where those positions print other letters, the
 * shape is right and the letters in any fixed help text would not be.
 *
 * Audition sound is not here and does not exist in the player yet: the
 * worklet protocol carries plans and transport commands only, with no
 * one-shot note. This module states which pitch a key means; making it
 * sound is an engine and player slice, and no screen should fake it by
 * editing the project it is playing.
 */

declare const keyboardOctaveBrand: unique symbol;

/**
 * The octave the lower row's C stands in, 0 to 8, so its base pitch
 * runs C0 to C8 inside the domain range. At the top octaves the upper
 * keys run out of domain and state no pitch, rather than the octave
 * stopping where the whole keyboard still fits and the highest notes
 * becoming unreachable by key.
 */
export type KeyboardOctave = number & { readonly [keyboardOctaveBrand]: 'KeyboardOctave' };

/** Why a number is not a keyboard octave, carrying it as written. */
export type KeyboardOctaveError = {
  readonly kind: 'invalid-keyboard-octave';
  readonly value: number;
};

/** Type predicate carrying the {@link KeyboardOctave} brand without an assertion. */
const isKeyboardOctave = (value: number): value is KeyboardOctave =>
  Number.isSafeInteger(value) && value >= 0 && value <= 8;

/** Parses untrusted input into a {@link KeyboardOctave}. */
export const parseKeyboardOctave = (
  value: number,
): Either<KeyboardOctaveError, KeyboardOctave> =>
  isKeyboardOctave(value) ? E.right(value) : E.left({ kind: 'invalid-keyboard-octave', value });

/**
 * Brands an octave a clamp here has already proven. Reaching the throw
 * is a programmer bug.
 */
const octaveOfProven = (value: number): KeyboardOctave => {
  if (!isKeyboardOctave(value)) {
    throw new Error(`Proven keyboard octave was not an octave: ${String(value)}`);
  }
  return value;
};

/**
 * The octave a clip opens in: the lower row from C3, the upper from
 * middle C, which is where a chiptune lead mostly lives.
 */
export const DEFAULT_KEYBOARD_OCTAVE: KeyboardOctave = octaveOfProven(3);

/** One octave up or down, standing still at C0 and C8. */
export const shiftKeyboardOctave = (
  octave: KeyboardOctave,
  direction: 'up' | 'down',
): KeyboardOctave =>
  octaveOfProven(Math.min(Math.max(octave + (direction === 'up' ? 1 : -1), 0), 8));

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

/** The C the lower row starts on, in the stated octave. */
export const keyboardBasePitch = (octave: KeyboardOctave): Pitch =>
  pitchOfProven(12 * (octave + 1));

/**
 * One physical key of the instrument: its `KeyboardEvent.code`, its
 * row, and its semitones over the lower row's C. The rows overlap by
 * five semitones where the lower row's top meets the upper row's
 * bottom, as two hands on one keyboard do.
 */
export type ComputerKey = {
  readonly code: string;
  readonly row: 'lower' | 'upper';
  readonly semitonesFromBaseC: number;
};

/**
 * One row from its codes in chromatic order: white keys and the black
 * keys between them interleaved as the semitones run, so the table
 * reads as music and a missing key is a hole a reader can see.
 */
const rowOf = (
  row: 'lower' | 'upper',
  firstSemitone: number,
  codes: readonly string[],
): readonly ComputerKey[] =>
  codes.map((code, index) => ({ code, row, semitonesFromBaseC: firstSemitone + index }));

/**
 * The whole instrument: the lower row from the key right of the left
 * shift through the slash key, black keys on the letter row over them,
 * and the upper row an octave over it from the Q position, black keys
 * on the digits. Seventeen keys a row, C to the E over the next C.
 * Octave shift keys are deliberately not stated here: the usual
 * candidates are notes in this layout or print differently by layout,
 * so the screen chooses its shortcut and states it beside its buttons.
 */
export const COMPUTER_KEYBOARD_KEYS: readonly ComputerKey[] = [
  ...rowOf('lower', 0, [
    'KeyZ',
    'KeyS',
    'KeyX',
    'KeyD',
    'KeyC',
    'KeyV',
    'KeyG',
    'KeyB',
    'KeyH',
    'KeyN',
    'KeyJ',
    'KeyM',
    'Comma',
    'KeyL',
    'Period',
    'Semicolon',
    'Slash',
  ]),
  ...rowOf('upper', 12, [
    'KeyQ',
    'Digit2',
    'KeyW',
    'Digit3',
    'KeyE',
    'KeyR',
    'Digit5',
    'KeyT',
    'Digit6',
    'KeyY',
    'Digit7',
    'KeyU',
    'KeyI',
    'Digit9',
    'KeyO',
    'Digit0',
    'KeyP',
  ]),
];

/**
 * The pitch a physical key code states in an octave, absent for a key
 * the instrument does not use - transport and shortcut keys pass
 * through untouched - and for a key whose pitch stands past the domain
 * range at the top octaves.
 */
export const pitchForKeyCode = (code: string, octave: KeyboardOctave): Option<Pitch> =>
  pipe(
    O.fromNullable(COMPUTER_KEYBOARD_KEYS.find((key) => key.code === code)),
    O.chain((key) => {
      const pitch = keyboardBasePitch(octave) + key.semitonesFromBaseC;
      return isPitch(pitch) ? O.some(pitch) : O.none;
    }),
  );

/**
 * Step input where it stands: the clip tick the next note writes at,
 * the duration one step writes and advances, its velocity, and the
 * keyboard octave. View state whole - none of it enters a project
 * file, and undo never moves the cursor.
 */
export type StepInputState = {
  readonly cursorTick: Tick;
  readonly duration: DurationTicks;
  readonly velocity: Velocity;
  readonly octave: KeyboardOctave;
};

/** Step input at the clip start, in the default octave, at a stated step. */
export const initialStepInput = (duration: DurationTicks, velocity: Velocity): StepInputState => ({
  cursorTick: ZERO_TICK,
  duration,
  velocity,
  octave: DEFAULT_KEYBOARD_OCTAVE,
});

/** The same step input an octave up or down, cursor standing. */
export const stepInputWithOctaveShift = (
  state: StepInputState,
  direction: 'up' | 'down',
): StepInputState => ({ ...state, octave: shiftKeyboardOctave(state.octave, direction) });

/**
 * The cursor stated at a tick - a click in the roll, usually - held to
 * the clip, its end included: standing at the end is a place, and a
 * note written there is the editing module's refusal to make.
 */
export const stepInputCursorAt = (
  signature: TimeSignature,
  clip: NoteClip,
  state: StepInputState,
  tick: Tick,
): StepInputState => ({
  ...state,
  cursorTick: tickOfProven(Math.min(tick, clipLengthTicks(signature, clip))),
});

/** The cursor one step later, held at the clip end. */
const advanced = (
  signature: TimeSignature,
  clip: NoteClip,
  state: StepInputState,
): StepInputState => ({
  ...state,
  cursorTick: tickOfProven(
    Math.min(state.cursorTick + state.duration, clipLengthTicks(signature, clip)),
  ),
});

/** What writing one step made: the edit to dispatch and the state after it. */
export type StepInputEdit = { readonly edit: NoteEdit; readonly state: StepInputState };

/**
 * Writes one note at the cursor - the step's duration and velocity,
 * held inside the clip by the editing module - and advances one step.
 * One note a step in version 1: a chord is a step back and another
 * note, which the domain's overlapping notes allow, and held-key chord
 * capture with release-to-advance is a later gesture to design with
 * its screen. A cursor at the clip end refuses by the editing module's
 * name, and the state is the caller's, untouched.
 */
export const stepInputNote = (
  signature: TimeSignature,
  clip: NoteClip,
  state: StepInputState,
  pitch: Pitch,
): Either<NoteEditError, StepInputEdit> =>
  pipe(
    addNote(signature, clip, {
      pitch,
      start: state.cursorTick,
      duration: state.duration,
      velocity: state.velocity,
    }),
    E.map((edit) => ({ edit, state: advanced(signature, clip, state) })),
  );

/** One step of silence: the cursor advances, nothing is written or undone. */
export const stepInputRest = (
  signature: TimeSignature,
  clip: NoteClip,
  state: StepInputState,
): StepInputState => advanced(signature, clip, state);

/** The cursor one step earlier, held at the clip start, nothing deleted. */
export const stepInputBack = (state: StepInputState): StepInputState => ({
  ...state,
  cursorTick: tickOfProven(Math.max(0, state.cursorTick - state.duration)),
});

/**
 * What deleting the step before the cursor made: the state standing
 * where that step was, and the edit where notes actually went. An
 * empty step states no edit, so backspace over a rest never puts a
 * command that changed nothing into the undo history.
 */
export type StepInputDeletion = {
  readonly state: StepInputState;
  readonly edit: Option<NoteEdit>;
};

/**
 * Backspace: the cursor steps back and every note starting in the step
 * it lands on is deleted as one command, a chord written there
 * included. The step is the current duration's window, stated plainly:
 * change the duration mid-line and backspace judges the new window,
 * not the one each note was written with, because the state keeps no
 * history of its own - undo is the history. Notes starting elsewhere
 * and sounding through the step stand.
 */
export const stepInputDeleteBefore = (
  clip: NoteClip,
  state: StepInputState,
): StepInputDeletion => {
  const back = stepInputBack(state);
  const inStep = selectionOf(
    clip.notes.flatMap((note, index) =>
      note.start >= back.cursorTick && note.start < state.cursorTick
        ? [noteIndexOfProven(index)]
        : [],
    ),
  );
  const deleted = deleteSelectedNotes(clip, inStep);
  return {
    state: back,
    edit: state.cursorTick === 0 || E.isLeft(deleted) ? O.none : O.some(deleted.right),
  };
};
