import type { Command } from '@kvadrat/domain/commands';
import { applyCommand } from '@kvadrat/domain/commands';
import type { ChordSlot } from '@kvadrat/domain/music';
import { parseBarCount, parseIdentifier } from '@kvadrat/domain/primitives';
import type { Clip, Project } from '@kvadrat/domain/project';
import { createEmptyProject } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import {
  barLocationAt,
  CHORD_QUALITIES,
  chordSlotAt,
  expandedChordBar,
  freePlacementOnTrack,
  newClipFromDialog,
  PITCH_CLASS_CHOICES,
  placementBarMoveCommand,
  placementLengthBarCommand,
  sectionEditCommand,
  setChordSlotCommand,
  stepped,
} from '../src/arrange/pickers';
import { idOf, laneProject, pitchClassOf, placementOf, trackOf, unwrap } from './arrange-fixtures';

/** Applies a command a picker stated, failing loudly where it refuses. */
const applied = (project: Project, command: Either<string, Command>): Project =>
  unwrap(applyCommand(project, unwrap(command)));

/** One chord slot, slash bass where one is stated. */
const chord = (root: number, quality: 'major' | 'm7' | '7', bass?: number): ChordSlot => ({
  kind: 'chord',
  chord: {
    root: pitchClassOf(root),
    quality,
    bass: bass === undefined ? O.none : O.some(pitchClassOf(bass)),
  },
});

/** An empty song: 4/4, one four-bar section stating no chords. */
const empty = (): Project => unwrap(createEmptyProject('Untitled'));

/** A two-bar note clip with nothing in it yet. */
const noteClip = (name: string): Clip => ({
  kind: 'note',
  id: unwrap(parseIdentifier(name)),
  bars: unwrap(parseBarCount(2)),
  notes: [],
});

describe('the choices a chord picker offers', () => {
  it('offers the twelve pitch classes, sharps as the lane spells them', () => {
    expect(PITCH_CLASS_CHOICES.map((choice) => choice.pitchClass)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
    ]);
    expect(PITCH_CLASS_CHOICES.map((choice) => choice.label)).toEqual([
      'C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B',
    ]);
    // Spelling is not domain data, so a flat name is only ever the
    // other name of the same pitch class, never a second value.
    expect(PITCH_CLASS_CHOICES[1]?.alternate).toEqual(O.some('Db'));
    expect(PITCH_CLASS_CHOICES[6]?.alternate).toEqual(O.some('Gb'));
    expect(PITCH_CLASS_CHOICES[0]?.alternate).toEqual(O.none);
  });

  it('offers every domain quality exactly once', () => {
    expect(CHORD_QUALITIES.map((choice) => choice.quality)).toEqual([
      'major', 'm', 'maj7', 'm7', '7', 'm7b5', 'dim', 'dim7', 'aug', 'sus2', 'sus4', '6', 'm6',
      '9', 'm9', 'maj9', 'add9', '5', 'mMaj7',
    ]);
  });
});

describe('finding the bar a lane press names', () => {
  it('reads an absolute bar into its section and its place in it', () => {
    const project = laneProject();
    expect(barLocationAt(project, 1)).toEqual(
      O.some({ sectionIndex: 0, barIndex: 0, bar: 1, sectionName: 'Intro' }),
    );
    expect(barLocationAt(project, 5)).toEqual(
      O.some({ sectionIndex: 1, barIndex: 0, bar: 5, sectionName: 'Outro' }),
    );
    expect(barLocationAt(project, 6)).toEqual(
      O.some({ sectionIndex: 1, barIndex: 1, bar: 6, sectionName: 'Outro' }),
    );
    expect(barLocationAt(project, 0)).toEqual(O.none);
    expect(barLocationAt(project, 7)).toEqual(O.none);
    expect(barLocationAt(project, 2.5)).toEqual(O.none);
  });
});

describe('setting one chord slot from a picker', () => {
  it('expands a whole-bar slot to beats without changing what sounds', () => {
    expect(expandedChordBar([chord(0, 'major')], 4)).toEqual([
      chord(0, 'major'),
      { kind: 'continuation' },
      { kind: 'continuation' },
      { kind: 'continuation' },
    ]);
    expect(expandedChordBar([chord(0, 'major')], 1)).toEqual([chord(0, 'major')]);
    const beats = [chord(0, 'major'), { kind: 'continuation' } as const, chord(5, 'major'), chord(7, '7')];
    expect(expandedChordBar(beats, 4)).toEqual(beats);
  });

  it('sets a whole bar, slash bass included, in one command', () => {
    const next = applied(
      laneProject(),
      setChordSlotCommand(laneProject(), idOf('section-1'), 0, { kind: 'whole-bar' }, chord(6, 'm7', 1)),
    );
    const section = next.sections[0];
    expect(section !== undefined && O.isSome(section.chords) ? section.chords.value[0] : []).toEqual([
      chord(6, 'm7', 1),
    ]);
  });

  it('sets one beat, expanding the bar and keeping the other beats', () => {
    const next = applied(
      laneProject(),
      setChordSlotCommand(laneProject(), idOf('section-1'), 0, { kind: 'beat', beat: 2 }, chord(7, '7')),
    );
    const section = next.sections[0];
    expect(section !== undefined && O.isSome(section.chords) ? section.chords.value[0] : []).toEqual([
      chord(0, 'major'),
      { kind: 'continuation' },
      chord(7, '7'),
      { kind: 'continuation' },
    ]);
  });

  it('folds a bar back to one slot where every later beat continues', () => {
    const split = applied(
      laneProject(),
      setChordSlotCommand(laneProject(), idOf('section-1'), 0, { kind: 'beat', beat: 2 }, chord(7, '7')),
    );
    const next = applied(
      split,
      setChordSlotCommand(split, idOf('section-1'), 0, { kind: 'beat', beat: 2 }, { kind: 'continuation' }),
    );
    const section = next.sections[0];
    expect(section !== undefined && O.isSome(section.chords) ? section.chords.value[0] : []).toEqual([
      chord(0, 'major'),
    ]);
  });

  it('states an unstated section around the picked bar, the rest no chord', () => {
    const next = applied(
      empty(),
      setChordSlotCommand(empty(), idOf('section-1'), 1, { kind: 'whole-bar' }, chord(9, 'm7')),
    );
    const section = next.sections[0];
    expect(section !== undefined && O.isSome(section.chords) ? section.chords.value : []).toEqual([
      [{ kind: 'no-chord' }],
      [chord(9, 'm7')],
      [{ kind: 'no-chord' }],
      [{ kind: 'no-chord' }],
    ]);
  });

  it('sets no chord and continuation as states, not as missing data', () => {
    const silenced = applied(
      laneProject(),
      setChordSlotCommand(laneProject(), idOf('section-1'), 0, { kind: 'whole-bar' }, { kind: 'no-chord' }),
    );
    expect(chordSlotAt(silenced, idOf('section-1'), 0, { kind: 'whole-bar' })).toEqual(O.some({ kind: 'no-chord' }));
    expect(chordSlotAt(laneProject(), idOf('section-1'), 2, { kind: 'whole-bar' })).toEqual(
      O.some({ kind: 'continuation' }),
    );
    expect(chordSlotAt(laneProject(), idOf('section-1'), 1, { kind: 'beat', beat: 2 })).toEqual(O.some(chord(9, 'm7')));
    expect(chordSlotAt(laneProject(), idOf('section-2'), 0, { kind: 'whole-bar' })).toEqual(O.none);
  });

  it('refuses a section, bar, or beat that is not there, in words', () => {
    expect(E.isLeft(setChordSlotCommand(laneProject(), idOf('missing'), 0, { kind: 'whole-bar' }, chord(0, 'major')))).toBe(true);
    expect(E.isLeft(setChordSlotCommand(laneProject(), idOf('section-1'), 9, { kind: 'whole-bar' }, chord(0, 'major')))).toBe(true);
    expect(
      setChordSlotCommand(laneProject(), idOf('section-1'), 0, { kind: 'beat', beat: 4 }, chord(0, 'major')),
    ).toEqual(E.left('"Intro" bar 1 holds no beat 5; the meter states 4.'));
  });
});

describe('a stepper', () => {
  it('moves by its step and stops at the bounds it was given', () => {
    expect(stepped(120, 1, 40, 240)).toBe(121);
    expect(stepped(120, -10, 40, 240)).toBe(110);
    expect(stepped(240, 1, 40, 240)).toBe(240);
    expect(stepped(40, -1, 40, 240)).toBe(40);
  });
});

describe('a new clip from a dialog', () => {
  it('states the name and bars picked, or a fresh name where none was written', () => {
    const named = unwrap(newClipFromDialog(empty(), { kind: 'note', name: 'lead-hook', bars: 4 }));
    expect(named.clip).toEqual({
      kind: 'note',
      id: 'lead-hook',
      bars: 4,
      notes: [],
    });
    expect(named.command).toEqual({ kind: 'add-clip', clip: named.clip });
    const fresh = unwrap(newClipFromDialog(empty(), { kind: 'drum', name: '', bars: 2 }));
    expect(fresh.clip.kind).toBe('drum');
    expect(fresh.clip.bars).toBe(2);
  });

  it('refuses a name no identifier holds, a taken name, and bars past a clip', () => {
    expect(E.isLeft(newClipFromDialog(empty(), { kind: 'note', name: 'Lead Hook', bars: 2 }))).toBe(true);
    const held = unwrap(applyCommand(empty(), { kind: 'add-clip', clip: noteClip('riff') }));
    expect(newClipFromDialog(held, { kind: 'note', name: 'riff', bars: 2 })).toEqual(
      E.left('"riff" is already used in this song; pick another name.'),
    );
    expect(E.isLeft(newClipFromDialog(empty(), { kind: 'note', name: '', bars: 33 }))).toBe(true);
    expect(E.isLeft(newClipFromDialog(empty(), { kind: 'note', name: '', bars: 0 }))).toBe(true);
  });

  it('finds the first free bar-aligned gap on the track picked, and only there', () => {
    const clip = noteClip('riff');
    const held = unwrap(applyCommand(empty(), { kind: 'add-clip', clip }));
    const placed = unwrap(
      applyCommand(held, {
        kind: 'place-clip',
        placement: { ...placementOf({ start: 0, offset: 0, length: 3840, track: 1 }), clip: clip.id },
      }),
    );
    const other = noteClip('hook');
    const found = freePlacementOnTrack(placed, other, trackOf(1), unwrap(parseIdentifier('hook-1')));
    expect(O.isSome(found) ? found.value.start : -1).toBe(3840);
    expect(O.isSome(found) ? found.value.track : -1).toBe(1);
    // The empty first track is not offered: the dialog named track two.
    const first = freePlacementOnTrack(placed, other, trackOf(0), unwrap(parseIdentifier('hook-1')));
    expect(O.isSome(first) ? first.value.start : -1).toBe(0);
    const wide: Clip = { ...other, bars: unwrap(parseBarCount(4)) };
    expect(freePlacementOnTrack(placed, wide, trackOf(1), unwrap(parseIdentifier('hook-1')))).toEqual(O.none);
  });
});

describe('a block moved or resized by bars', () => {
  it('keeps the place inside the bar a block already stands at', () => {
    const placement = placementOf({ start: 1920 + 480, offset: 0, length: 1920 });
    expect(placementBarMoveCommand(empty(), placement, 1)).toEqual(
      E.right({
        kind: 'move-placement',
        placement: placement.id,
        track: placement.track,
        start: 1920 * 2 + 480,
      }),
    );
    expect(E.isLeft(placementBarMoveCommand(empty(), placement, -2))).toBe(true);
  });

  it('grows and shrinks the played length by whole bars, refusing none left', () => {
    const placement = placementOf({ start: 0, offset: 0, length: 1920 });
    expect(placementLengthBarCommand(empty(), placement, 1)).toEqual(
      E.right({
        kind: 'set-placement-span',
        placement: placement.id,
        start: 0,
        offset: 0,
        length: 3840,
      }),
    );
    expect(E.isLeft(placementLengthBarCommand(empty(), placement, -1))).toBe(true);
  });
});

describe('a section edited whole', () => {
  it('states name and bars in one command, chords following the bars', () => {
    const next = applied(laneProject(), sectionEditCommand(laneProject(), 0, 'Verse', 6));
    expect(next.sections[0]?.name).toBe('Verse');
    expect(next.sections[0]?.bars).toBe(6);
    const chords = next.sections[0]?.chords ?? O.none;
    expect(O.isSome(chords) ? chords.value.length : 0).toBe(6);
    expect(O.isSome(chords) ? chords.value[5] : []).toEqual([{ kind: 'continuation' }]);
  });

  it('refuses bars no section holds and a section that is not there', () => {
    expect(E.isLeft(sectionEditCommand(laneProject(), 0, 'Verse', 65))).toBe(true);
    expect(E.isLeft(sectionEditCommand(laneProject(), 9, 'Verse', 4))).toBe(true);
  });
});
