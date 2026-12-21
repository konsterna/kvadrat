import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { Command } from '../src/commands.ts';
import { applyCommand } from '../src/commands.ts';
import { parseTimeSignature } from '../src/music.ts';
import { defaultEffects, defaultMixer } from '../src/preset.ts';
import {
  parsePercent,
  parsePresetSlot,
  parseSwing,
  parseTempo,
} from '../src/primitives.ts';
import type { Project } from '../src/project.ts';
import {
  durationOf,
  drumClip,
  emptyData,
  id,
  noteClip,
  noteOf,
  parts,
  placementOf,
  projectOf,
  sectionOf,
  tickOf,
  trackIndex,
  unwrap,
  withPlacements,
} from './project-fixtures.ts';

/** Applies commands in order, failing loudly at the first rejection. */
const applyAll = (project: Project, commands: readonly Command[]): Project =>
  commands.reduce((current, command) => unwrap(applyCommand(current, command)), project);

/** One 4/4 bar in ticks, the meter every fixture here uses. */
const BAR = 1920;

/** A project with a lead clip placed whole, a drum clip, and four bars. */
const starting = (): Project =>
  projectOf({
    ...emptyData(),
    clips: [noteClip('lead-a', 2, [noteOf(0, 480)]), drumClip('drums-a', 1, [['kick', 0]])],
    ...parts([sectionOf('Verse', 4)], [placementOf('lead-1', 0, 'lead-a', 0, 2 * BAR)]),
  });

describe('song setting commands', () => {
  it('sets title, metadata, tempo, swing, key, kit, and effects', () => {
    const effects = {
      ...defaultEffects(),
      delay: { division: '8t' as const, feedback: unwrap(parsePercent(60)), level: unwrap(parsePercent(40)) },
    };
    const project = applyAll(starting(), [
      { kind: 'set-title', title: 'Neon' },
      { kind: 'set-author', author: O.some('An Agent') },
      { kind: 'set-comment', comment: O.some('Technopop.') },
      { kind: 'set-tempo', tempo: unwrap(parseTempo(150)) },
      { kind: 'set-swing', swing: unwrap(parseSwing(25)) },
      { kind: 'set-key', key: O.some({ root: 9, mode: 'minor' }) },
      { kind: 'set-drum-kit', drumKit: 'electronic' },
      { kind: 'set-effects', effects },
    ]);
    expect(project.title).toBe('Neon');
    expect(project.author).toEqual(O.some('An Agent'));
    expect(project.comment).toEqual(O.some('Technopop.'));
    expect(project.tempo).toBe(150);
    expect(project.swing).toBe(25);
    expect(project.key).toEqual(O.some({ root: 9, mode: 'minor' }));
    expect(project.drumKit).toBe('electronic');
    expect(project.effects).toEqual(effects);
    expect(applyCommand(project, { kind: 'set-title', title: '' })).toEqual(
      E.left({ kind: 'empty', field: 'title' }),
    );
  });

  it('a time signature change revalidates the whole song', () => {
    // The lead note fits a two-bar clip in 4/4 and in 3/4, but a clip
    // written to the 4/4 bar line does not fit 3/4 bars.
    const project = projectOf({
      ...emptyData(),
      clips: [noteClip('lead-a', 1, [noteOf(1440, 480)])],
    });
    expect(
      E.isRight(
        applyCommand(project, {
          kind: 'set-time-signature',
          timeSignature: unwrap(parseTimeSignature(6, 4)),
        }),
      ),
    ).toBe(true);
    expect(
      applyCommand(project, {
        kind: 'set-time-signature',
        timeSignature: unwrap(parseTimeSignature(3, 4)),
      }),
    ).toEqual(E.left({ kind: 'note-outside-clip', clip: 'lead-a' }));
    // A placement is rejudged too: a whole 4/4 bar of a one-bar clip is
    // longer than that clip in 3/4, and is refused rather than trimmed.
    const placed = projectOf({
      ...withPlacements(emptyData(), [placementOf('lead-1', 0, 'lead-a', 0, BAR)]),
      clips: [noteClip('lead-a', 1)],
    });
    expect(
      applyCommand(placed, {
        kind: 'set-time-signature',
        timeSignature: unwrap(parseTimeSignature(3, 4)),
      }),
    ).toEqual(
      E.left({ kind: 'placement-outside-clip', placement: 'lead-1', clip: 'lead-a' }),
    );
  });
});

describe('clip commands', () => {
  it('adds, replaces, and removes clips; editing a clip edits every use', () => {
    const added = applyAll(starting(), [{ kind: 'add-clip', clip: noteClip('lead-b', 1) }]);
    expect(added.clips.map((clip) => clip.id)).toEqual(['lead-a', 'drums-a', 'lead-b']);
    const replaced = applyAll(added, [
      { kind: 'replace-clip', clip: noteClip('lead-a', 2, [noteOf(960, 480, 72)]) },
    ]);
    expect(replaced.clips[0]).toMatchObject({ notes: [{ pitch: 72, start: 960 }] });
    const removed = applyAll(replaced, [{ kind: 'remove-clip', clip: id('lead-b') }]);
    expect(removed.clips.map((clip) => clip.id)).toEqual(['lead-a', 'drums-a']);
  });

  it('rejects a duplicate add, an unknown replace or remove, and removing a clip in use', () => {
    const project = starting();
    expect(applyCommand(project, { kind: 'add-clip', clip: noteClip('lead-a', 1) })).toEqual(
      E.left({ kind: 'duplicate', field: 'clip.id', value: 'lead-a' }),
    );
    expect(applyCommand(project, { kind: 'replace-clip', clip: noteClip('ghost', 1) })).toEqual(
      E.left({ kind: 'not-found', field: 'clip', value: 'ghost' }),
    );
    expect(applyCommand(project, { kind: 'remove-clip', clip: id('ghost') })).toEqual(
      E.left({ kind: 'not-found', field: 'clip', value: 'ghost' }),
    );
    // In use by a placement: validation, not a special case, refuses it.
    expect(applyCommand(project, { kind: 'remove-clip', clip: id('lead-a') })).toEqual(
      E.left({ kind: 'not-found', field: 'clip', value: 'lead-a' }),
    );
    // In use only by a scene is in use, by the same validation.
    const inScene = projectOf({
      ...emptyData(),
      clips: [noteClip('lead-a', 1)],
      scenes: [{ name: 'Verse', clips: [{ track: trackIndex(0), clip: id('lead-a') }] }],
    });
    expect(applyCommand(inScene, { kind: 'remove-clip', clip: id('lead-a') })).toEqual(
      E.left({ kind: 'not-found', field: 'clip', value: 'lead-a' }),
    );
    // Replacing a note clip in use with a drum clip is the wrong kind.
    expect(applyCommand(project, { kind: 'replace-clip', clip: drumClip('lead-a', 1) })).toEqual(
      E.left({ kind: 'wrong-clip-kind', track: 0, clip: 'lead-a' }),
    );
  });

  it('renames a clip and every reference to it in one command', () => {
    // A clip's name is its identifier, so a rename that left a
    // placement or a scene naming the old one would be a project
    // validation refuses; the command moves the references with it.
    const project = projectOf({
      ...emptyData(),
      clips: [noteClip('lead-a', 2, [noteOf(0, 480)]), drumClip('drums-a', 1, [['kick', 0]])],
      ...parts([sectionOf('Verse', 4)], [placementOf('lead-1', 0, 'lead-a', 0, 2 * BAR)]),
      scenes: [{ name: 'Verse', clips: [{ track: trackIndex(0), clip: id('lead-a') }] }],
    });
    const renamed = unwrap(
      applyCommand(project, { kind: 'rename-clip', clip: id('lead-a'), id: id('hook') }),
    );
    expect(renamed.clips.map((clip) => clip.id)).toEqual(['hook', 'drums-a']);
    expect(renamed.placements.map((placement) => placement.clip)).toEqual(['hook']);
    expect(renamed.scenes[0]?.clips.map((assignment) => assignment.clip)).toEqual(['hook']);
    // The material itself is untouched, and so is the project given.
    expect(renamed.clips[0]).toMatchObject({ bars: 2, notes: [{ start: 0 }] });
    expect(project.clips.map((clip) => clip.id)).toEqual(['lead-a', 'drums-a']);
    // Renaming to the name a clip already has is that clip, unchanged.
    expect(
      unwrap(applyCommand(project, { kind: 'rename-clip', clip: id('lead-a'), id: id('lead-a') })),
    ).toEqual(project);
  });

  it('rejects renaming a clip that is not there, or onto another clip', () => {
    const project = starting();
    expect(applyCommand(project, { kind: 'rename-clip', clip: id('ghost'), id: id('hook') })).toEqual(
      E.left({ kind: 'not-found', field: 'clip', value: 'ghost' }),
    );
    expect(
      applyCommand(project, { kind: 'rename-clip', clip: id('lead-a'), id: id('drums-a') }),
    ).toEqual(E.left({ kind: 'duplicate', field: 'clip.id', value: 'drums-a' }));
  });
});

describe('section commands', () => {
  it('inserts, updates, and removes sections', () => {
    const project = applyAll(starting(), [
      { kind: 'add-section', section: sectionOf('Chorus', 8), at: O.none },
      { kind: 'add-section', section: sectionOf('Intro', 2), at: O.some(0) },
    ]);
    expect(project.sections.map((section) => section.name)).toEqual(['Intro', 'Verse', 'Chorus']);
    const updated = applyAll(project, [
      { kind: 'update-section', sectionIndex: 2, section: sectionOf('Final Chorus', 8) },
      { kind: 'remove-section', sectionIndex: 0 },
    ]);
    expect(updated.sections.map((section) => section.name)).toEqual(['Verse', 'Final Chorus']);
  });

  it('rejects section indexes outside the song and removing the last section', () => {
    const project = starting();
    expect(applyCommand(project, { kind: 'remove-section', sectionIndex: 1 })).toEqual(
      E.left({ kind: 'out-of-range', field: 'section.index', value: 1, min: 0, max: 0 }),
    );
    expect(applyCommand(project, { kind: 'remove-section', sectionIndex: 0.5 })).toEqual(
      E.left({ kind: 'not-an-integer', field: 'section.index', value: 0.5 }),
    );
    expect(
      applyCommand(project, { kind: 'add-section', section: sectionOf('X', 1), at: O.some(2) }),
    ).toEqual(E.left({ kind: 'out-of-range', field: 'section.index', value: 2, min: 0, max: 1 }));
    expect(applyCommand(project, { kind: 'remove-section', sectionIndex: 0 })).toEqual(
      E.left({ kind: 'section-count', count: 0 }),
    );
  });

  it('sections are parts: inserting one shifts later instances whole', () => {
    const before = starting();
    const project = applyAll(before, [
      { kind: 'add-section', section: sectionOf('Intro', 2), at: O.some(0) },
    ]);
    // ADR 0028: the music lives in the verse part, so the verse instance
    // and everything in it move two bars later, untouched inside.
    expect(project.sections.map((section) => section.name)).toEqual(['Intro', 'Verse']);
    expect(project.placements.map((placement) => placement.start)).toEqual([2 * BAR]);
    expect(before.placements.map((placement) => placement.start)).toEqual([0]);
  });

  it('shrinking a part past a placement is refused, not repaired', () => {
    const project = projectOf({
      ...emptyData(),
      clips: [noteClip('lead-a', 2)],
      ...parts([sectionOf('Intro', 2), sectionOf('Verse', 4)], [placementOf('lead-1', 0, 'lead-a', 4 * BAR, 2 * BAR)]),
    });
    // Removing an instance removes only that appearance; the verse
    // part and its music stay, now at the front.
    const without = unwrap(applyCommand(project, { kind: 'remove-section', sectionIndex: 0 }));
    expect(without.sections.map((section) => section.name)).toEqual(['Verse']);
    expect(without.placements.map((placement) => placement.start)).toEqual([2 * BAR]);
    expect(
      applyCommand(starting(), {
        kind: 'update-section',
        sectionIndex: 0,
        section: sectionOf('Verse', 1),
      }),
    ).toEqual(E.left({ kind: 'placement-outside-song', placement: 'lead-1' }));
  });
});

describe('placement commands', () => {
  it('places a clip whole, trimmed, or repeated, at any tick', () => {
    const project = applyAll(starting(), [
      { kind: 'place-clip', placement: placementOf('lead-2', 0, 'lead-a', 2 * BAR, BAR, BAR) },
      { kind: 'place-clip', placement: placementOf('drums-1', 7, 'drums-a', 123, BAR) },
    ]);
    expect(
      project.placements.map((placement) =>
        O.isSome(placement.source) ? placement.source.value : placement.id,
      ),
    ).toEqual(['lead-1', 'lead-2', 'drums-1']);
    expect(project.placements[1]).toMatchObject({ start: 2 * BAR, offset: BAR, length: BAR });
  });

  it('placing is judged by the project invariants, exactly', () => {
    const project = starting();
    expect(
      applyCommand(project, {
        kind: 'place-clip',
        placement: placementOf('lead-1', 1, 'lead-a', 0, BAR),
      }),
    ).toEqual(E.left({ kind: 'duplicate', field: 'placement.id', value: 'lead-1' }));
    expect(
      applyCommand(project, {
        kind: 'place-clip',
        placement: placementOf('lead-2', 0, 'lead-a', BAR, BAR),
      }),
    ).toEqual(
      E.left({ kind: 'placements-overlap', track: 0, first: 'lead-1', second: 'lead-2' }),
    );
    expect(
      applyCommand(project, {
        kind: 'place-clip',
        placement: placementOf('lead-2', 0, 'missing', 2 * BAR, BAR),
      }),
    ).toEqual(E.left({ kind: 'not-found', field: 'clip', value: 'missing' }));
    expect(
      applyCommand(project, {
        kind: 'place-clip',
        placement: placementOf('drums-1', 0, 'drums-a', 2 * BAR, BAR),
      }),
    ).toEqual(E.left({ kind: 'wrong-clip-kind', track: 0, clip: 'drums-a' }));
    expect(
      applyCommand(project, {
        kind: 'place-clip',
        placement: placementOf('lead-2', 0, 'lead-a', 3 * BAR, 2 * BAR),
      }),
    ).toEqual(E.left({ kind: 'placement-outside-song', placement: 'lead-2' }));
    expect(
      applyCommand(project, {
        kind: 'place-clip',
        placement: placementOf('lead-2', 0, 'lead-a', 2 * BAR, BAR + 1, BAR),
      }),
    ).toEqual(
      E.left({ kind: 'placement-outside-clip', placement: 'lead-2', clip: 'lead-a' }),
    );
  });

  it('moves a placement across tracks and ticks in one command', () => {
    const project = applyAll(starting(), [
      { kind: 'place-clip', placement: placementOf('drums-1', 7, 'drums-a', 0, BAR) },
      {
        kind: 'move-placement',
        placement: id('lead-1'),
        track: trackIndex(1),
        start: tickOf(BAR + 123),
      },
    ]);
    expect(project.placements[0]).toMatchObject({
      track: 1,
      start: BAR + 123,
      offset: 0,
      length: 2 * BAR,
    });
    // A drum placement dragged to a chip track is the wrong kind, and a
    // placement that is not there cannot be moved.
    expect(
      applyCommand(project, {
        kind: 'move-placement',
        placement: id('drums-1'),
        track: trackIndex(0),
        start: tickOf(0),
      }),
    ).toEqual(E.left({ kind: 'wrong-clip-kind', track: 0, clip: 'drums-a' }));
    expect(
      applyCommand(project, {
        kind: 'move-placement',
        placement: id('ghost'),
        track: trackIndex(0),
        start: tickOf(0),
      }),
    ).toEqual(E.left({ kind: 'not-found', field: 'placement', value: 'ghost' }));
    const crowded = applyAll(starting(), [
      { kind: 'place-clip', placement: placementOf('lead-2', 1, 'lead-a', 0, BAR) },
    ]);
    expect(
      applyCommand(crowded, {
        kind: 'move-placement',
        placement: id('lead-1'),
        track: trackIndex(1),
        start: tickOf(480),
      }),
    ).toEqual(
      E.left({ kind: 'placements-overlap', track: 1, first: 'lead-2', second: 'lead-1' }),
    );
  });

  it('one span command trims either edge, because a gesture knows its span', () => {
    // Dragging the left edge right changes start, offset, and length
    // together; dragging the right edge changes length alone. Both are
    // the whole span stated once, so neither needs two commands.
    const leftTrimmed = applyAll(starting(), [
      {
        kind: 'set-placement-span',
        placement: id('lead-1'),
        start: tickOf(480),
        offset: tickOf(480),
        length: durationOf(2 * BAR - 480),
      },
    ]);
    expect(leftTrimmed.placements[0]).toMatchObject({
      start: 480,
      offset: 480,
      length: 2 * BAR - 480,
    });
    const rightTrimmed = applyAll(leftTrimmed, [
      {
        kind: 'set-placement-span',
        placement: id('lead-1'),
        start: tickOf(480),
        offset: tickOf(480),
        length: durationOf(BAR),
      },
    ]);
    expect(rightTrimmed.placements[0]).toMatchObject({ start: 480, offset: 480, length: BAR });
    expect(
      applyCommand(starting(), {
        kind: 'set-placement-span',
        placement: id('lead-1'),
        start: tickOf(0),
        offset: tickOf(BAR),
        length: durationOf(BAR + 1),
      }),
    ).toEqual(
      E.left({ kind: 'placement-outside-clip', placement: 'lead-1', clip: 'lead-a' }),
    );
    expect(
      applyCommand(starting(), {
        kind: 'set-placement-span',
        placement: id('lead-1'),
        start: tickOf(3 * BAR),
        offset: tickOf(0),
        length: durationOf(2 * BAR),
      }),
    ).toEqual(E.left({ kind: 'placement-outside-song', placement: 'lead-1' }));
    expect(
      applyCommand(starting(), {
        kind: 'set-placement-span',
        placement: id('ghost'),
        start: tickOf(0),
        offset: tickOf(0),
        length: durationOf(BAR),
      }),
    ).toEqual(E.left({ kind: 'not-found', field: 'placement', value: 'ghost' }));
  });

  it('duplicates a placement with its trim, under a fresh id the shell passes in', () => {
    const trimmed = applyAll(starting(), [
      {
        kind: 'set-placement-span',
        placement: id('lead-1'),
        start: tickOf(0),
        offset: tickOf(BAR),
        length: durationOf(BAR),
      },
    ]);
    const project = applyAll(trimmed, [
      {
        kind: 'duplicate-placement',
        source: id('lead-1'),
        id: id('lead-2'),
        track: trackIndex(1),
        start: tickOf(2 * BAR),
      },
    ]);
    expect(project.placements[1]).toMatchObject({ track: 1, clip: 'lead-a', start: 2 * BAR, offset: BAR, length: BAR, source: O.some('lead-2') });
    expect(
      applyCommand(project, {
        kind: 'duplicate-placement',
        source: id('lead-1'),
        id: id('lead-2'),
        track: trackIndex(2),
        start: tickOf(0),
      }),
    ).toEqual(E.left({ kind: 'duplicate', field: 'placement.id', value: 'lead-2' }));
    expect(
      applyCommand(project, {
        kind: 'duplicate-placement',
        source: id('ghost'),
        id: id('lead-3'),
        track: trackIndex(2),
        start: tickOf(0),
      }),
    ).toEqual(E.left({ kind: 'not-found', field: 'placement', value: 'ghost' }));
    expect(
      applyCommand(project, {
        kind: 'duplicate-placement',
        source: id('lead-1'),
        id: id('lead-3'),
        track: trackIndex(1),
        start: tickOf(2 * BAR + 480),
      }),
    ).toEqual(
      E.left({ kind: 'placements-overlap', track: 1, first: 'lead-2', second: 'lead-3' }),
    );
    expect(
      applyCommand(project, {
        kind: 'duplicate-placement',
        source: id('lead-1'),
        id: id('lead-3'),
        track: trackIndex(7),
        start: tickOf(0),
      }),
    ).toEqual(E.left({ kind: 'wrong-clip-kind', track: 7, clip: 'lead-a' }));
  });

  it('removes a placement by id; a named placement that is not there is an error', () => {
    const project = applyAll(starting(), [
      { kind: 'remove-placement', placement: id('lead-1') },
    ]);
    expect(project.placements).toEqual([]);
    // Like removing a clip, and unlike a state request over a position:
    // the command named an entity, so nothing to remove is not success.
    expect(applyCommand(project, { kind: 'remove-placement', placement: id('lead-1') })).toEqual(
      E.left({ kind: 'not-found', field: 'placement', value: 'lead-1' }),
    );
  });
});

describe('track, preset, and scene commands', () => {
  it('sets preset, mixer, role, and name on a chip track', () => {
    const mixer = { ...defaultMixer(), volume: unwrap(parsePercent(50)), state: 'solo' as const };
    const project = applyAll(starting(), [
      { kind: 'set-track-preset', track: trackIndex(0), preset: unwrap(parsePresetSlot(17)) },
      { kind: 'set-track-mixer', track: trackIndex(0), mixer },
      { kind: 'set-track-mixer', track: trackIndex(7), mixer: defaultMixer() },
      { kind: 'set-track-role', track: trackIndex(0), role: 'arp' },
      { kind: 'set-track-name', track: trackIndex(0), name: O.some('Sparkle') },
    ]);
    expect(project.tracks[0]).toMatchObject({
      kind: 'chip',
      preset: 17,
      role: 'arp',
      mixer: { volume: 50, state: 'solo' },
    });
    expect(project.tracks[0]?.name).toEqual(O.some('Sparkle'));
  });

  it('the drum track has no preset and no chip role', () => {
    const project = starting();
    expect(
      applyCommand(project, {
        kind: 'set-track-preset',
        track: trackIndex(7),
        preset: unwrap(parsePresetSlot(1)),
      }),
    ).toEqual(E.left({ kind: 'invalid-project', reason: 'the drum track has no preset' }));
    expect(
      applyCommand(project, { kind: 'set-track-role', track: trackIndex(7), role: 'bass' }),
    ).toEqual(E.left({ kind: 'invalid-project', reason: 'the drum track has no chip role' }));
  });

  it('writes a preset slot, and duplicate preset names are refused', () => {
    const state = {
      kind: 'occupied',
      preset: {
        name: id('square-lead'),
        voice: { kind: 'triangle' },
        volumeEnvelope: O.none,
        pitchEnvelope: O.none,
        arpeggio: O.none,
        vibrato: O.none,
      },
    } as const;
    const project = applyAll(starting(), [
      { kind: 'set-preset-slot', slot: unwrap(parsePresetSlot(64)), state },
    ]);
    expect(project.presets[64]).toEqual(state);
    expect(
      applyCommand(project, { kind: 'set-preset-slot', slot: unwrap(parsePresetSlot(65)), state }),
    ).toEqual(E.left({ kind: 'duplicate', field: 'preset.name', value: 'square-lead' }));
    expect(
      E.isRight(
        applyCommand(project, {
          kind: 'set-preset-slot',
          slot: unwrap(parsePresetSlot(64)),
          state: { kind: 'empty' },
        }),
      ),
    ).toBe(true);
  });

  it('adds, updates, and removes scenes, with index errors exact', () => {
    const project = applyAll(starting(), [
      { kind: 'add-scene', scene: { name: 'Verse', clips: [{ track: trackIndex(0), clip: id('lead-a') }] } },
      { kind: 'add-scene', scene: { name: 'Chorus', clips: [] } },
      { kind: 'update-scene', sceneIndex: 1, scene: { name: 'Final', clips: [] } },
    ]);
    expect(project.scenes.map((scene) => scene.name)).toEqual(['Verse', 'Final']);
    expect(applyAll(project, [{ kind: 'remove-scene', sceneIndex: 0 }]).scenes).toHaveLength(1);
    expect(applyCommand(project, { kind: 'remove-scene', sceneIndex: 2 })).toEqual(
      E.left({ kind: 'out-of-range', field: 'scene.index', value: 2, min: 0, max: 1 }),
    );
  });

  it('clears every reserved scene in one command, the song itself untouched', () => {
    // Scenes are reserved performance data with no editor yet, and a
    // clip one uses cannot be deleted, so a song that carries them -
    // a demo, say - needs one way out that is one undoable gesture,
    // not a removal a scene at a time through a screen that does not
    // exist. The clips, placements, and parts stand exactly as they
    // did; only the scenes go.
    const project = applyAll(starting(), [
      { kind: 'add-clip', clip: noteClip('scene-only', 1) },
      {
        kind: 'add-scene',
        scene: { name: 'Verse', clips: [{ track: trackIndex(0), clip: id('scene-only') }] },
      },
      { kind: 'add-scene', scene: { name: 'Chorus', clips: [] } },
    ]);
    // The trap, stated: the scene alone keeps its clip undeletable.
    expect(E.isLeft(applyCommand(project, { kind: 'remove-clip', clip: id('scene-only') }))).toBe(
      true,
    );
    const cleared = unwrap(applyCommand(project, { kind: 'clear-scenes' }));
    expect(cleared).toEqual({ ...project, scenes: [] });
    // And the clip the scenes held is deletable now.
    expect(
      unwrap(applyCommand(cleared, { kind: 'remove-clip', clip: id('scene-only') })).clips.map(
        (clip) => clip.id,
      ),
    ).toEqual(['lead-a', 'drums-a']);
    // A song with no scenes clears to itself, never an invented error.
    expect(unwrap(applyCommand(cleared, { kind: 'clear-scenes' }))).toEqual(cleared);
  });

  it('no command mutates the project it was given', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 40, max: 240 }), fc.string({ minLength: 1, maxLength: 40 }), (tempo, title) => {
        const project = starting();
        const before = JSON.stringify(project);
        applyCommand(project, { kind: 'set-tempo', tempo: unwrap(parseTempo(tempo)) });
        applyCommand(project, { kind: 'set-title', title });
        applyCommand(project, { kind: 'add-clip', clip: noteClip('extra', 1) });
        expect(JSON.stringify(project)).toBe(before);
      }),
    );
  }, 30_000);
});
