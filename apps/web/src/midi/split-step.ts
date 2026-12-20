import type { TimeSignature } from '@kvadrat/domain/music';
import type { DurationTicks, Pitch, Tick, Velocity } from '@kvadrat/domain/primitives';
import { isPitch, isVelocity, PPQ } from '@kvadrat/domain/primitives';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import { clipLengthTicks, durationOfProven, tickOfProven } from '../arrange/geometry';
import type { NoteEdit, NoteEditError } from '../piano-roll/editing';
import { addNote, replaceClipCommand } from '../piano-roll/editing';
import type { NoteClip } from '../piano-roll/geometry';
import { noteIndexOfProven, selectionOf } from '../piano-roll/geometry';
import { pitchLabel } from '../presets/panel';

/**
 * A MIDI keyboard split into an instrument for writing (ADR 0035):
 * the low register states the duration and the operations, the
 * middle states the velocity, and the high register is pitch. One
 * hand never leaves the keys to change a note value, which is the
 * whole point - step input on a plain keyboard is a pitch and then a
 * reach for the mouse, and this is a pitch and then the next pitch.
 *
 * A chord is gathered until every pitch key is released, then
 * committed once and the cursor advances once. A gather window on a
 * timer was weighed and refused: how long a hand needs to land three
 * keys is not a constant, a slow chord would write two steps, and a
 * timer in a pure machine is a clock somebody must fake in every
 * test. Release is the hand saying the chord is whole, the way
 * step input has always read it. The price, plainly: a single note
 * writes on its release, not its press, though it sounds on the
 * press like any key.
 *
 * The split ignores touch velocity on pitch keys, on purpose: the
 * middle register is the velocity, stated, repeatable, and the same
 * for every note of a chord. The regular layout is the opposite
 * reading whole - every key its pitch at the touch it was struck
 * with - for a keyboard played as a keyboard.
 */

/** How a MIDI keyboard stands: plain, split, or split for twenty-five keys. */
export type MidiLayout = 'regular' | 'split' | 'compressed';

/** The note values a function key states, whole to thirty-second. */
export type NoteValue = 'whole' | 'half' | 'quarter' | 'eighth' | 'sixteenth' | 'thirty-second';

/** Every note value, longest first, the order the keys and screens state. */
export const NOTE_VALUES: readonly NoteValue[] = [
  'whole',
  'half',
  'quarter',
  'eighth',
  'sixteenth',
  'thirty-second',
];

/** What stands on a note value: nothing, a dot, or a triplet. */
export type DurationModifier = 'plain' | 'dotted' | 'triplet';

/** One note value in ticks, plain, at the domain PPQ. */
const PLAIN_TICKS: Readonly<Record<NoteValue, number>> = {
  whole: PPQ * 4,
  half: PPQ * 2,
  quarter: PPQ,
  eighth: PPQ / 2,
  sixteenth: PPQ / 4,
  'thirty-second': PPQ / 8,
};

/**
 * A note value under its modifier, in ticks. PPQ 480 divides every
 * value here dotted and triplet alike, so a thirty-second triplet
 * is exactly 40 ticks and nothing rounds.
 */
export const durationTicksOf = (value: NoteValue, modifier: DurationModifier): DurationTicks =>
  durationOfProven(
    modifier === 'dotted'
      ? (PLAIN_TICKS[value] * 3) / 2
      : modifier === 'triplet'
        ? (PLAIN_TICKS[value] * 2) / 3
        : PLAIN_TICKS[value],
  );

/**
 * Where the registers divide, in MIDI note numbers: `low` is the
 * first velocity key, `high` the first pitch key. The function keys
 * stand immediately under `low`, so dragging a split point moves
 * the whole function octave with it and no key is ever stranded.
 */
export type SplitPoints = { readonly low: number; readonly high: number };

/** The full split as it opens: functions C2, velocity C3, pitch from middle C. */
export const DEFAULT_SPLIT_POINTS: SplitPoints = { low: 48, high: 60 };

/**
 * Twenty-five keys C to C: nine functions and three velocities under
 * middle C, the octave over it pitch whole.
 */
export const DEFAULT_COMPRESSED_SPLITS: SplitPoints = { low: 57, high: 60 };

/** A number held between two bounds. */
const clamped = (value: number, low: number, high: number): number =>
  Math.min(Math.max(Math.round(value), low), high);

/**
 * Split points a drag or a stored file stated, held to a keyboard
 * that can still be played: room for the functions under `low`, at
 * least a few velocity keys, and pitch starting where a hand can
 * reach an octave over it.
 */
export const normalizedSplitPoints = (
  layout: MidiLayout,
  low: number,
  high: number,
): SplitPoints => {
  const heldLow = clamped(Number.isFinite(low) ? low : 48, 24, 84);
  const fewest = layout === 'compressed' ? 3 : 4;
  return {
    low: heldLow,
    high: clamped(Number.isFinite(high) ? high : 60, heldLow + fewest, 96),
  };
};

/** What one key means, whole. */
export type KeyFunction =
  | { readonly kind: 'duration'; readonly value: NoteValue }
  | { readonly kind: 'dot' }
  | { readonly kind: 'triplet' }
  | { readonly kind: 'modifier-cycle' }
  | { readonly kind: 'rest' }
  | { readonly kind: 'tie' }
  | { readonly kind: 'back' }
  | { readonly kind: 'erase' }
  | { readonly kind: 'velocity'; readonly velocity: Velocity }
  | { readonly kind: 'pitch'; readonly pitch: Pitch }
  | { readonly kind: 'unassigned' };

/**
 * The function keys of a layout, low to high. The full split is one
 * octave exactly: six values, dot, triplet, rest, tie, back, erase.
 * Twenty-five keys cannot hold that and an octave of pitch, so the
 * compressed layout cycles the modifier on one key and leaves tie
 * and erase to the screen - stated here rather than discovered.
 */
export const functionKeysOf = (layout: MidiLayout): readonly KeyFunction[] => {
  const durations = NOTE_VALUES.map((value): KeyFunction => ({ kind: 'duration', value }));
  return layout === 'compressed'
    ? [...durations, { kind: 'modifier-cycle' }, { kind: 'rest' }, { kind: 'back' }]
    : [
        ...durations,
        { kind: 'dot' },
        { kind: 'triplet' },
        { kind: 'rest' },
        { kind: 'tie' },
        { kind: 'back' },
        { kind: 'erase' },
      ];
};

/** Brands a velocity a scale here has proven. A throw is a programmer bug. */
const velocityOfProven = (value: number): Velocity => {
  if (!isVelocity(value)) {
    throw new Error(`Proven velocity was not a velocity: ${String(value)}`);
  }
  return value;
};

/**
 * The level one velocity key states: 24 at the bottom of the
 * register to 127, the accent, at its top, spread over however many
 * keys the split points leave it.
 */
const velocityAt = (splits: SplitPoints, note: number): Velocity => {
  const keys = Math.max(1, splits.high - splits.low - 1);
  return velocityOfProven(Math.round(24 + ((note - splits.low) / keys) * (127 - 24)));
};

/** What one MIDI note number means under a layout and its split points. */
export const keyFunctionOf = (
  layout: MidiLayout,
  splits: SplitPoints,
  note: number,
): KeyFunction => {
  if (layout === 'regular') {
    return isPitch(note) ? { kind: 'pitch', pitch: note } : { kind: 'unassigned' };
  }
  if (note >= splits.high) {
    return isPitch(note) ? { kind: 'pitch', pitch: note } : { kind: 'unassigned' };
  }
  if (note >= splits.low) {
    return { kind: 'velocity', velocity: velocityAt(splits, note) };
  }
  const functions = functionKeysOf(layout);
  return functions[note - (splits.low - functions.length)] ?? { kind: 'unassigned' };
};

/** Which register a key stands in, for a screen to color. */
export type KeyZone = 'function' | 'velocity' | 'pitch' | 'unassigned';

/** The register of a function. */
const zoneOf = (fn: KeyFunction): KeyZone =>
  fn.kind === 'pitch'
    ? 'pitch'
    : fn.kind === 'velocity'
      ? 'velocity'
      : fn.kind === 'unassigned'
        ? 'unassigned'
        : 'function';

/** A note value as a key cap states it. */
const VALUE_LABELS: Readonly<Record<NoteValue, string>> = {
  whole: '1',
  half: '1/2',
  quarter: '1/4',
  eighth: '1/8',
  sixteenth: '1/16',
  'thirty-second': '1/32',
};

/** One note value in words a screen states. */
export const labelOfNoteValue = (value: NoteValue): string => VALUE_LABELS[value];

/** What a key cap says, short enough to stand on the key itself. */
export const labelOfKeyFunction = (fn: KeyFunction): string => {
  switch (fn.kind) {
    case 'duration':
      return VALUE_LABELS[fn.value];
    case 'dot':
      return 'Dot';
    case 'triplet':
      return '3';
    case 'modifier-cycle':
      return 'Dot/3';
    case 'rest':
      return 'Rest';
    case 'tie':
      return 'Tie';
    case 'back':
      return 'Back';
    case 'erase':
      return 'Erase';
    case 'velocity':
      return String(fn.velocity);
    case 'pitch':
      return pitchLabel(fn.pitch);
    case 'unassigned':
      return '';
  }
};

/** One key as a screen draws it: its note, meaning, register, and cap. */
export type MappedKey = {
  readonly note: number;
  readonly fn: KeyFunction;
  readonly zone: KeyZone;
  readonly label: string;
};

/** Every key of a stated span, mapped - the settings keyboard and the roll strip alike. */
export const keyMapOf = (
  layout: MidiLayout,
  splits: SplitPoints,
  first: number,
  last: number,
): readonly MappedKey[] =>
  Array.from({ length: Math.max(0, last - first + 1) }, (_, at) => first + at).map((note) => {
    const fn = keyFunctionOf(layout, splits, note);
    return { note, fn, zone: zoneOf(fn), label: labelOfKeyFunction(fn) };
  });

/** One pitch of a chord being gathered, at the velocity it will write. */
export type StepPitch = { readonly pitch: Pitch; readonly velocity: Velocity };

/**
 * MIDI step input where it stands: the value and modifier the next
 * step writes, the velocity the split states, the pitch keys down
 * now, and every pitch gathered since the first of them. The cursor
 * is the roll's own step cursor, not a second one here.
 */
export type MidiStepState = {
  readonly value: NoteValue;
  readonly modifier: DurationModifier;
  readonly velocity: Velocity;
  readonly held: readonly Pitch[];
  readonly gathered: readonly StepPitch[];
};

/** Step input as a clip opens it: sixteenths at velocity 100, nothing held. */
export const initialMidiStep = (): MidiStepState => ({
  value: 'sixteenth',
  modifier: 'plain',
  velocity: velocityOfProven(100),
  held: [],
  gathered: [],
});

/**
 * What a key asked the clip to do, at the duration standing when it
 * was pressed, so a screen never re-reads a state that has moved.
 */
export type MidiStepEffect =
  | { readonly kind: 'none' }
  | {
      readonly kind: 'commit';
      readonly notes: readonly StepPitch[];
      readonly duration: DurationTicks;
    }
  | { readonly kind: 'rest'; readonly duration: DurationTicks }
  | { readonly kind: 'tie'; readonly duration: DurationTicks }
  | { readonly kind: 'back'; readonly duration: DurationTicks }
  | { readonly kind: 'erase'; readonly duration: DurationTicks };

/** One key read: the state after it, its effect, and what should sound. */
export type MidiStepReading = {
  readonly state: MidiStepState;
  readonly effect: MidiStepEffect;
  readonly audition: Option<StepPitch>;
};

/** The modifier after one press of the compressed cycle key. */
const cycled = (modifier: DurationModifier): DurationModifier =>
  modifier === 'plain' ? 'dotted' : modifier === 'dotted' ? 'triplet' : 'plain';

/**
 * One note on read against the layout. A function or velocity key
 * restates the state and sounds nothing; a pitch key sounds at once
 * and joins the chord being gathered; an operation states its
 * effect. A new duration starts plain, because a dot left standing
 * from the last value writes lengths nobody asked for.
 */
export const applyMidiStepNoteOn = (
  state: MidiStepState,
  layout: MidiLayout,
  splits: SplitPoints,
  note: number,
  touch: Velocity,
): MidiStepReading => {
  const fn = keyFunctionOf(layout, splits, note);
  const duration = durationTicksOf(state.value, state.modifier);
  /** A state restated, nothing written and nothing sounded. */
  const quiet = (next: MidiStepState): MidiStepReading => ({
    state: next,
    effect: { kind: 'none' },
    audition: O.none,
  });
  switch (fn.kind) {
    case 'duration':
      return quiet({ ...state, value: fn.value, modifier: 'plain' });
    case 'dot':
      return quiet({ ...state, modifier: state.modifier === 'dotted' ? 'plain' : 'dotted' });
    case 'triplet':
      return quiet({ ...state, modifier: state.modifier === 'triplet' ? 'plain' : 'triplet' });
    case 'modifier-cycle':
      return quiet({ ...state, modifier: cycled(state.modifier) });
    case 'velocity':
      return quiet({ ...state, velocity: fn.velocity });
    case 'rest':
    case 'tie':
    case 'back':
    case 'erase':
      return { state, effect: { kind: fn.kind, duration }, audition: O.none };
    case 'pitch': {
      const struck: StepPitch = {
        pitch: fn.pitch,
        velocity: layout === 'regular' ? touch : state.velocity,
      };
      return {
        state: {
          ...state,
          held: state.held.includes(fn.pitch) ? state.held : [...state.held, fn.pitch],
          gathered: state.gathered.some((entry) => entry.pitch === fn.pitch)
            ? state.gathered
            : [...state.gathered, struck],
        },
        effect: { kind: 'none' },
        audition: O.some(struck),
      };
    }
    case 'unassigned':
      return quiet(state);
  }
};

/**
 * One note off: the key leaves the held set, and where that was the
 * last pitch key down, the gathered chord commits whole. A function
 * key released, or a release with nothing gathered, does nothing.
 */
export const applyMidiStepNoteOff = (
  state: MidiStepState,
  layout: MidiLayout,
  splits: SplitPoints,
  note: number,
): MidiStepReading => {
  const fn = keyFunctionOf(layout, splits, note);
  if (fn.kind !== 'pitch' || !state.held.includes(fn.pitch)) {
    return { state, effect: { kind: 'none' }, audition: O.none };
  }
  const held = state.held.filter((pitch) => pitch !== fn.pitch);
  return held.length === 0 && state.gathered.length > 0
    ? {
        state: { ...state, held, gathered: [] },
        effect: {
          kind: 'commit',
          notes: state.gathered,
          duration: durationTicksOf(state.value, state.modifier),
        },
        audition: O.none,
      }
    : { state: { ...state, held }, effect: { kind: 'none' }, audition: O.none };
};

/** One edit and the cursor after it, held at the clip end. */
export type StepWrite = { readonly edit: NoteEdit; readonly cursorTick: Tick };

/** The cursor one duration later, never past the clip. */
export const advancedCursor = (
  signature: TimeSignature,
  clip: NoteClip,
  cursor: Tick,
  duration: DurationTicks,
): Tick => tickOfProven(Math.min(cursor + duration, clipLengthTicks(signature, clip)));

/**
 * A gathered chord written at the cursor as one command - the
 * editing module adds each note to the clip the last one made, and
 * only the final clip is dispatched, so a chord is one undo step -
 * selected whole, the cursor one duration later. At the clip end it
 * is the editing module's refusal, by its name.
 */
export const commitStepChord = (
  signature: TimeSignature,
  clip: NoteClip,
  cursor: Tick,
  notes: readonly StepPitch[],
  duration: DurationTicks,
): Either<NoteEditError, StepWrite> => {
  const written = notes.reduce<Either<NoteEditError, NoteClip>>(
    (standing, note) =>
      E.isLeft(standing)
        ? standing
        : E.map(
            (edit: NoteEdit) => edit.clip,
          )(
            addNote(signature, standing.right, {
              pitch: note.pitch,
              start: cursor,
              duration,
              velocity: note.velocity,
            }),
          ),
    E.right(clip),
  );
  return E.map((next: NoteClip) => ({
    edit: {
      clip: next,
      selection: selectionOf(
        notes.map((_, at) => noteIndexOfProven(clip.notes.length + at)),
      ),
      command: replaceClipCommand(next),
    },
    cursorTick: advancedCursor(signature, clip, cursor, duration),
  }))(written);
};

/**
 * A tie: every note ending exactly at the cursor grows by the
 * current duration, held at the clip end, and the cursor advances
 * with it. The model holds no tie of its own - a longer note is what
 * a tie means in a piano roll - so this is a resize, one command.
 * Nothing ending there is an absence, not a command that changed
 * nothing.
 */
export const tieStepNotes = (
  signature: TimeSignature,
  clip: NoteClip,
  cursor: Tick,
  duration: DurationTicks,
): Option<StepWrite> => {
  const ending = clip.notes.flatMap((note, index) =>
    note.start + note.duration === cursor ? [index] : [],
  );
  if (ending.length === 0 || cursor >= clipLengthTicks(signature, clip)) {
    return O.none;
  }
  const until = advancedCursor(signature, clip, cursor, duration);
  const next: NoteClip = {
    ...clip,
    notes: clip.notes.map((note, index) =>
      ending.includes(index)
        ? { ...note, duration: durationOfProven(until - note.start) }
        : note,
    ),
  };
  return O.some({
    edit: {
      clip: next,
      selection: selectionOf(ending.map(noteIndexOfProven)),
      command: replaceClipCommand(next),
    },
    cursorTick: until,
  });
};
