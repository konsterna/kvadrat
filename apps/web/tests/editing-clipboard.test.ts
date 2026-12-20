import { applyCommand } from '@kvadrat/domain/commands';
import { parseBarCount } from '@kvadrat/domain/primitives';
import type { DrumHit, Project } from '@kvadrat/domain/project';
import { createEmptyProject, createProject } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import type { DrumClip } from '../src/drums/steps';
import type { Clipboard } from '../src/editing/clipboard';
import {
  clearDrumBar,
  clearDrumRow,
  clipboardKeyOf,
  clipboardWords,
  copyClip,
  copyDrumAll,
  copyDrumBar,
  copyDrumRow,
  copyInstance,
  copyNotes,
  copyPlacements,
  copySection,
  duplicateDrumBar,
  EMPTY_CLIPBOARD,
  pasteClip,
  pasteDrumHits,
  pasteInstance,
  pasteIntoSection,
  pasteNotes,
  pasteSection,
  renderClipboardError,
} from '../src/editing/clipboard';
import { contextMenuApplies } from '../src/state/keyboard-guard';
import { durationOf, FOUR_FOUR, idOf, tickOf, trackOf, unwrap } from './arrange-fixtures';
import { noteClipOf, noteOf, plainNote, selectionOfNumbers, velocityOf } from './piano-roll-fixtures';

/** One 4/4 bar in ticks. */
const BAR = 1920;

/** One drum hit from plain numbers. */
const hitOf = (sound: DrumHit['sound'], start: number, velocity = 100): DrumHit => ({
  sound,
  start: tickOf(start),
  velocity: velocityOf(velocity),
});

/** One drum clip, four bars of `beat` unless a test states its bars. */
const drumClipOf = (hits: readonly DrumHit[], bars = 4): DrumClip => ({
  kind: 'drum',
  id: idOf('beat'),
  bars: unwrap(parseBarCount(bars)),
  hits,
});

/**
 * A chorus with a lead block and a drum block, an empty outro, and
 * the chorus sequenced twice, so paste refusals judge real room.
 */
const song = (): Project => {
  const empty = unwrap(createEmptyProject('Clipboard'));
  return unwrap(
    createProject({
      ...empty,
      clips: [
        { kind: 'note', id: idOf('hook'), bars: unwrap(parseBarCount(2)), notes: [] },
        { kind: 'drum', id: idOf('beat'), bars: unwrap(parseBarCount(1)), hits: [] },
      ],
      sectionDefinitions: [
        {
          id: idOf('chorus'),
          name: 'Chorus',
          bars: unwrap(parseBarCount(4)),
          chords: O.none,
          placements: [
            { id: idOf('lead-1'), track: trackOf(0), clip: idOf('hook'), start: tickOf(0), offset: tickOf(0), length: durationOf(2 * BAR) },
            { id: idOf('drums-1'), track: trackOf(7), clip: idOf('beat'), start: tickOf(0), offset: tickOf(0), length: durationOf(BAR) },
          ],
        },
        {
          id: idOf('outro'),
          name: 'Outro',
          bars: unwrap(parseBarCount(2)),
          chords: O.none,
          placements: [],
        },
      ],
      sequence: [
        { id: idOf('i-1'), section: idOf('chorus'), name: O.some('Chorus 1'), overrides: [], silencedTracks: [trackOf(7)] },
        { id: idOf('i-2'), section: idOf('outro'), name: O.none, overrides: [], silencedTracks: [] },
      ],
    }),
  );
};

/** The chorus definition of the fixture song. */
const chorus = (project: Project) => {
  const found = project.sectionDefinitions.find((section) => section.id === 'chorus');
  if (found === undefined) {
    throw new Error('chorus missing');
  }
  return found;
};

describe('the clipboard, purely', () => {
  it('copies selected notes by relative offset and pastes them whole at a tick', () => {
    const clip = noteClipOf(
      [noteOf({ pitch: 60, start: 480 }), noteOf({ pitch: 64, start: 960, duration: 240 }), noteOf({ pitch: 50, start: 0 })],
      4,
    );
    const held = unwrap(copyNotes(clip, selectionOfNumbers([0, 1])));
    expect(held).toMatchObject({ kind: 'notes' });
    expect(clipboardWords(held)).toBe('2 notes');
    const edit = unwrap(pasteNotes(FOUR_FOUR, clip, held, tickOf(2 * BAR)));
    expect(edit.command.kind).toBe('replace-clip');
    expect(edit.clip.notes.slice(3).map(plainNote)).toEqual([
      { pitch: 60, start: 2 * BAR, duration: 120, velocity: 100 },
      { pitch: 64, start: 2 * BAR + 480, duration: 240, velocity: 100 },
    ]);
    // The copies stand selected, the originals untouched in place.
    expect(edit.selection.indices).toEqual([3, 4]);
    expect(edit.clip.notes.slice(0, 3)).toEqual(clip.notes);
  });

  it('refuses a note paste past the clip end whole, and an empty copy by name', () => {
    const clip = noteClipOf([noteOf({ start: 0, duration: BAR })], 2);
    const held = unwrap(copyNotes(clip, selectionOfNumbers([0])));
    const refused = pasteNotes(FOUR_FOUR, clip, held, tickOf(BAR + 480));
    expect(E.isLeft(refused) ? refused.left : undefined).toEqual({
      kind: 'notes-outside-clip',
      clipLength: 2 * BAR,
    });
    expect(E.isLeft(refused) ? renderClipboardError(refused.left) : '').toContain('would not fit');
    expect(copyNotes(clip, selectionOfNumbers([]))).toEqual(E.left({ kind: 'empty-fragment' }));
    expect(copyNotes(clip, selectionOfNumbers([9]))).toEqual(E.left({ kind: 'empty-fragment' }));
  });

  it('refuses pasting the wrong kind, naming what stands held', () => {
    const clip = noteClipOf([], 2);
    const refused = pasteNotes(FOUR_FOUR, clip, EMPTY_CLIPBOARD, tickOf(0));
    expect(E.isLeft(refused) ? refused.left.kind : '').toBe('wrong-kind');
    expect(E.isLeft(refused) ? renderClipboardError(refused.left) : '').toContain('nothing');
    const instance = copyInstance(song().sequence[0] ?? { id: idOf('i-9'), section: idOf('chorus'), name: O.none, overrides: [], silencedTracks: [] });
    const wrong = pasteNotes(FOUR_FOUR, clip, instance, tickOf(0));
    expect(E.isLeft(wrong) ? renderClipboardError(wrong.left) : '').toContain('an instance');
  });

  it('copies one drum bar, one row, and all hits, each with its anchor', () => {
    const clip = drumClipOf([
      hitOf('kick', 0),
      hitOf('snare', 960),
      hitOf('kick', BAR + 480),
      hitOf('kick', 3 * BAR),
    ]);
    const bar = unwrap(copyDrumBar(FOUR_FOUR, clip, 0));
    expect(bar).toMatchObject({ kind: 'drum-hits', anchor: 'bar' });
    expect(clipboardWords(bar)).toBe('2 drum hits');
    const row = unwrap(copyDrumRow(clip, 'kick'));
    expect(row).toMatchObject({ kind: 'drum-hits', anchor: 'clip' });
    expect(clipboardWords(row)).toBe('3 drum hits');
    expect(clipboardWords(unwrap(copyDrumAll(clip)))).toBe('4 drum hits');
    expect(copyDrumBar(FOUR_FOUR, clip, 2)).toEqual(E.left({ kind: 'empty-fragment' }));
    expect(copyDrumRow(clip, 'clap')).toEqual(E.left({ kind: 'empty-fragment' }));
  });

  it('pastes drum hits replacing the same sound at the same tick, keeping the rest', () => {
    const clip = drumClipOf([hitOf('kick', 0, 127), hitOf('snare', 960), hitOf('kick', 2 * BAR, 60), hitOf('clap', 2 * BAR + 480)]);
    const held = unwrap(copyDrumBar(FOUR_FOUR, clip, 0));
    const edit = unwrap(pasteDrumHits(FOUR_FOUR, clip, held, tickOf(2 * BAR)));
    expect(edit.command.kind).toBe('replace-clip');
    // The kick standing there takes the copied velocity, the clap
    // nobody copied over stands, and no hit is stated twice.
    expect(edit.clip.hits.map((hit) => [hit.sound, hit.start, hit.velocity])).toEqual([
      ['kick', 0, 127],
      ['snare', 960, 100],
      ['clap', 2 * BAR + 480, 100],
      ['kick', 2 * BAR, 127],
      ['snare', 2 * BAR + 960, 100],
    ]);
    const refused = pasteDrumHits(FOUR_FOUR, clip, held, tickOf(4 * BAR - 480));
    expect(E.isLeft(refused) ? refused.left.kind : '').toBe('hits-outside-clip');
  });

  it('clears and duplicates a drum bar and a row as one command each', () => {
    const clip = drumClipOf([hitOf('kick', 0), hitOf('snare', BAR), hitOf('kick', BAR + 480)]);
    const cleared = clearDrumBar(FOUR_FOUR, clip, 1);
    expect(O.isSome(cleared) ? cleared.value.clip.hits : []).toEqual([hitOf('kick', 0)]);
    expect(clearDrumBar(FOUR_FOUR, clip, 3)).toEqual(O.none);
    const row = clearDrumRow(clip, 'kick');
    expect(O.isSome(row) ? row.value.clip.hits : []).toEqual([hitOf('snare', BAR)]);
    const doubled = unwrap(duplicateDrumBar(FOUR_FOUR, clip, 0));
    expect(doubled.clip.hits).toContainEqual(hitOf('kick', BAR));
    // The last bar has no next bar inside the clip.
    expect(E.isLeft(duplicateDrumBar(FOUR_FOUR, drumClipOf([hitOf('kick', 3 * BAR)]), 3))).toBe(true);
  });

  it('copies a clip whole and pastes it under a fresh identifier', () => {
    const project = song();
    const hook = project.clips[0];
    if (hook === undefined) {
      throw new Error('hook missing');
    }
    const held = copyClip(hook);
    expect(clipboardWords(held)).toBe('clip "hook"');
    const made = unwrap(pasteClip(project, held));
    expect(made.clip.id).toBe('hook-copy-1');
    expect(made.command).toEqual({ kind: 'add-clip', clip: made.clip });
    expect(unwrap(applyCommand(project, made.command)).clips).toHaveLength(3);
  });

  it('pastes blocks into a part as one command, fresh ids, tracks shifted together', () => {
    const project = song();
    const held = unwrap(copyPlacements(chorus(project).placements.slice(0, 1)));
    expect(clipboardWords(held)).toBe('1 block');
    const made = unwrap(
      pasteIntoSection(project, idOf('chorus'), held, { start: tickOf(2 * BAR), track: O.some(trackOf(2)) }),
    );
    expect(made.command.kind).toBe('update-section-definition');
    expect(made.placements.map((p) => [p.clip, p.track, p.start, p.length])).toEqual([
      ['hook', 2, 2 * BAR, 2 * BAR],
    ]);
    expect(made.placements[0]?.id).not.toBe('lead-1');
    const next = unwrap(applyCommand(project, made.command));
    expect(chorus(next).placements).toHaveLength(3);
  });

  it('pastes several blocks whole or refuses the whole fragment', () => {
    const project = song();
    const held = unwrap(copyPlacements(chorus(project).placements));
    // Into the empty outro at its start, tracks standing: two blocks,
    // one command, ids fresh past each other.
    const made = unwrap(
      pasteIntoSection(project, idOf('outro'), held, { start: tickOf(0), track: O.none }),
    );
    expect(made.placements).toHaveLength(2);
    expect(new Set(made.placements.map((p) => p.id)).size).toBe(2);
    // One bar in, the two-bar lead runs past the outro: refused whole.
    const past = pasteIntoSection(project, idOf('outro'), held, { start: tickOf(BAR), track: O.none });
    expect(E.isLeft(past) ? past.left.kind : '').toBe('placements-outside-part');
    // Shifted down, the drum block leaves the eight tracks.
    const down = pasteIntoSection(project, idOf('outro'), held, { start: tickOf(0), track: O.some(trackOf(1)) });
    expect(E.isLeft(down) ? down.left.kind : '').toBe('track-outside-song');
    // Overlap stays the domain's judgment on the one command.
    const onto = unwrap(
      pasteIntoSection(project, idOf('chorus'), held, { start: tickOf(0), track: O.none }),
    );
    expect(E.isLeft(applyCommand(project, onto.command))).toBe(true);
    expect(copyPlacements([])).toEqual(E.left({ kind: 'empty-fragment' }));
  });

  it('places a copied clip where blocks paste, and refuses one deleted since', () => {
    const project = song();
    const hook = project.clips[0];
    if (hook === undefined) {
      throw new Error('hook missing');
    }
    const made = unwrap(
      pasteIntoSection(project, idOf('outro'), copyClip(hook), { start: tickOf(0), track: O.some(trackOf(1)) }),
    );
    expect(made.placements.map((p) => [p.clip, p.track, p.length])).toEqual([['hook', 1, 2 * BAR]]);
    const gone: Clipboard = { kind: 'clip', clip: { ...hook, id: idOf('deleted') } };
    const refused = pasteIntoSection(project, idOf('outro'), gone, { start: tickOf(0), track: O.some(trackOf(1)) });
    expect(E.isLeft(refused) ? refused.left : undefined).toEqual({ kind: 'clip-missing', clip: 'deleted' });
  });

  it('pastes an instance with its exceptions, fresh id, where it is asked', () => {
    const project = song();
    const first = project.sequence[0];
    if (first === undefined) {
      throw new Error('instance missing');
    }
    const made = unwrap(pasteInstance(project, copyInstance(first), O.some(1)));
    expect(made.instance.id).not.toBe('i-1');
    expect(made.instance.silencedTracks).toEqual([7]);
    expect(made.instance.name).toEqual(O.some('Chorus 1 copy'));
    const next = unwrap(applyCommand(project, made.command));
    expect(next.sequence.map((instance) => instance.id)).toEqual(['i-1', made.instance.id, 'i-2']);
    const orphan: Clipboard = { kind: 'instance', instance: { ...first, section: idOf('deleted') } };
    const refused = pasteInstance(project, orphan, O.none);
    expect(E.isLeft(refused) ? refused.left.kind : '').toBe('section-missing');
  });

  it('pastes a part whole under fresh identifiers, unused until sequenced', () => {
    const project = song();
    const held = copySection(chorus(project));
    expect(clipboardWords(held)).toBe('section "Chorus"');
    const made = unwrap(pasteSection(project, held));
    expect(made.definition.name).toBe('Chorus copy');
    expect(made.definition.id).not.toBe('chorus');
    const next = unwrap(applyCommand(project, made.command));
    const ids = next.sectionDefinitions.flatMap((section) => section.placements.map((p) => p.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(next.sequence).toHaveLength(2);
  });

  it('reads the clipboard keys only under the command modifier', () => {
    expect(clipboardKeyOf('x', 'command')).toBe('cut');
    expect(clipboardKeyOf('C', 'command')).toBe('copy');
    expect(clipboardKeyOf('v', 'command')).toBe('paste');
    expect(clipboardKeyOf('d', 'command')).toBe('duplicate');
    expect(clipboardKeyOf('a', 'command')).toBe('select-all');
    expect(clipboardKeyOf('c', 'none')).toBe('none');
    expect(clipboardKeyOf('z', 'command')).toBe('none');
  });

  it('leaves the native menu standing in fields', () => {
    expect(contextMenuApplies('page')).toBe(true);
    expect(contextMenuApplies('button')).toBe(true);
    expect(contextMenuApplies('tab')).toBe(true);
    expect(contextMenuApplies('link')).toBe(true);
    expect(contextMenuApplies('text-entry')).toBe(false);
    expect(contextMenuApplies('select')).toBe(false);
    expect(contextMenuApplies('content-editable')).toBe(false);
    expect(contextMenuApplies('menu-item')).toBe(false);
  });
});
