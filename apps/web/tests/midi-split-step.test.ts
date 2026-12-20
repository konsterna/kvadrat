import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import type { MidiStepState, SplitPoints } from '../src/midi/split-step';
import {
  applyMidiStepNoteOff,
  applyMidiStepNoteOn,
  commitStepChord,
  DEFAULT_COMPRESSED_SPLITS,
  DEFAULT_SPLIT_POINTS,
  durationTicksOf,
  initialMidiStep,
  keyFunctionOf,
  keyMapOf,
  labelOfKeyFunction,
  normalizedSplitPoints,
  tieStepNotes,
} from '../src/midi/split-step';
import { durationOf, FOUR_FOUR, tickOf } from './arrange-fixtures';
import { noteClipOf, noteOf, pitchOf, plainNote, velocityOf } from './piano-roll-fixtures';

/** One note on in the full split, at a touch velocity the split ignores. */
const on = (state: MidiStepState, note: number, splits: SplitPoints = DEFAULT_SPLIT_POINTS) =>
  applyMidiStepNoteOn(state, 'split', splits, note, velocityOf(77));

/** One note off in the full split. */
const off = (state: MidiStepState, note: number) =>
  applyMidiStepNoteOff(state, 'split', DEFAULT_SPLIT_POINTS, note);

describe('note values', () => {
  it('states whole to thirty-second at PPQ 480, dotted and triplet exact', () => {
    expect(durationTicksOf('whole', 'plain')).toBe(1920);
    expect(durationTicksOf('half', 'plain')).toBe(960);
    expect(durationTicksOf('quarter', 'plain')).toBe(480);
    expect(durationTicksOf('eighth', 'plain')).toBe(240);
    expect(durationTicksOf('sixteenth', 'plain')).toBe(120);
    expect(durationTicksOf('thirty-second', 'plain')).toBe(60);
    expect(durationTicksOf('quarter', 'dotted')).toBe(720);
    expect(durationTicksOf('eighth', 'triplet')).toBe(160);
    expect(durationTicksOf('thirty-second', 'triplet')).toBe(40);
    expect(durationTicksOf('whole', 'dotted')).toBe(2880);
  });
});

describe('the full split keyboard', () => {
  it('puts twelve functions, a velocity octave, then pitch', () => {
    expect(DEFAULT_SPLIT_POINTS).toEqual({ low: 48, high: 60 });
    expect(keyFunctionOf('split', DEFAULT_SPLIT_POINTS, 35)).toEqual({ kind: 'unassigned' });
    expect(keyFunctionOf('split', DEFAULT_SPLIT_POINTS, 36)).toEqual({
      kind: 'duration',
      value: 'whole',
    });
    expect(keyFunctionOf('split', DEFAULT_SPLIT_POINTS, 41)).toEqual({
      kind: 'duration',
      value: 'thirty-second',
    });
    expect(keyFunctionOf('split', DEFAULT_SPLIT_POINTS, 42)).toEqual({ kind: 'dot' });
    expect(keyFunctionOf('split', DEFAULT_SPLIT_POINTS, 43)).toEqual({ kind: 'triplet' });
    expect(keyFunctionOf('split', DEFAULT_SPLIT_POINTS, 44)).toEqual({ kind: 'rest' });
    expect(keyFunctionOf('split', DEFAULT_SPLIT_POINTS, 45)).toEqual({ kind: 'tie' });
    expect(keyFunctionOf('split', DEFAULT_SPLIT_POINTS, 46)).toEqual({ kind: 'back' });
    expect(keyFunctionOf('split', DEFAULT_SPLIT_POINTS, 47)).toEqual({ kind: 'erase' });
    expect(keyFunctionOf('split', DEFAULT_SPLIT_POINTS, 48)).toEqual({
      kind: 'velocity',
      velocity: 24,
    });
    expect(keyFunctionOf('split', DEFAULT_SPLIT_POINTS, 59)).toEqual({
      kind: 'velocity',
      velocity: 127,
    });
    expect(keyFunctionOf('split', DEFAULT_SPLIT_POINTS, 60)).toEqual({ kind: 'pitch', pitch: 60 });
    expect(keyFunctionOf('split', DEFAULT_SPLIT_POINTS, 120)).toEqual({ kind: 'unassigned' });
  });

  it('moves the function octave with a dragged split point', () => {
    const splits = normalizedSplitPoints('split', 41, 53);
    expect(splits).toEqual({ low: 41, high: 53 });
    expect(keyFunctionOf('split', splits, 29)).toEqual({ kind: 'duration', value: 'whole' });
    expect(keyFunctionOf('split', splits, 53)).toEqual({ kind: 'pitch', pitch: 53 });
  });

  it('holds split points inside a playable keyboard, in order', () => {
    expect(normalizedSplitPoints('split', 0, 127)).toEqual({ low: 24, high: 96 });
    expect(normalizedSplitPoints('split', 70, 60)).toEqual({ low: 70, high: 74 });
    expect(normalizedSplitPoints('split', 48.6, 60.2)).toEqual({ low: 49, high: 60 });
    expect(normalizedSplitPoints('compressed', 0, 0)).toEqual({ low: 24, high: 27 });
  });

  it('a function key sets the duration and sounds nothing', () => {
    const done = on(initialMidiStep(), 38);
    expect(done.state.value).toBe('quarter');
    expect(done.state.modifier).toBe('plain');
    expect(done.effect).toEqual({ kind: 'none' });
    expect(done.audition).toEqual(O.none);
    const dotted = on(done.state, 42);
    expect(dotted.state.modifier).toBe('dotted');
    expect(on(dotted.state, 42).state.modifier).toBe('plain');
    expect(on(dotted.state, 43).state.modifier).toBe('triplet');
    // A new duration starts plain, never carrying a stale dot.
    expect(on(dotted.state, 40).state).toMatchObject({ value: 'sixteenth', modifier: 'plain' });
  });

  it('a velocity key sets the level the next pitch writes at, touch ignored', () => {
    const loud = on(initialMidiStep(), 59).state;
    expect(loud.velocity).toBe(127);
    const pressed = on(loud, 64);
    expect(pressed.audition).toEqual(O.some({ pitch: 64, velocity: 127 }));
  });

  it('gathers a chord until every pitch key is released, then commits once', () => {
    const first = on(initialMidiStep(), 60);
    expect(first.effect).toEqual({ kind: 'none' });
    const second = on(first.state, 64);
    const third = on(second.state, 67);
    const oneUp = off(third.state, 64);
    expect(oneUp.effect).toEqual({ kind: 'none' });
    const twoUp = off(oneUp.state, 60);
    expect(twoUp.effect).toEqual({ kind: 'none' });
    const done = off(twoUp.state, 67);
    expect(done.effect).toEqual({
      kind: 'commit',
      notes: [
        { pitch: 60, velocity: 100 },
        { pitch: 64, velocity: 100 },
        { pitch: 67, velocity: 100 },
      ],
      duration: 120,
    });
    expect(done.state.gathered).toEqual([]);
    // A release with nothing gathered commits nothing.
    expect(off(done.state, 60).effect).toEqual({ kind: 'none' });
  });

  it('a pitch pressed twice in one chord stands once', () => {
    const state = on(on(initialMidiStep(), 60).state, 60).state;
    const done = off(state, 60);
    expect(done.effect).toMatchObject({ kind: 'commit', notes: [{ pitch: 60, velocity: 100 }] });
  });

  it('rest, tie, back, and erase state their effect at the current duration', () => {
    const quarter = on(initialMidiStep(), 38).state;
    expect(on(quarter, 44).effect).toEqual({ kind: 'rest', duration: 480 });
    expect(on(quarter, 45).effect).toEqual({ kind: 'tie', duration: 480 });
    expect(on(quarter, 46).effect).toEqual({ kind: 'back', duration: 480 });
    expect(on(quarter, 47).effect).toEqual({ kind: 'erase', duration: 480 });
    expect(on(quarter, 20).effect).toEqual({ kind: 'none' });
  });
});

describe('the compressed twenty-five key layout', () => {
  it('fits nine functions, three velocities, and C to C in twenty-five keys', () => {
    expect(DEFAULT_COMPRESSED_SPLITS).toEqual({ low: 57, high: 60 });
    const map = keyMapOf('compressed', DEFAULT_COMPRESSED_SPLITS, 48, 72);
    expect(map).toHaveLength(25);
    expect(map.filter((key) => key.zone === 'function')).toHaveLength(9);
    expect(map.filter((key) => key.zone === 'velocity')).toHaveLength(3);
    expect(map.filter((key) => key.zone === 'pitch')).toHaveLength(13);
    expect(keyFunctionOf('compressed', DEFAULT_COMPRESSED_SPLITS, 48)).toEqual({
      kind: 'duration',
      value: 'whole',
    });
    expect(keyFunctionOf('compressed', DEFAULT_COMPRESSED_SPLITS, 60)).toEqual({
      kind: 'pitch',
      pitch: 60,
    });
  });

  it('one modifier key cycles plain, dotted, triplet', () => {
    /** One modifier press. */
    const press = (state: MidiStepState) =>
      applyMidiStepNoteOn(state, 'compressed', DEFAULT_COMPRESSED_SPLITS, 54, velocityOf(90))
        .state;
    expect(press(initialMidiStep()).modifier).toBe('dotted');
    expect(press(press(initialMidiStep())).modifier).toBe('triplet');
    expect(press(press(press(initialMidiStep()))).modifier).toBe('plain');
  });
});

describe('the regular layout', () => {
  it('every key is its pitch at the touch velocity, chords gathered alike', () => {
    expect(keyFunctionOf('regular', DEFAULT_SPLIT_POINTS, 36)).toEqual({
      kind: 'pitch',
      pitch: 36,
    });
    const pressed = applyMidiStepNoteOn(
      initialMidiStep(),
      'regular',
      DEFAULT_SPLIT_POINTS,
      60,
      velocityOf(55),
    );
    expect(pressed.audition).toEqual(O.some({ pitch: 60, velocity: 55 }));
    const done = applyMidiStepNoteOff(pressed.state, 'regular', DEFAULT_SPLIT_POINTS, 60);
    expect(done.effect).toMatchObject({ kind: 'commit', notes: [{ pitch: 60, velocity: 55 }] });
  });
});

describe('the key map a screen draws', () => {
  it('labels every assigned key and zones it', () => {
    const map = keyMapOf('split', DEFAULT_SPLIT_POINTS, 36, 72);
    expect(map.find((key) => key.note === 36)).toMatchObject({ zone: 'function', label: '1' });
    expect(map.find((key) => key.note === 40)).toMatchObject({ label: '1/16' });
    expect(map.find((key) => key.note === 42)).toMatchObject({ label: 'Dot' });
    expect(map.find((key) => key.note === 47)).toMatchObject({ label: 'Erase' });
    expect(map.find((key) => key.note === 48)).toMatchObject({ zone: 'velocity', label: '24' });
    expect(map.find((key) => key.note === 60)).toMatchObject({ zone: 'pitch', label: 'C4' });
    expect(labelOfKeyFunction({ kind: 'unassigned' })).toBe('');
    expect(labelOfKeyFunction({ kind: 'modifier-cycle' })).toBe('Dot/3');
  });
});

describe('writing the chord', () => {
  it('writes every pitch as one command and advances one duration', () => {
    const clip = noteClipOf([], 2);
    const done = commitStepChord(
      FOUR_FOUR,
      clip,
      tickOf(480),
      [
        { pitch: pitchOf(60), velocity: velocityOf(100) },
        { pitch: pitchOf(64), velocity: velocityOf(90) },
      ],
      durationOf(240),
    );
    expect(E.isRight(done)).toBe(true);
    if (E.isRight(done)) {
      expect(done.right.edit.clip.notes.map(plainNote)).toEqual([
        { pitch: 60, start: 480, duration: 240, velocity: 100 },
        { pitch: 64, start: 480, duration: 240, velocity: 90 },
      ]);
      expect(done.right.cursorTick).toBe(720);
    }
  });

  it('refuses at the clip end by the editing module name, and clamps the cursor', () => {
    const clip = noteClipOf([], 1);
    expect(
      E.isLeft(
        commitStepChord(
          FOUR_FOUR,
          clip,
          tickOf(1920),
          [{ pitch: pitchOf(60), velocity: velocityOf(100) }],
          durationOf(120),
        ),
      ),
    ).toBe(true);
    const last = commitStepChord(
      FOUR_FOUR,
      clip,
      tickOf(1800),
      [{ pitch: pitchOf(60), velocity: velocityOf(100) }],
      durationOf(480),
    );
    expect(E.isRight(last) && last.right.cursorTick).toBe(1920);
  });

  it('a tie extends the notes ending at the cursor and advances', () => {
    const clip = noteClipOf(
      [noteOf({ pitch: 60, start: 0, duration: 480 }), noteOf({ pitch: 50, start: 0, duration: 120 })],
      2,
    );
    const tied = tieStepNotes(FOUR_FOUR, clip, tickOf(480), durationOf(240));
    expect(O.isSome(tied)).toBe(true);
    if (O.isSome(tied)) {
      expect(tied.value.edit.clip.notes.map(plainNote)).toEqual([
        { pitch: 60, start: 0, duration: 720, velocity: 100 },
        { pitch: 50, start: 0, duration: 120, velocity: 100 },
      ]);
      expect(tied.value.cursorTick).toBe(720);
    }
    expect(tieStepNotes(FOUR_FOUR, clip, tickOf(960), durationOf(240))).toEqual(O.none);
  });

  it('a tie never runs past the clip end', () => {
    const clip = noteClipOf([noteOf({ pitch: 60, start: 1440, duration: 240 })], 1);
    const tied = tieStepNotes(FOUR_FOUR, clip, tickOf(1680), durationOf(960));
    expect(O.isSome(tied) && tied.value.edit.clip.notes[0]?.duration).toBe(480);
    expect(O.isSome(tied) && tied.value.cursorTick).toBe(1920);
  });
});
