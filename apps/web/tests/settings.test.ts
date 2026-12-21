import type { Command } from '@kvadrat/domain/commands';
import { applyCommand } from '@kvadrat/domain/commands';
import { parseBarCount, parseDurationTicks, parseIdentifier, parseTick } from '@kvadrat/domain/primitives';
import type { ChordSlot } from '@kvadrat/domain/music';
import type { Clip, Project } from '@kvadrat/domain/project';
import { createEmptyProject } from '@kvadrat/domain/project';
import { parseTrackIndex } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import {
  authorCommand,
  chipRoleOf,
  chordBarText,
  clipUse,
  commentCommand,
  delayDivisionCommand,
  duplicateClipCommand,
  effectsFieldCommand,
  keyCommand,
  mixerFieldCommand,
  removeClipCommand,
  reservedScenesOf,
  renameClipCommand,
  tempoCommand,
  timeSignatureCommand,
  titleCommand,
  trackNameCommand,
} from '../src/settings/settings';
import { setChordSlotCommand } from '../src/arrange/pickers';

/** Unwraps a fixture that must succeed, failing the test by name. */
const unwrap = <L, R>(either: Either<L, R>): R => {
  if (E.isLeft(either)) {
    throw new Error(JSON.stringify(either.left));
  }
  return either.right;
};

/** One identifier, through the parser. */
const idOf = (value: string) => unwrap(parseIdentifier(value));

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

/** One plain chord slot at a pitch class, for stating a lane. */
const triad = (root: 0 | 5 | 7 | 9): ChordSlot => ({
  kind: 'chord',
  chord: { root, quality: root === 9 ? 'm' : 'major', bass: O.none },
});

/** A stated song whose first bar is stated a beat at a time: C . F G. */
const perBeatSong = (): Project => {
  const whole = read(empty(), setChordSlotCommand(empty(), idOf('section-1'), 0, { kind: 'whole-bar' }, triad(0)));
  const third = read(whole, setChordSlotCommand(whole, idOf('section-1'), 0, { kind: 'beat', beat: 2 }, triad(5)));
  return read(third, setChordSlotCommand(third, idOf('section-1'), 0, { kind: 'beat', beat: 3 }, triad(7)));
};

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
    const stated = perBeatSong();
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

describe('chord labels', () => {

  it('labels a bar stated a beat at a time, the picker owning the edit', () => {
    const chords = perBeatSong().sections[0]?.chords ?? O.none;
    expect(O.isSome(chords) ? chordBarText(chords.value[0] ?? []) : '').toBe('C . F G');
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

  it('states the reserved scenes a song carries, or none where it carries none', () => {
    expect(reservedScenesOf(empty())).toEqual(O.none);
    const clip = noteClip('lead-a');
    const track = unwrap(parseTrackIndex(0));
    const withScenes = [
      { name: 'Verse', clips: [{ track, clip: clip.id }] },
      { name: 'Chorus', clips: [] },
    ].reduce<Project>(
      (project, scene) => applied(project, { kind: 'add-scene', scene }),
      applied(empty(), { kind: 'add-clip', clip }),
    );
    const reserved = reservedScenesOf(withScenes);
    expect(O.isSome(reserved) ? reserved.value.count : 0).toBe(2);
    expect(O.isSome(reserved) ? reserved.value.counted : '').toBe('2 scenes');
    // The confirmation names what goes, what stands, and the way back.
    expect(O.isSome(reserved) ? reserved.value.confirmation : '').toContain('2 scenes');
    expect(O.isSome(reserved) ? reserved.value.confirmation : '').toContain('undo');
    expect(O.isSome(reserved) ? reserved.value.command : undefined).toEqual({
      kind: 'clear-scenes',
    });
    // One scene is one scene, never "1 scenes".
    const one = applied(empty(), { kind: 'add-scene', scene: { name: 'Verse', clips: [] } });
    const single = reservedScenesOf(one);
    expect(O.isSome(single) ? single.value.counted : '').toBe('1 scene');
  });

  it('sends a clip a scene holds to Song settings, placements named beside it', () => {
    const clip = noteClip('lead-a');
    const track = unwrap(parseTrackIndex(0));
    const inScene = applied(applied(empty(), { kind: 'add-clip', clip }), {
      kind: 'add-scene',
      scene: { name: 'Verse', clips: [{ track, clip: clip.id }] },
    });
    // "Remove those first" alone is a trap where no scene editor
    // stands; the refusal names the one place scenes can be cleared.
    expect(removeClipCommand(inScene, clip)).toEqual(
      E.left(
        '"lead-a" is used by 1 scene; clear the reserved scenes in Song settings first, or keep the clip.',
      ),
    );
    const placed = applied(inScene, {
      kind: 'place-clip',
      placement: {
        id: idOf('block-1'),
        track,
        clip: clip.id,
        start: unwrap(parseTick(0)),
        offset: unwrap(parseTick(0)),
        length: unwrap(parseDurationTicks(1920)),
      },
    });
    expect(removeClipCommand(placed, clip)).toEqual(
      E.left(
        '"lead-a" is used by 1 placement and 1 scene; remove the placements and clear the reserved scenes in Song settings first, or keep the clip.',
      ),
    );
  });
});
