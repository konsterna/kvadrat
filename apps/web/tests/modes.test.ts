import { applyCommand } from '@kvadrat/domain/commands';
import type { Command } from '@kvadrat/domain/commands';
import { defaultMixer } from '@kvadrat/domain/preset';
import { isPresetSlot, parseBarCount, parsePercent } from '@kvadrat/domain/primitives';
import type { PresetSlot } from '@kvadrat/domain/primitives';
import type { Clip, Project } from '@kvadrat/domain/project';
import { createEmptyProject } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import {
  clipAuditionProject,
  defaultTemporarySound,
  temporarySoundStanding,
} from '../src/audio/clip-audition';
import { filterPresetSlots, newPreset, presetCommand, presetSlotViews } from '../src/presets/presets';
import { presetSlotsByUse, savePresetAs, trackSoundCommand } from '../src/presets/sounds';
import { sectionDefinitionRows } from '../src/sections/definitions';
import {
  APP_MODES,
  appModeOf,
  breadcrumbOf,
  modeChangePlayback,
  songPanelAfterModeChange,
  songTransportStanding,
  spaceActionOf,
} from '../src/state/modes';
import { idOf, trackOf, unwrap } from './arrange-fixtures';

/** One preset slot, through the domain predicate. */
const slotOf = (value: number): PresetSlot => {
  if (!isPresetSlot(value)) {
    throw new Error(`Fixture slot was refused: ${String(value)}`);
  }
  return value;
};

/** Applies one command, failing loudly where the domain refuses it. */
const applied = (project: Project, command: Command): Project =>
  unwrap(applyCommand(project, command));

/** An unplaced note clip and an unplaced pattern beside two presets. */
const song = (): Project => {
  const note: Clip = {
    kind: 'note',
    id: idOf('lead-a'),
    bars: unwrap(parseBarCount(2)),
    notes: [],
  };
  const drum: Clip = {
    kind: 'drum',
    id: idOf('beat-a'),
    bars: unwrap(parseBarCount(1)),
    hits: [],
  };
  return [
    presetCommand(slotOf(3), newPreset(idOf('bright'))),
    presetCommand(slotOf(9), newPreset(idOf('soft'))),
    { kind: 'add-clip', clip: note } as const,
    { kind: 'add-clip', clip: drum } as const,
  ].reduce<Project>(applied, unwrap(createEmptyProject('Modes')));
};

/** The clip a fixture names. */
const clipNamed = (project: Project, name: string): Clip => {
  const clip = project.clips.find((candidate) => candidate.id === name);
  if (clip === undefined) {
    throw new Error(`Fixture clip missing: ${name}`);
  }
  return clip;
};

describe('app modes', () => {
  it('states the four v1 modes in hierarchy order, with no loop mode', () => {
    expect(APP_MODES.map((entry) => entry.mode)).toEqual([
      'sounds',
      'clips',
      'sections',
      'song',
    ]);
    expect(APP_MODES.map((entry) => entry.label)).toEqual([
      'Sounds',
      'Clips',
      'Sections',
      'Song',
    ]);
  });

  it('parses a tab value and refuses anything else, the retired loop included', () => {
    expect(appModeOf('clips')).toEqual(O.some('clips'));
    expect(appModeOf('loop')).toEqual(O.none);
    expect(appModeOf('arrange')).toEqual(O.none);
    expect(appModeOf('')).toEqual(O.none);
  });

  it('stands the song transport in Song alone', () => {
    expect(APP_MODES.map((entry) => songTransportStanding(entry.mode))).toEqual([
      'hidden',
      'hidden',
      'hidden',
      'shown',
    ]);
  });

  it('stops song playback on leaving Song, and only then', () => {
    expect(modeChangePlayback('song', 'clips')).toBe('stop-song');
    expect(modeChangePlayback('song', 'sounds')).toBe('stop-song');
    expect(modeChangePlayback('song', 'sections')).toBe('stop-song');
    expect(modeChangePlayback('song', 'song')).toBe('keep');
    expect(modeChangePlayback('clips', 'song')).toBe('keep');
    expect(modeChangePlayback('clips', 'sections')).toBe('keep');
  });

  it('closes an open song panel on leaving Song, and only then', () => {
    expect(songPanelAfterModeChange('mixer', 'sounds')).toBe('none');
    expect(songPanelAfterModeChange('song', 'clips')).toBe('none');
    expect(songPanelAfterModeChange('mixer', 'sections')).toBe('none');
    expect(songPanelAfterModeChange('mixer', 'song')).toBe('mixer');
    expect(songPanelAfterModeChange('none', 'song')).toBe('none');
    expect(songPanelAfterModeChange('none', 'sounds')).toBe('none');
  });

  it('gives Space the standing mode its own sound, never an invisible song', () => {
    expect(spaceActionOf('song', 'none')).toBe('song-transport');
    expect(spaceActionOf('song', 'open')).toBe('song-transport');
    expect(spaceActionOf('sounds', 'none')).toBe('preset-audition');
    expect(spaceActionOf('clips', 'open')).toBe('clip-audition');
    expect(spaceActionOf('clips', 'none')).toBe('none');
    expect(spaceActionOf('sections', 'open')).toBe('part-audition');
    expect(spaceActionOf('sections', 'none')).toBe('none');
  });

  it('states a breadcrumb with and without a subject', () => {
    expect(breadcrumbOf('clips', O.none)).toEqual(['Clips']);
    expect(breadcrumbOf('clips', O.some('lead-a'))).toEqual(['Clips', 'lead-a']);
    expect(breadcrumbOf('song', O.some('Modes'))).toEqual(['Song', 'Modes']);
  });
});

describe('track sounds', () => {
  it('states a chip track preset and the drum kit as the one command each means', () => {
    const project = applied(song(), {
      kind: 'set-track-preset',
      track: trackOf(1),
      preset: slotOf(9),
    });
    const chip = project.tracks[1];
    const drums = project.tracks[7];
    if (chip === undefined || drums === undefined) {
      throw new Error('Fixture tracks missing');
    }
    expect(trackSoundCommand(project, chip, { kind: 'preset', preset: slotOf(3) })).toEqual(
      O.some({ kind: 'set-track-preset', track: 1, preset: 3 }),
    );
    // An empty slot is a stated choice too: silence by the model.
    expect(trackSoundCommand(project, chip, { kind: 'preset', preset: slotOf(200) })).toEqual(
      O.some({ kind: 'set-track-preset', track: 1, preset: 200 }),
    );
    const otherKit = project.drumKit === 'acoustic' ? 'electronic' : 'acoustic';
    expect(trackSoundCommand(project, drums, { kind: 'drum-kit', kit: otherKit })).toEqual(
      O.some({ kind: 'set-drum-kit', drumKit: otherKit }),
    );
  });

  it('states no command for the sound standing, or for the other kind of track', () => {
    const project = applied(song(), {
      kind: 'set-track-preset',
      track: trackOf(1),
      preset: slotOf(9),
    });
    const chip = project.tracks[1];
    const drums = project.tracks[7];
    if (chip === undefined || drums === undefined) {
      throw new Error('Fixture tracks missing');
    }
    // No command, so confirming what already stands is never an undo step.
    expect(trackSoundCommand(project, chip, { kind: 'preset', preset: slotOf(9) })).toEqual(O.none);
    expect(
      trackSoundCommand(project, drums, { kind: 'drum-kit', kit: project.drumKit }),
    ).toEqual(O.none);
    expect(trackSoundCommand(project, drums, { kind: 'preset', preset: slotOf(3) })).toEqual(O.none);
    expect(trackSoundCommand(project, chip, { kind: 'drum-kit', kit: 'electronic' })).toEqual(
      O.none,
    );
  });

  it('groups the slots a track picks from by use in the song, used first', () => {
    const project = [
      { kind: 'set-track-preset', track: trackOf(1), preset: slotOf(9) } as const,
      { kind: 'set-track-preset', track: trackOf(2), preset: slotOf(9) } as const,
      { kind: 'set-track-preset', track: trackOf(3), preset: slotOf(3) } as const,
    ].reduce<Project>(applied, song());
    const views = presetSlotViews(project, []);
    const groups = presetSlotsByUse(views);
    expect(groups.map((group) => group.use)).toEqual(['used-in-song', 'not-used']);
    // Slot order inside a group, and the empty slot the other chip
    // tracks still name counts as used: it is what they play.
    expect(groups[0]?.slots.map((view) => view.slot)).toEqual([0, 3, 9]);
    expect(groups[0]?.slots.find((view) => view.slot === 9)?.usedBy).toEqual([1, 2]);
    expect(groups[0]?.slots.find((view) => view.slot === 0)?.state.kind).toBe('empty');
    expect(groups[1]?.slots.every((view) => view.usedBy.length === 0)).toBe(true);
    expect(groups.reduce((total, group) => total + group.slots.length, 0)).toBe(256);
  });

  it('keeps the grouping under a search and a filing, stating no empty group', () => {
    const project = applied(song(), {
      kind: 'set-track-preset',
      track: trackOf(1),
      preset: slotOf(9),
    });
    const views = presetSlotViews(project, []);
    // A search landing on a used sound alone, and on an unused one.
    expect(presetSlotsByUse(filterPresetSlots(views, 'soft', 'occupied'))).toMatchObject([
      { use: 'used-in-song', slots: [{ slot: 9 }] },
    ]);
    expect(presetSlotsByUse(filterPresetSlots(views, 'bright', 'occupied'))).toMatchObject([
      { use: 'not-used', slots: [{ slot: 3 }] },
    ]);
    // The empty filing still separates the empty slot in use from
    // the empty slots nobody names, and no match states no group.
    const empty = presetSlotsByUse(filterPresetSlots(views, '', 'empty'));
    expect(empty.map((group) => group.use)).toEqual(['used-in-song', 'not-used']);
    expect(empty[0]?.slots.map((view) => view.slot)).toEqual([0]);
    expect(presetSlotsByUse(filterPresetSlots(views, 'no-such-sound', 'all'))).toEqual([]);
  });

  it('saves a preset as a named copy in the first empty slot, source untouched', () => {
    const project = song();
    const done = unwrap(savePresetAs(project, slotOf(3), 'bright-live'));
    expect(done.slot).toBe(0);
    const next = applied(project, done.command);
    expect(next.presets[0]).toMatchObject({
      kind: 'occupied',
      preset: { name: 'bright-live' },
    });
    expect(next.presets[3]).toEqual(project.presets[3]);
  });

  it('refuses an empty source, a taken name, and an unparsable name as data', () => {
    const project = song();
    expect(savePresetAs(project, slotOf(0), 'copy-a')).toEqual(
      E.left({ kind: 'empty-slot', slot: 0 }),
    );
    expect(savePresetAs(project, slotOf(3), 'soft')).toEqual(
      E.left({ kind: 'name-taken', name: 'soft' }),
    );
    const bad = savePresetAs(project, slotOf(3), 'Not A Name');
    expect(E.isLeft(bad) && bad.left.kind).toBe('invalid-name');
  });
});

describe('temporary clip audition', () => {
  it('defaults a note clip to a track source: the preferred fitting track, else the first', () => {
    const project = song();
    expect(defaultTemporarySound(project, clipNamed(project, 'lead-a'), O.some(trackOf(2)))).toEqual(
      O.some({ kind: 'track', track: 2 }),
    );
    // A drum track preferred for notes falls back rather than mismatching.
    expect(defaultTemporarySound(project, clipNamed(project, 'lead-a'), O.some(trackOf(7)))).toEqual(
      O.some({ kind: 'track', track: 0 }),
    );
  });

  it('defaults a pattern to a track source on the drum track', () => {
    const project = song();
    expect(defaultTemporarySound(project, clipNamed(project, 'beat-a'), O.none)).toEqual(
      O.some({ kind: 'track', track: 7 }),
    );
  });

  it('sounds a pattern through the chosen kit in the copy only, either way', () => {
    // An electronic song previewed acoustic is the loading case: the
    // copy states acoustic, which is what sends the shell to the
    // samples, refused by name where one did not arrive.
    const electronic = applied(song(), { kind: 'set-drum-kit', drumKit: 'electronic' });
    const acousticPreview = unwrap(
      clipAuditionProject(electronic, clipNamed(electronic, 'beat-a'), {
        kind: 'kit',
        kit: 'acoustic',
      }),
    );
    expect(acousticPreview.project.drumKit).toBe('acoustic');
    expect(electronic.drumKit).toBe('electronic');
    const acoustic = song();
    const electronicPreview = unwrap(
      clipAuditionProject(acoustic, clipNamed(acoustic, 'beat-a'), {
        kind: 'kit',
        kit: 'electronic',
      }),
    );
    expect(electronicPreview.project.drumKit).toBe('electronic');
    expect(acoustic.drumKit).toBe('acoustic');
    // A track source states no kit of its own, for either clip kind:
    // the copy keeps the song's kit, patterns included.
    const notes = unwrap(
      clipAuditionProject(electronic, clipNamed(electronic, 'lead-a'), {
        kind: 'track',
        track: trackOf(1),
      }),
    );
    expect(notes.project.drumKit).toBe('electronic');
    const pattern = unwrap(
      clipAuditionProject(electronic, clipNamed(electronic, 'beat-a'), {
        kind: 'track',
        track: trackOf(7),
      }),
    );
    expect(pattern.project.drumKit).toBe('electronic');
    expect(pattern.project.placements.every((entry) => entry.track === 7)).toBe(true);
  });

  it('builds a two-pass project holding only the unplaced clip, through its track', () => {
    const project = applied(song(), {
      kind: 'set-track-preset',
      track: trackOf(1),
      preset: slotOf(9),
    });
    const clip = clipNamed(project, 'lead-a');
    const audition = unwrap(
      clipAuditionProject(project, clip, { kind: 'track', track: trackOf(1) }),
    );
    expect(audition.clipTicks).toBe(3840);
    expect(audition.project.clips.map((entry) => entry.id)).toEqual(['lead-a']);
    expect(audition.project.sequence).toHaveLength(2);
    expect(audition.project.placements).toHaveLength(2);
    expect(audition.project.placements.every((entry) => entry.track === 1)).toBe(true);
    // The track source hears the track as the song states it: its
    // own preset slot, no other substituted.
    const track = audition.project.tracks.find((entry) => entry.index === 1);
    expect(track).toMatchObject({ kind: 'chip', preset: 9 });
    // The song itself is untouched: no placement was invented in it.
    expect(project.placements).toEqual([]);
  });

  it('seats a preset source on the first chip track, on the default mixer', () => {
    const base = song();
    const first = base.tracks[0];
    if (first === undefined) {
      throw new Error('Fixture track missing');
    }
    // The first chip track stands somewhere of its own in the mix -
    // a place, a level, a preset - none of which a preset hearing
    // claims: the seat is neutral, only the sound is tried.
    const placed = applied(base, {
      kind: 'set-track-preset',
      track: trackOf(0),
      preset: slotOf(3),
    });
    const project = applied(placed, {
      kind: 'set-track-mixer',
      track: trackOf(0),
      mixer: { ...first.mixer, state: 'muted', volume: unwrap(parsePercent(40)) },
    });
    const clip = clipNamed(project, 'lead-a');
    const audition = unwrap(clipAuditionProject(project, clip, { kind: 'preset', preset: slotOf(9) }));
    expect(audition.project.placements).toHaveLength(2);
    expect(audition.project.placements.every((entry) => entry.track === 0)).toBe(true);
    const carrier = audition.project.tracks.find((entry) => entry.index === 0);
    expect(carrier).toMatchObject({ kind: 'chip', preset: 9 });
    expect(carrier?.mixer).toEqual(defaultMixer());
    // A preset source states no kit: the copy keeps the song's.
    expect(audition.project.drumKit).toBe(project.drumKit);
    // The song itself is untouched: its track keeps its place.
    expect(project.tracks[0]?.mixer.state).toBe('muted');
    expect(project.tracks[0]).toMatchObject({ kind: 'chip', preset: 3 });
  });

  it('unmutes every track in the audition copy only', () => {
    const base = song();
    const track = base.tracks[1];
    if (track === undefined) {
      throw new Error('Fixture track missing');
    }
    const project = applied(base, {
      kind: 'set-track-mixer',
      track: trackOf(1),
      mixer: { ...track.mixer, state: 'muted' },
    });
    const audition = unwrap(
      clipAuditionProject(project, clipNamed(project, 'lead-a'), {
        kind: 'track',
        track: trackOf(1),
      }),
    );
    expect(audition.project.tracks.every((entry) => entry.mixer.state === 'on')).toBe(true);
    expect(project.tracks[1]?.mixer.state).toBe('muted');
  });

  it('refuses a source with no carrier for the clip', () => {
    const project = song();
    expect(
      clipAuditionProject(project, clipNamed(project, 'lead-a'), {
        kind: 'track',
        track: trackOf(7),
      }),
    ).toEqual(E.left({ kind: 'track-mismatch', clip: 'lead-a' }));
    expect(
      clipAuditionProject(project, clipNamed(project, 'beat-a'), {
        kind: 'track',
        track: trackOf(0),
      }),
    ).toEqual(E.left({ kind: 'track-mismatch', clip: 'beat-a' }));
    expect(
      clipAuditionProject(project, clipNamed(project, 'lead-a'), { kind: 'kit', kit: 'acoustic' }),
    ).toEqual(E.left({ kind: 'track-mismatch', clip: 'lead-a' }));
    expect(
      clipAuditionProject(project, clipNamed(project, 'beat-a'), {
        kind: 'preset',
        preset: slotOf(3),
      }),
    ).toEqual(E.left({ kind: 'track-mismatch', clip: 'beat-a' }));
  });

  it('states the standing of each source: an empty slot silent, a kit always sounding', () => {
    const project = song();
    // A preset source states its own slot: slot 0 is empty in the
    // fixture, slot 3 occupied.
    expect(temporarySoundStanding(project, { kind: 'preset', preset: slotOf(0) })).toBe(
      'empty-slot',
    );
    expect(temporarySoundStanding(project, { kind: 'preset', preset: slotOf(3) })).toBe('sounding');
    // A track source states the slot its track carries: track 1
    // carries the empty slot 0 until the song gives it slot 3.
    expect(temporarySoundStanding(project, { kind: 'track', track: trackOf(1) })).toBe(
      'empty-slot',
    );
    const sounded = applied(project, {
      kind: 'set-track-preset',
      track: trackOf(1),
      preset: slotOf(3),
    });
    expect(temporarySoundStanding(sounded, { kind: 'track', track: trackOf(1) })).toBe('sounding');
    // The drum track and a kit always sound.
    expect(temporarySoundStanding(project, { kind: 'track', track: trackOf(7) })).toBe('sounding');
    expect(temporarySoundStanding(project, { kind: 'kit', kit: 'electronic' })).toBe('sounding');
  });
});

describe('section definitions', () => {
  it('states each part with its bars, placements, and instance count', () => {
    const project = song();
    const rows = sectionDefinitionRows(project);
    expect(rows).toHaveLength(project.sectionDefinitions.length);
    expect(rows[0]?.instances).toBe(
      project.sequence.filter((entry) => entry.section === rows[0]?.definition.id).length,
    );
    expect(rows[0]?.placements).toBe(rows[0]?.definition.placements.length);
  });
});
