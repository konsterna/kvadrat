import type { Command } from '@kvadrat/domain/commands';
import { applyCommand } from '@kvadrat/domain/commands';
import { parseBarCount, parseBarNumber } from '@kvadrat/domain/primitives';
import type { Clip, Project } from '@kvadrat/domain/project';
import { createEmptyProject, createProject } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import {
  clearSectionChordsCommand,
  definitionUsage,
  duplicateSectionDefinition,
  duplicateSectionPlacementCommand,
  editSectionDefinitionCommand,
  newSectionDefinition,
  partAuditionProject,
  placeClipInSectionCommand,
  removeSectionDefinitionCommand,
  sectionPlacementCommand,
} from '../src/sections/parts';
import {
  clipFitsAt,
  duplicateInstance,
  exceptionCell,
  instanceRows,
  insertInstance,
  labelInstanceCommand,
  overrideClips,
  overrideCommand,
  partSoundsAt,
  placementBadge,
  removeInstanceCommand,
  silenceInstanceCommands,
} from '../src/sections/sequence';
import { freshIdentifier } from '../src/state/editor-state';
import { durationOf, idOf, tickOf, trackOf, unwrap } from './arrange-fixtures';

/** One 4/4 bar in ticks. */
const BAR = 1920;

/** Applies a command a reading stated, failing loudly where it refuses. */
const applied = (project: Project, command: Either<string, Command> | Command): Project =>
  unwrap(applyCommand(project, '_tag' in command ? unwrap(command) : command));

/**
 * A chorus sequenced three times (plain, exceptions, dropped) and an
 * unused outro, so usage, badges, and refusals judge real returns.
 */
const song = (): Project => {
  const empty = unwrap(createEmptyProject('Parts'));
  return unwrap(
    createProject({
      ...empty,
      clips: [
        { kind: 'note', id: idOf('hook'), bars: unwrap(parseBarCount(2)), notes: [] },
        { kind: 'note', id: idOf('hook-b'), bars: unwrap(parseBarCount(1)), notes: [] },
        { kind: 'drum', id: idOf('beat'), bars: unwrap(parseBarCount(1)), hits: [] },
        { kind: 'drum', id: idOf('fill'), bars: unwrap(parseBarCount(1)), hits: [] },
      ],
      sectionDefinitions: [
        {
          id: idOf('chorus'),
          name: 'Chorus',
          bars: unwrap(parseBarCount(4)),
          chords: O.some([
            [{ kind: 'chord', chord: { root: 0, quality: 'major', bass: O.none } }],
            [{ kind: 'continuation' }],
            [{ kind: 'continuation' }],
            [{ kind: 'no-chord' }],
          ]),
          placements: [
            { id: idOf('lead-1'), track: trackOf(0), clip: idOf('hook'), start: tickOf(0), offset: tickOf(0), length: durationOf(2 * BAR) },
            { id: idOf('lead-2'), track: trackOf(0), clip: idOf('hook'), start: tickOf(2 * BAR), offset: tickOf(0), length: durationOf(2 * BAR) },
            { id: idOf('drums-1'), track: trackOf(7), clip: idOf('beat'), start: tickOf(0), offset: tickOf(0), length: durationOf(BAR) },
          ],
        },
        {
          id: idOf('section-1'),
          name: 'Outro',
          bars: unwrap(parseBarCount(2)),
          chords: O.none,
          placements: [],
        },
      ],
      sequence: [
        { id: idOf('i-1'), section: idOf('chorus'), name: O.none, overrides: [], silencedTracks: [] },
        {
          id: idOf('i-2'),
          section: idOf('chorus'),
          name: O.some('Chorus 2'),
          overrides: [
            { track: trackOf(7), bar: unwrap(parseBarNumber(4)), clip: O.some(idOf('fill')) },
            { track: trackOf(0), bar: unwrap(parseBarNumber(2)), clip: O.none },
          ],
          silencedTracks: [],
        },
        { id: idOf('i-3'), section: idOf('chorus'), name: O.none, overrides: [], silencedTracks: [trackOf(0), trackOf(7)] },
      ],
    }),
  );
};

describe('section parts, purely', () => {
  it('states where a part returns, by position, bar, and label', () => {
    expect(definitionUsage(song(), idOf('chorus')).map((use) => [use.position, use.startBar, use.label])).toEqual([
      [1, 1, 'Chorus'],
      [2, 5, 'Chorus 2'],
      [3, 9, 'Chorus'],
    ]);
    expect(definitionUsage(song(), idOf('section-1'))).toEqual([]);
  });

  it('fresh identifiers avoid definitions, instances, and definition placements', () => {
    expect(freshIdentifier(song(), 'section')).toBe('section-2');
    expect(freshIdentifier(song(), 'i')).toBe('i-4');
    expect(freshIdentifier(song(), 'lead')).toBe('lead-3');
  });

  it('creates and duplicates a part with globally fresh placement ids', () => {
    const made = newSectionDefinition(song());
    expect(made.definition).toMatchObject({ id: 'section-2', bars: 4, placements: [] });
    expect(applied(song(), made.command).sectionDefinitions).toHaveLength(3);
    const copy = unwrap(duplicateSectionDefinition(song(), idOf('chorus')));
    expect(copy.definition.name).toBe('Chorus copy');
    const next = applied(song(), copy.command);
    const ids = next.sectionDefinitions.flatMap((section) => section.placements.map((p) => p.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(copy.definition.placements.map((p) => [p.clip, p.start])).toEqual(
      song().sectionDefinitions[0]?.placements.map((p) => [p.clip, p.start]),
    );
    expect(E.isLeft(duplicateSectionDefinition(song(), idOf('missing')))).toBe(true);
  });

  it('refuses deleting a used part naming its uses, and deletes an unused one', () => {
    const refused = removeSectionDefinitionCommand(song(), idOf('chorus'));
    expect(E.isLeft(refused) ? refused.left : '').toContain('#2 "Chorus 2" at bar 5');
    expect(applied(song(), removeSectionDefinitionCommand(song(), idOf('section-1'))).sectionDefinitions).toHaveLength(1);
  });

  it('renames and resizes in one command, chords following the bars', () => {
    const next = applied(song(), editSectionDefinitionCommand(song(), idOf('chorus'), 'Hook', 6));
    expect(next.sectionDefinitions[0]).toMatchObject({ name: 'Hook', bars: 6 });
    const chords = next.sectionDefinitions[0]?.chords;
    expect(chords !== undefined && O.isSome(chords) ? chords.value : []).toHaveLength(6);
    expect(E.isLeft(editSectionDefinitionCommand(song(), idOf('chorus'), 'Hook', 0))).toBe(true);
    const clear = clearSectionChordsCommand(song(), idOf('chorus'));
    if (clear === undefined) {
      throw new Error('clear chords missing');
    }
    const cleared = applied(song(), clear);
    expect(cleared.sectionDefinitions[0]?.chords).toEqual(O.none);
    expect(clearSectionChordsCommand(song(), idOf('missing'))).toBeUndefined();
  });

  it('places relative to the part and translates drag commands into the part', () => {
    const placed = placeClipInSectionCommand(song(), idOf('chorus'), idOf('hook-b'), trackOf(1), tickOf(BAR));
    expect(placed).toMatchObject({ kind: 'place-in-section', section: 'chorus', placement: { start: BAR, length: BAR } });
    const placement = song().sectionDefinitions[0]?.placements[0];
    if (placement === undefined) {
      throw new Error('fixture placement missing');
    }
    expect(
      sectionPlacementCommand(idOf('chorus'), placement, {
        kind: 'move-placement', placement: placement.id, track: trackOf(1), start: tickOf(BAR),
      }),
    ).toEqual({ kind: 'update-section-placement', section: 'chorus', placement: { ...placement, track: 1, start: BAR } });
    expect(
      sectionPlacementCommand(idOf('chorus'), placement, {
        kind: 'set-placement-span', placement: placement.id, start: tickOf(BAR), offset: tickOf(BAR), length: durationOf(BAR),
      }),
    ).toMatchObject({ kind: 'update-section-placement', placement: { start: BAR, offset: BAR, length: BAR } });
    expect(
      sectionPlacementCommand(idOf('chorus'), placement, {
        kind: 'duplicate-placement', source: placement.id, id: idOf('lead-9'), track: trackOf(1), start: tickOf(0),
      }),
    ).toMatchObject({ kind: 'place-in-section', placement: { id: 'lead-9', track: 1 } });
    expect(duplicateSectionPlacementCommand(song(), idOf('chorus'), placement)).toMatchObject({
      kind: 'place-in-section', placement: { start: 2 * BAR },
    });
  });

  it('builds a two-pass part-only audition that never rewrites the song', () => {
    const project = song();
    const audition = unwrap(partAuditionProject(project, idOf('chorus')));
    expect(audition.clipTicks).toBe(4 * BAR);
    expect(audition.project.sectionDefinitions.map((s) => s.id)).toEqual(['chorus']);
    expect(audition.project.sequence).toHaveLength(2);
    expect(audition.project.scenes).toEqual([]);
    expect(project.sequence).toHaveLength(3);
    expect(E.isLeft(partAuditionProject(project, idOf('missing')))).toBe(true);
  });
});

describe('the song sequence, purely', () => {
  it('rows carry labels, start bars, and exception badges', () => {
    const rows = instanceRows(song());
    expect(rows.map((row) => [row.label, row.startBar, row.definition.id])).toEqual([
      ['Chorus', 1, 'chorus'],
      ['Chorus 2', 5, 'chorus'],
      ['Chorus', 9, 'chorus'],
    ]);
    expect(rows[0]?.badges).toEqual([]);
    expect(rows[1]?.badges).toEqual(['2 overrides']);
    expect(rows[2]?.badges).toEqual(['2 silenced']);
    expect(rows[2]?.exceptionCount).toBe(2);
  });

  it('inserts and duplicates instances, exceptions copied, after the source', () => {
    const inserted = insertInstance(song(), idOf('section-1'), O.some(1));
    expect(applied(song(), inserted.command).sequence.map((i) => i.id)).toEqual(['i-1', inserted.instance.id, 'i-2', 'i-3']);
    const copy = unwrap(duplicateInstance(song(), idOf('i-2')));
    const next = applied(song(), copy.command);
    expect(next.sequence.map((i) => i.id)).toEqual(['i-1', 'i-2', copy.instance.id, 'i-3']);
    expect(copy.instance.overrides).toEqual(song().sequence[1]?.overrides);
    expect(copy.instance.name).toEqual(O.some('Chorus 2 copy'));
    expect(E.isLeft(duplicateInstance(song(), idOf('missing')))).toBe(true);
  });

  it('labels, with empty text clearing the label', () => {
    expect(labelInstanceCommand(idOf('i-1'), ' Final ')).toEqual({
      kind: 'set-instance-label', instance: 'i-1', name: O.some('Final'),
    });
    expect(labelInstanceCommand(idOf('i-2'), '  ')).toEqual({
      kind: 'set-instance-label', instance: 'i-2', name: O.none,
    });
  });

  it('silencing a track clears its overrides first, so a drop is one press', () => {
    expect(silenceInstanceCommands(song(), idOf('i-2'), trackOf(7), 'silenced')).toEqual([
      { kind: 'clear-instance-override', instance: 'i-2', track: 7, bar: 4 },
      { kind: 'set-instance-silence', instance: 'i-2', track: 7, state: 'silenced' },
    ]);
    expect(silenceInstanceCommands(song(), idOf('i-3'), trackOf(7), 'sounding')).toEqual([
      { kind: 'set-instance-silence', instance: 'i-3', track: 7, state: 'sounding' },
    ]);
  });

  it('states per-bar replacement and silence overrides, refusing no bar', () => {
    expect(overrideCommand(idOf('i-1'), trackOf(7), 4, O.some(idOf('fill')))).toEqual(
      E.right({ kind: 'set-instance-override', instance: 'i-1', override: { track: 7, bar: 4, clip: O.some('fill') } }),
    );
    expect(overrideCommand(idOf('i-1'), trackOf(0), 2, O.none)).toMatchObject({ _tag: 'Right' });
    expect(E.isLeft(overrideCommand(idOf('i-1'), trackOf(0), 0, O.none))).toBe(true);
    expect(overrideClips(song(), trackOf(7)).map((clip) => clip.id)).toEqual(['beat', 'fill']);
    expect(overrideClips(song(), trackOf(0)).map((clip) => clip.id)).toEqual(['hook', 'hook-b']);
  });

  it('reads one grid cell: the part whole, a silence, or the replacing clip', () => {
    const project = song();
    const plain = project.sequence[0];
    const excepted = project.sequence[1];
    if (plain === undefined || excepted === undefined) {
      throw new Error('fixture instances missing');
    }
    expect(exceptionCell(plain, trackOf(0), 1)).toEqual({ kind: 'part' });
    expect(exceptionCell(excepted, trackOf(0), 1)).toEqual({ kind: 'part' });
    expect(exceptionCell(excepted, trackOf(0), 2)).toEqual({ kind: 'silence' });
    expect(exceptionCell(excepted, trackOf(7), 4)).toEqual({ kind: 'clip', clip: 'fill' });
    expect(exceptionCell(excepted, trackOf(7), 3)).toEqual({ kind: 'part' });
  });

  it('fits a clip at a bar only where its bars reach no further than the part ends', () => {
    const project = song();
    const chorus = project.sectionDefinitions[0];
    const outro = project.sectionDefinitions[1];
    const hook = project.clips.find((clip) => clip.id === idOf('hook'));
    const hookB = project.clips.find((clip) => clip.id === idOf('hook-b'));
    if (chorus === undefined || outro === undefined || hook === undefined || hookB === undefined) {
      throw new Error('fixture parts or clips missing');
    }
    // Room to spare in the four-bar chorus, and an exact fit
    // standing in its last two bars.
    expect(clipFitsAt(chorus, 1, hook)).toBe(true);
    expect(clipFitsAt(chorus, 3, hook)).toBe(true);
    // One bar over: at the last bar the two-bar hook would cross
    // the part's end, which the model forbids.
    expect(clipFitsAt(chorus, 4, hook)).toBe(false);
    // A one-bar clip fits at the last bar; the hook fills the
    // two-bar outro exactly from its first bar and no later.
    expect(clipFitsAt(chorus, 4, hookB)).toBe(true);
    expect(clipFitsAt(outro, 1, hook)).toBe(true);
    expect(clipFitsAt(outro, 2, hook)).toBe(false);
    // A clip longer than the part fits at no bar of it.
    const long: Clip = { kind: 'note', id: idOf('long'), bars: unwrap(parseBarCount(8)), notes: [] };
    expect(clipFitsAt(chorus, 1, long)).toBe(false);
    expect(clipFitsAt(outro, 1, long)).toBe(false);
  });

  it('reads where the part itself sounds, bar by bar and track by track', () => {
    const project = song();
    const chorus = project.sectionDefinitions[0];
    const outro = project.sectionDefinitions[1];
    if (chorus === undefined || outro === undefined) {
      throw new Error('fixture definitions missing');
    }
    const { timeSignature } = project;
    // The lead sounds in every chorus bar (two 2-bar placements);
    // the drums sound in bar 1 alone; track 2 never sounds.
    expect(partSoundsAt(chorus, timeSignature, trackOf(0), 1)).toBe(true);
    expect(partSoundsAt(chorus, timeSignature, trackOf(0), 3)).toBe(true);
    expect(partSoundsAt(chorus, timeSignature, trackOf(0), 4)).toBe(true);
    expect(partSoundsAt(chorus, timeSignature, trackOf(7), 1)).toBe(true);
    expect(partSoundsAt(chorus, timeSignature, trackOf(7), 2)).toBe(false);
    expect(partSoundsAt(chorus, timeSignature, trackOf(1), 1)).toBe(false);
    expect(partSoundsAt(outro, timeSignature, trackOf(0), 1)).toBe(false);
  });

  it('badges expanded blocks by provenance, and keeps one instance standing', () => {
    const expanded = song().placements;
    expect(expanded.filter((p) => placementBadge(p) === 'override').length).toBeGreaterThan(0);
    expect(expanded.filter((p) => p.origin === 'section').every((p) => placementBadge(p) === undefined)).toBe(true);
    expect(E.isRight(removeInstanceCommand(song(), idOf('i-1')))).toBe(true);
    const alone = applied(applied(song(), removeInstanceCommand(song(), idOf('i-1'))), { kind: 'remove-instance', instance: idOf('i-2') });
    expect(E.isLeft(removeInstanceCommand(alone, idOf('i-3')))).toBe(true);
  });
});
