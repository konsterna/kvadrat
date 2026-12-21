import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import { chordIntervals } from './draft.ts';
import type { ChordSymbol, ChordSlot, PitchClass, TimeSignature } from './music.ts';
import { isPitchClass } from './music.ts';

/**
 * A section's chord lane, read as harmony (ADR 0044). The lane is
 * stated per bar - one slot covering the bar, or one slot per beat -
 * and two readers need it resolved the same way: the draft band
 * (ADR 0043, which keeps its own beat reading where its patterns live)
 * and any screen that shows the chord standing over a moment. This
 * module is that resolution, stated once: one chord state per beat,
 * continuations carrying the state before them, a no-chord beat
 * resolving to no chord, and a definition's first slot never a
 * continuation, because a part is self-contained (ADR 0028).
 *
 * Harmony here is information, never a rule: pitch classes a chord
 * states, and the chord standing at a beat. Nothing in this module
 * forbids, moves, or rewrites a note.
 */

/**
 * The slots of one bar read per beat: one slot covers the bar whole,
 * its state continuing through the bar's remaining beats.
 */
const beatSlots = (beatsPerBar: number, bar: readonly ChordSlot[]): readonly ChordSlot[] =>
  bar.length === 1
    ? Array.from({ length: beatsPerBar }, (_, index) =>
        index === 0 ? (bar[0] ?? { kind: 'no-chord' }) : { kind: 'continuation' },
      )
    : bar;

/** The state one slot leaves standing, given the state before it. */
const slotState = (carrying: Option<ChordSymbol>, slot: ChordSlot): Option<ChordSymbol> => {
  switch (slot.kind) {
    case 'chord':
      return O.some(slot.chord);
    case 'continuation':
      return carrying;
    case 'no-chord':
      return O.none;
  }
};

/**
 * A chord lane resolved to one state per beat, in bar order: the
 * chord standing over each beat, or none where the lane says no
 * chord, or where nothing has been stated yet. The lane is the
 * section definition's own, exactly as {@link SectionDefinition}
 * states it - one entry per bar, each bar one slot or one per beat.
 */
export const resolveChordLane = (
  timeSignature: TimeSignature,
  chords: readonly (readonly ChordSlot[])[],
): readonly Option<ChordSymbol>[] =>
  chords.reduce<readonly Option<ChordSymbol>[]>(
    (states, bar) =>
      beatSlots(timeSignature.numerator, bar).reduce<readonly Option<ChordSymbol>[]>(
        (barStates, slot) => [...barStates, slotState(barStates[barStates.length - 1] ?? O.none, slot)],
        states,
      ),
    [],
  );

/**
 * The pitch classes one chord states, root first, in chord order,
 * the slash bass last where one is stated and not already a chord
 * tone. Derived from the one interval table the draft band reads
 * (ADR 0043), so a screen's chord tones and a draft's notes can
 * never disagree about what a quality means.
 */
export const chordPitchClasses = (chord: ChordSymbol): readonly PitchClass[] => {
  const tones = chordIntervals(chord.quality).map((interval) => {
    const value = (chord.root + interval) % 12;
    if (!isPitchClass(value)) {
      throw new Error(`Chord pitch class out of range: ${String(value)}`);
    }
    return value;
  });
  return O.isSome(chord.bass) && !tones.includes(chord.bass.value)
    ? [...tones, chord.bass.value]
    : tones;
};
