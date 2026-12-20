import type { Command } from '@kvadrat/domain/commands';
import { applyCommand } from '@kvadrat/domain/commands';
import { parseBarCount, parseIdentifier } from '@kvadrat/domain/primitives';
import type { Clip, Project } from '@kvadrat/domain/project';
import { createEmptyProject } from '@kvadrat/domain/project';
import { parseTrackIndex } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import type { Option } from 'fp-ts/lib/Option.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import {
  addSectionCommand,
  authorCommand,
  chipRoleOf,
  chordBarCommand,
  chordBarText,
  clearChordsCommand,
  clipUse,
  commentCommand,
  delayDivisionCommand,
  delayDivisionOf,
  duplicateClipCommand,
  effectsFieldCommand,
  keyCommand,
  mixerFieldCommand,
  removeClipCommand,
  renameClipCommand,
  renameSectionCommand,
  resizeSectionCommand,
  stateChordsCommand,
  tempoCommand,
  timeSignatureCommand,
  titleCommand,
  trackNameCommand,
} from '../src/settings/settings';

/** Unwraps a fixture that must succeed, failing the test by name. */
const unwrap = <L, R>(either: Either<L, R>): R => {
  if (E.isLeft(either)) {
    throw new Error(JSON.stringify(either.left));
  }
  return either.right;
};

/** Unwraps an option that must hold a value, failing the test by name. */
const some = <T>(option: Option<T>): T => {
  if (O.isNone(option)) {
    throw new Error('expected a value, found none');
  }
  return option.value;
};

/** An empty song: 4/4, 120 BPM, one four-bar section, no clips. */
const empty = (): Project => unwrap(createEmptyProject('Untitled'));

/** Applies one command a settings reading stated, failing loudly. */
const applied = (project: Project, command: Command): Project =>
  unwrap(applyCommand(project, command));

/** Applies a reading that may refuse in words, failing loudly. */
const read = (project: Project, command: Either<string, Command>): Project =>
  applied(project, unwrap(command));

/** A two-bar note clip with nothing in it yet. */
const noteClip = (name: string): Clip => ({
  kind: 'note',
  id: unwrap(parseIdentifier(name)),
  bars: unwrap(parseBarCount(2)),
  notes: [],
});

describe('song fields', () => {
  it('reads a tempo as written, and refuses what is not one in words', () => {
    expect(read(empty(), tempoCommand('148')).tempo).toBe(148);
    expect(read(empty(), tempoCommand(' 40 ')).tempo).toBe(40);
    // Out of the domain's range, fractional, empty, and not a number
    // are all refusals a screen can show, never a clamped guess.
    expect(tempoCommand('241')).toEqual(E.left('tempo is 241; it must be 40 to 240.'));
    expect(E.isLeft(tempoCommand('39'))).toBe(true);
    expect(E.isLeft(tempoCommand('120.5'))).toBe(true);
    expect(E.isLeft(tempoCommand(''))).toBe(true);
    expect(E.isLeft(tempoCommand('fast'))).toBe(true);
  });

  it('states title, author, and comment, an empty optional field clearing it', () => {
    const titled = applied(empty(), titleCommand('Soda Pop Heart'));
    expect(titled.title).toBe('Soda Pop Heart');
    // The domain judges an empty title; the reading does not hide it.
    expect(E.isLeft(applyCommand(titled, titleCommand('')))).toBe(true);
    const credited = applied(
      applied(titled, authorCommand('An Agent')),
      commentCommand('Technopop.'),
    );
    expect(credited.author).toEqual(O.some('An Agent'));
    expect(credited.comment).toEqual(O.some('Technopop.'));
    const cleared = applied(applied(credited, authorCommand('')), commentCommand(''));
    expect(cleared.author).toEqual(O.none);
    expect(cleared.comment).toEqual(O.none);
  });

  it('reads a meter, and lets the domain refuse one the song does not fit', () => {
    expect(read(empty(), timeSignatureCommand('3', 4)).timeSignature).toEqual({
      numerator: 3,
      denominator: 4,
    });
    expect(read(empty(), timeSignatureCommand('13', 8)).timeSignature).toEqual({
      numerator: 13,
      denominator: 8,
    });
    expect(E.isLeft(timeSignatureCommand('0', 4))).toBe(true);
    expect(E.isLeft(timeSignatureCommand('33', 4))).toBe(true);
    expect(E.isLeft(timeSignatureCommand('', 4))).toBe(true);
    // Four stated chord slots a bar do not fit 3/4: one command cannot
    // rewrite the lane with the meter, so the refusal stands in words
    // rather than the chords being silently re-read.
    const stated = read(
      applied(empty(), some(stateChordsCommand(empty(), 0))),
      chordBarCommand(applied(empty(), some(stateChordsCommand(empty(), 0))), 0, 0, 'C . F G'),
    );
    expect(E.isLeft(applyCommand(stated, unwrap(timeSignatureCommand('3', 4))))).toBe(true);
  });

  it('reads a stated key and no key', () => {
    expect(read(empty(), keyCommand('9', 'minor')).key).toEqual(
      O.some({ root: 9, mode: 'minor' }),
    );
    expect(read(empty(), keyCommand('', 'major')).key).toEqual(O.none);
    expect(E.isLeft(keyCommand('12', 'major'))).toBe(true);
  });
});

describe('sections and chords', () => {
  it('adds a four-bar section at the end or after a section, named afresh', () => {
    const appended = applied(empty(), addSectionCommand(empty(), O.none));
    expect(appended.sections.map((section) => section.name)).toEqual(['Section 1', 'Section 2']);
    expect(appended.sections[1]?.bars).toBe(4);
    expect(appended.sections[1]?.chords).toEqual(O.none);
    const inserted = applied(appended, addSectionCommand(appended, O.some(1)));
    expect(inserted.sections.map((section) => section.name)).toEqual([
      'Section 1',
      'Section 3',
      'Section 2',
    ]);
    // A name a person wrote is never reused for a fresh section.
    const named = applied(empty(), some(renameSectionCommand(empty(), 0, 'Section 2')));
    expect(
      applied(named, addSectionCommand(named, O.none)).sections.map((section) => section.name),
    ).toEqual(['Section 2', 'Section 1']);
  });

  it('renames a section, absent where the index names none', () => {
    expect(applied(empty(), some(renameSectionCommand(empty(), 0, 'Chorus'))).sections[0]?.name)
      .toBe('Chorus');
    expect(O.isNone(renameSectionCommand(empty(), 4, 'Chorus'))).toBe(true);
  });

  it('resizes a section, the stated chords truncated or carried, never invented', () => {
    const stated = applied(empty(), some(stateChordsCommand(empty(), 0)));
    const written = read(stated, chordBarCommand(stated, 0, 0, 'Am'));
    const longer = read(written, resizeSectionCommand(written, 0, '6'));
    expect(longer.sections[0]?.bars).toBe(6);
    // The two bars the song gained continue the state before them.
    const chords = longer.sections[0]?.chords ?? O.none;
    expect(O.isSome(chords) ? chords.value.map((bar) => chordBarText(bar)) : []).toEqual([
      'Am',
      'N.C.',
      'N.C.',
      'N.C.',
      '.',
      '.',
    ]);
    const shorter = read(longer, resizeSectionCommand(longer, 0, '2'));
    expect(shorter.sections[0]?.bars).toBe(2);
    expect(E.isLeft(resizeSectionCommand(empty(), 0, '0'))).toBe(true);
    expect(E.isLeft(resizeSectionCommand(empty(), 0, '65'))).toBe(true);
    expect(E.isLeft(resizeSectionCommand(empty(), 9, '4'))).toBe(true);
  });

  it('states and clears a section progression whole', () => {
    const stated = applied(empty(), some(stateChordsCommand(empty(), 0)));
    const chords = stated.sections[0]?.chords ?? O.none;
    expect(O.isSome(chords) ? chords.value.map((bar) => chordBarText(bar)) : []).toEqual([
      'N.C.',
      'N.C.',
      'N.C.',
      'N.C.',
    ]);
    expect(applied(stated, some(clearChordsCommand(stated, 0))).sections[0]?.chords).toEqual(
      O.none,
    );
    expect(O.isNone(stateChordsCommand(empty(), 3))).toBe(true);
    expect(O.isNone(clearChordsCommand(empty(), 3))).toBe(true);
  });

  it('edits one chord bar in the JSON notation, per beat or whole', () => {
    const stated = applied(empty(), some(stateChordsCommand(empty(), 0)));
    const perBeat = read(stated, chordBarCommand(stated, 0, 1, 'Am . F G7'));
    const chords = perBeat.sections[0]?.chords ?? O.none;
    expect(O.isSome(chords) ? chordBarText(chords.value[1] ?? []) : '').toBe('Am . F G7');
    // Slash bass and sharps round-trip through the screen spelling.
    const slash = read(perBeat, chordBarCommand(perBeat, 0, 2, 'C#m7/G#'));
    const slashChords = slash.sections[0]?.chords ?? O.none;
    expect(O.isSome(slashChords) ? chordBarText(slashChords.value[2] ?? []) : '').toBe('C#m7/G#');
    // A flat spelling is read as the sounding chord and shown sharp.
    const flat = read(slash, chordBarCommand(slash, 0, 3, 'Bb'));
    const flatChords = flat.sections[0]?.chords ?? O.none;
    expect(O.isSome(flatChords) ? chordBarText(flatChords.value[3] ?? []) : '').toBe('A#');
  });

  it('refuses a chord bar the notation does not hold, in the notation words', () => {
    const stated = applied(empty(), some(stateChordsCommand(empty(), 0)));
    // Two slots in 4/4, a garbage chord, and an empty field.
    expect(E.isLeft(chordBarCommand(stated, 0, 0, 'Am F'))).toBe(true);
    expect(E.isLeft(chordBarCommand(stated, 0, 0, 'H7'))).toBe(true);
    expect(E.isLeft(chordBarCommand(stated, 0, 0, ''))).toBe(true);
    // An unstated section and a bar it does not hold are refused here,
    // because no command states them.
    expect(E.isLeft(chordBarCommand(empty(), 0, 0, 'Am'))).toBe(true);
    expect(E.isLeft(chordBarCommand(stated, 0, 9, 'Am'))).toBe(true);
    expect(E.isLeft(chordBarCommand(stated, 9, 0, 'Am'))).toBe(true);
    const refused = chordBarCommand(stated, 0, 0, 'Am F');
    expect(E.isLeft(refused) ? refused.left : '').toContain('Section 1');
  });
});

describe('mixer and effects', () => {
  it('states one mixer field, the rest of the track as it stood', () => {
    const project = empty();
    const index = unwrap(parseTrackIndex(0));
    const louder = read(project, mixerFieldCommand(project, index, 'volume', 95));
    expect(louder.tracks[0]?.mixer).toEqual({ ...project.tracks[0]?.mixer, volume: 95 });
    expect(read(louder, mixerFieldCommand(louder, index, 'pan', -40)).tracks[0]?.mixer.pan).toBe(
      -40,
    );
    expect(
      read(louder, mixerFieldCommand(louder, index, 'delaySend', 30)).tracks[0]?.mixer.delaySend,
    ).toBe(30);
    expect(
      read(louder, mixerFieldCommand(louder, index, 'reverbSend', 55)).tracks[0]?.mixer
        .reverbSend,
    ).toBe(55);
    expect(E.isLeft(mixerFieldCommand(project, index, 'volume', 101))).toBe(true);
    expect(E.isLeft(mixerFieldCommand(project, index, 'pan', -101))).toBe(true);
  });

  it('names a track, an empty name clearing it, and reads roles', () => {
    const project = empty();
    const named = applied(project, trackNameCommand(unwrap(parseTrackIndex(0)), 'Hook'));
    expect(named.tracks[0]?.name).toEqual(O.some('Hook'));
    expect(chipRoleOf('arp')).toEqual(O.some('arp'));
    expect(O.isNone(chipRoleOf('drums'))).toBe(true);
    expect(O.isNone(chipRoleOf('vocals'))).toBe(true);
  });

  it('states one effect field and the delay division, the rest as it stood', () => {
    const project = empty();
    const wetter = read(project, effectsFieldCommand(project, 'reverb-level', 70));
    expect(wetter.effects.reverb.level).toBe(70);
    expect(wetter.effects.delay).toEqual(project.effects.delay);
    expect(read(wetter, effectsFieldCommand(wetter, 'delay-feedback', 60)).effects.delay.feedback)
      .toBe(60);
    expect(read(wetter, effectsFieldCommand(wetter, 'delay-level', 20)).effects.delay.level).toBe(
      20,
    );
    expect(read(wetter, effectsFieldCommand(wetter, 'reverb-size', 85)).effects.reverb.size).toBe(
      85,
    );
    expect(E.isLeft(effectsFieldCommand(project, 'reverb-size', 101))).toBe(true);
    expect(applied(project, delayDivisionCommand(project, '8t')).effects.delay.division).toBe(
      '8t',
    );
    expect(delayDivisionOf('8n.')).toEqual(O.some('8n.'));
    expect(O.isNone(delayDivisionOf('4n.'))).toBe(true);
  });
});

describe('clips', () => {
  it('duplicates a clip whole under a fresh name, the original untouched', () => {
    const project = applied(empty(), { kind: 'add-clip', clip: noteClip('lead-a') });
    const source = project.clips[0];
    expect(source).toBeDefined();
    const copied = source === undefined ? project : applied(project, duplicateClipCommand(project, source));
    expect(copied.clips.map((clip) => clip.id)).toEqual(['lead-a', 'lead-a-copy-1']);
    expect(copied.clips[1]?.bars).toBe(2);
    const again =
      source === undefined ? copied : applied(copied, duplicateClipCommand(copied, source));
    expect(again.clips.map((clip) => clip.id)).toEqual([
      'lead-a',
      'lead-a-copy-1',
      'lead-a-copy-2',
    ]);
  });

  it('reads a clip rename, refusing a name no identifier holds', () => {
    const project = applied(empty(), { kind: 'add-clip', clip: noteClip('lead-a') });
    const clip = project.clips[0];
    expect(clip).toBeDefined();
    const renamed = clip === undefined ? project : read(project, renameClipCommand(clip, 'hook'));
    expect(renamed.clips.map((candidate) => candidate.id)).toEqual(['hook']);
    expect(clip === undefined ? false : E.isLeft(renameClipCommand(clip, 'Lead A!'))).toBe(true);
    expect(clip === undefined ? false : E.isLeft(renameClipCommand(clip, ''))).toBe(true);
  });

  it('counts a clip use and refuses deleting a clip in use by name', () => {
    const withClip = applied(empty(), { kind: 'add-clip', clip: noteClip('lead-a') });
    const clip = withClip.clips[0];
    expect(clip).toBeDefined();
    expect(clip === undefined ? undefined : clipUse(withClip, clip.id)).toEqual({
      placements: 0,
      scenes: 0,
    });
    expect(
      clip === undefined ? withClip : read(withClip, removeClipCommand(withClip, clip)),
    ).toEqual(empty());
    const track = unwrap(parseTrackIndex(0));
    const inScene =
      clip === undefined
        ? withClip
        : applied(withClip, {
            kind: 'add-scene',
            scene: { name: 'Verse', clips: [{ track, clip: clip.id }] },
          });
    expect(clip === undefined ? undefined : clipUse(inScene, clip.id)).toEqual({
      placements: 0,
      scenes: 1,
    });
    const refused = clip === undefined ? E.right(titleCommand('x')) : removeClipCommand(inScene, clip);
    expect(E.isLeft(refused) ? refused.left : '').toContain('lead-a');
    expect(E.isLeft(refused) ? refused.left : '').toContain('1 scene');
  });
});
