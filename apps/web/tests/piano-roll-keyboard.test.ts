import * as fc from 'fast-check';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import {
  COMPUTER_KEYBOARD_KEYS,
  DEFAULT_KEYBOARD_OCTAVE,
  initialStepInput,
  keyboardBasePitch,
  parseKeyboardOctave,
  pitchForKeyCode,
  shiftKeyboardOctave,
  stepInputBack,
  stepInputCursorAt,
  stepInputDeleteBefore,
  stepInputNote,
  stepInputRest,
  stepInputWithOctaveShift,
} from '../src/piano-roll/keyboard';
import type { StepInputState } from '../src/piano-roll/keyboard';
import type { NoteClip } from '../src/piano-roll/geometry';
import { durationOf, FOUR_FOUR, tickOf, unwrap } from './arrange-fixtures';
import { noteClipOf, noteOf, pitchOf, plainNote, velocityOf } from './piano-roll-fixtures';

/** One keyboard octave, through the parser. */
const octaveOf = (value: number) => unwrap(parseKeyboardOctave(value));

describe('computer keyboard mapping', () => {
  it('plays two rows of physical keys, the upper an octave over the lower', () => {
    expect(DEFAULT_KEYBOARD_OCTAVE).toBe(3);
    expect(keyboardBasePitch(DEFAULT_KEYBOARD_OCTAVE)).toBe(48);
    // Lower row from C3: white keys on the letter row, black above them.
    expect(pitchForKeyCode('KeyZ', DEFAULT_KEYBOARD_OCTAVE)).toEqual(O.some(48));
    expect(pitchForKeyCode('KeyS', DEFAULT_KEYBOARD_OCTAVE)).toEqual(O.some(49));
    expect(pitchForKeyCode('KeyX', DEFAULT_KEYBOARD_OCTAVE)).toEqual(O.some(50));
    expect(pitchForKeyCode('KeyC', DEFAULT_KEYBOARD_OCTAVE)).toEqual(O.some(52));
    expect(pitchForKeyCode('KeyV', DEFAULT_KEYBOARD_OCTAVE)).toEqual(O.some(53));
    expect(pitchForKeyCode('KeyM', DEFAULT_KEYBOARD_OCTAVE)).toEqual(O.some(59));
    expect(pitchForKeyCode('Comma', DEFAULT_KEYBOARD_OCTAVE)).toEqual(O.some(60));
    expect(pitchForKeyCode('Slash', DEFAULT_KEYBOARD_OCTAVE)).toEqual(O.some(64));
    // Upper row from middle C, digits for the black keys.
    expect(pitchForKeyCode('KeyQ', DEFAULT_KEYBOARD_OCTAVE)).toEqual(O.some(60));
    expect(pitchForKeyCode('Digit2', DEFAULT_KEYBOARD_OCTAVE)).toEqual(O.some(61));
    expect(pitchForKeyCode('KeyE', DEFAULT_KEYBOARD_OCTAVE)).toEqual(O.some(64));
    expect(pitchForKeyCode('KeyU', DEFAULT_KEYBOARD_OCTAVE)).toEqual(O.some(71));
    expect(pitchForKeyCode('KeyI', DEFAULT_KEYBOARD_OCTAVE)).toEqual(O.some(72));
    expect(pitchForKeyCode('KeyP', DEFAULT_KEYBOARD_OCTAVE)).toEqual(O.some(76));
  });

  it('states every key once, in rows, for a legend to draw', () => {
    expect(COMPUTER_KEYBOARD_KEYS).toHaveLength(34);
    expect(new Set(COMPUTER_KEYBOARD_KEYS.map((key) => key.code)).size).toBe(34);
    expect(COMPUTER_KEYBOARD_KEYS.filter((key) => key.row === 'lower')).toHaveLength(17);
    expect(COMPUTER_KEYBOARD_KEYS.filter((key) => key.row === 'upper')).toHaveLength(17);
    expect(COMPUTER_KEYBOARD_KEYS[0]).toEqual({
      code: 'KeyZ',
      row: 'lower',
      semitonesFromBaseC: 0,
    });
  });

  it('leaves unmapped keys and pitches past the domain absent', () => {
    expect(pitchForKeyCode('Space', DEFAULT_KEYBOARD_OCTAVE)).toEqual(O.none);
    expect(pitchForKeyCode('Digit1', DEFAULT_KEYBOARD_OCTAVE)).toEqual(O.none);
    expect(pitchForKeyCode('KeyA', DEFAULT_KEYBOARD_OCTAVE)).toEqual(O.none);
    // At the top octave the lower row runs out of domain partway: B8
    // stands, the C after it does not, and no key invents a pitch.
    expect(pitchForKeyCode('KeyZ', octaveOf(8))).toEqual(O.some(108));
    expect(pitchForKeyCode('KeyM', octaveOf(8))).toEqual(O.some(119));
    expect(pitchForKeyCode('Comma', octaveOf(8))).toEqual(O.none);
    expect(pitchForKeyCode('KeyQ', octaveOf(8))).toEqual(O.none);
    expect(pitchForKeyCode('KeyZ', octaveOf(0))).toEqual(O.some(12));
  });

  it('parses and shifts octaves between C0 and C8, standing still at the ends', () => {
    expect(parseKeyboardOctave(9)).toEqual(E.left({ kind: 'invalid-keyboard-octave', value: 9 }));
    expect(parseKeyboardOctave(2.5)).toEqual(
      E.left({ kind: 'invalid-keyboard-octave', value: 2.5 }),
    );
    expect(shiftKeyboardOctave(DEFAULT_KEYBOARD_OCTAVE, 'up')).toBe(4);
    expect(shiftKeyboardOctave(DEFAULT_KEYBOARD_OCTAVE, 'down')).toBe(2);
    expect(shiftKeyboardOctave(octaveOf(8), 'up')).toBe(8);
    expect(shiftKeyboardOctave(octaveOf(0), 'down')).toBe(0);
    expect(keyboardBasePitch(octaveOf(0))).toBe(12);
    expect(keyboardBasePitch(octaveOf(8))).toBe(108);
  });

  it(
    'never states a pitch outside the domain, at any octave or key',
    async () => {
      await fc.assert(
        fc.property(
          fc.integer({ min: 0, max: 8 }),
          fc.constantFrom(...COMPUTER_KEYBOARD_KEYS),
          (octave, key) => {
            const pitch = pitchForKeyCode(key.code, octaveOf(octave));
            if (O.isSome(pitch)) {
              expect(pitch.value).toBe(
                keyboardBasePitch(octaveOf(octave)) + key.semitonesFromBaseC,
              );
              expect(pitch.value).toBeGreaterThanOrEqual(12);
              expect(pitch.value).toBeLessThanOrEqual(119);
            } else {
              expect(keyboardBasePitch(octaveOf(octave)) + key.semitonesFromBaseC).toBeGreaterThan(
                119,
              );
            }
          },
        ),
        { seed: 20261231, numRuns: 300 },
      );
    },
    30_000,
  );
});

describe('step input', () => {
  /** A fresh step input: sixteenths at velocity 100 from the clip start. */
  const fresh = initialStepInput(durationOf(120), velocityOf(100));

  it('starts at the clip start in the default octave', () => {
    expect(fresh).toEqual({
      cursorTick: 0,
      duration: 120,
      velocity: 100,
      octave: DEFAULT_KEYBOARD_OCTAVE,
    });
    expect(stepInputWithOctaveShift(fresh, 'up').octave).toBe(4);
  });

  it('writes a note at the cursor as one command and advances one step', () => {
    const clip = noteClipOf([]);
    const first = unwrap(stepInputNote(FOUR_FOUR, clip, fresh, pitchOf(60)));
    expect(first.edit.clip.notes.map(plainNote)).toEqual([
      { pitch: 60, start: 0, duration: 120, velocity: 100 },
    ]);
    expect(first.edit.command.kind).toBe('replace-clip');
    expect(first.state.cursorTick).toBe(120);
    const second = unwrap(stepInputNote(FOUR_FOUR, first.edit.clip, first.state, pitchOf(64)));
    expect(second.edit.clip.notes.map((note) => note.start)).toEqual([0, 120]);
    expect(second.state.cursorTick).toBe(240);
  });

  it('rests and steps back without writing, held inside the clip', () => {
    const clip = noteClipOf([], 1);
    expect(stepInputRest(FOUR_FOUR, clip, fresh).cursorTick).toBe(120);
    expect(stepInputBack(fresh).cursorTick).toBe(0);
    const late = stepInputCursorAt(FOUR_FOUR, clip, fresh, tickOf(1900));
    expect(late.cursorTick).toBe(1900);
    expect(stepInputRest(FOUR_FOUR, clip, late).cursorTick).toBe(1920);
    expect(stepInputCursorAt(FOUR_FOUR, clip, fresh, tickOf(99_999)).cursorTick).toBe(1920);
    expect(stepInputBack(late).cursorTick).toBe(1780);
  });

  it('holds the last note inside the clip and refuses a note at the end', () => {
    const clip = noteClipOf([], 1);
    const late = stepInputCursorAt(FOUR_FOUR, clip, fresh, tickOf(1860));
    const written = unwrap(stepInputNote(FOUR_FOUR, clip, late, pitchOf(60)));
    expect(written.edit.clip.notes[0]?.duration).toBe(60);
    expect(written.state.cursorTick).toBe(1920);
    expect(stepInputNote(FOUR_FOUR, written.edit.clip, written.state, pitchOf(60))).toEqual(
      E.left({ kind: 'note-outside-clip', start: 1920, clipLength: 1920 }),
    );
  });

  it('deletes the step before the cursor and stands where it was', () => {
    const clip = noteClipOf([
      noteOf({ start: 0 }),
      noteOf({ pitch: 64, start: 120 }),
      noteOf({ pitch: 67, start: 120 }),
      noteOf({ pitch: 72, start: 480 }),
    ]);
    const state = stepInputCursorAt(FOUR_FOUR, clip, fresh, tickOf(240));
    const deleted = stepInputDeleteBefore(clip, state);
    expect(deleted.state.cursorTick).toBe(120);
    expect(O.isSome(deleted.edit)).toBe(true);
    if (O.isSome(deleted.edit)) {
      // Both notes of the chord at 120 go; the note at 480 was never in the step.
      expect(deleted.edit.value.clip.notes.map((note) => note.start)).toEqual([0, 480]);
    }
    // An empty step deletes nothing and states no command to undo.
    const empty = stepInputDeleteBefore(clip, {
      ...fresh,
      cursorTick: tickOf(360),
    });
    expect(empty.state.cursorTick).toBe(240);
    expect(empty.edit).toEqual(O.none);
    expect(stepInputDeleteBefore(clip, fresh)).toEqual({ state: fresh, edit: O.none });
  });

  it(
    'keeps any sequence of steps inside the clip, cursor included',
    async () => {
      await fc.assert(
        fc.property(
          fc.array(
            fc.oneof(
              fc.record({
                kind: fc.constant('note' as const),
                pitch: fc.integer({ min: 12, max: 119 }),
              }),
              fc.record({ kind: fc.constant('rest' as const) }),
              fc.record({ kind: fc.constant('back' as const) }),
              fc.record({ kind: fc.constant('delete' as const) }),
            ),
            { maxLength: 60 },
          ),
          fc.constantFrom(60, 120, 240, 480),
          (actions, step) => {
            /** One folded sequence: the clip so far and the step state. */
            type Folded = { readonly clip: NoteClip; readonly state: StepInputState };
            const done = actions.reduce<Folded>(
              (folded, action) => {
                switch (action.kind) {
                  case 'note': {
                    const written = stepInputNote(
                      FOUR_FOUR,
                      folded.clip,
                      folded.state,
                      pitchOf(action.pitch),
                    );
                    return E.isRight(written)
                      ? { clip: written.right.edit.clip, state: written.right.state }
                      : folded;
                  }
                  case 'rest':
                    return {
                      ...folded,
                      state: stepInputRest(FOUR_FOUR, folded.clip, folded.state),
                    };
                  case 'back':
                    return { ...folded, state: stepInputBack(folded.state) };
                  case 'delete': {
                    const deleted = stepInputDeleteBefore(folded.clip, folded.state);
                    return {
                      clip: O.isSome(deleted.edit) ? deleted.edit.value.clip : folded.clip,
                      state: deleted.state,
                    };
                  }
                }
              },
              {
                clip: noteClipOf([], 2),
                state: initialStepInput(durationOf(step), velocityOf(100)),
              },
            );
            expect(done.state.cursorTick).toBeLessThanOrEqual(3840);
            done.clip.notes.forEach((note) => {
              expect(note.start + note.duration).toBeLessThanOrEqual(3840);
              expect(note.duration).toBeGreaterThan(0);
            });
          },
        ),
        { seed: 20261232, numRuns: 200 },
      );
    },
    30_000,
  );
});
