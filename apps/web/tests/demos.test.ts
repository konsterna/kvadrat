import { readdirSync, readFileSync } from 'node:fs';

import { createEmptyProject } from '@kvadrat/domain/project';
import { songBars } from '@kvadrat/domain/timeline';
import { parseJsonSongBytes } from '@kvadrat/project-format/json-song';
import { renderSongErrors } from '@kvadrat/project-format/song-errors';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import { webFactoryCatalog } from '../src/files/project-files';
import type { DemoSong } from '../src/state/demos';
import {
  DEMO_SONGS,
  demoById,
  demoLoadDecision,
  fileLoadDecision,
  FIRST_RUN_DEMO,
  openingStanding,
} from '../src/state/demos';
import { editorStateOf } from '../src/state/editor-state';

/** Unwraps a fixture that must succeed, failing the test by name. */
const unwrap = <L, R>(either: Either<L, R>): R => {
  if (E.isLeft(either)) {
    throw new Error(JSON.stringify(either.left));
  }
  return either.right;
};

/** One committed demo file, read from its one home in the repository. */
const demoBytes = (demo: DemoSong): Uint8Array =>
  readFileSync(new URL(`../../../demos/${demo.fileName}`, import.meta.url));

/** The demo a test names, which the catalog must hold. */
const named = (id: string): DemoSong => {
  const demo = demoById(id);
  if (O.isNone(demo)) {
    throw new Error(`no demo ${id}`);
  }
  return demo.value;
};

describe('the demo catalog', () => {
  it('holds exactly the committed demo files, no more and no fewer', () => {
    const files = readdirSync(new URL('../../../demos/', import.meta.url))
      .filter((name) => name.endsWith('.json'))
      .sort();
    expect(files).toEqual(DEMO_SONGS.map((demo) => demo.fileName).sort());
    expect(new Set(DEMO_SONGS.map((demo) => demo.id)).size).toBe(DEMO_SONGS.length);
    expect(O.isNone(demoById('neon-commute'))).toBe(true);
  });

  it('parses every demo through the public JSON format, whole', () => {
    const catalog = unwrap(webFactoryCatalog());
    const stated = [
      { id: 'soda-pop-heart', title: 'Soda Pop Heart', tempo: 148, kit: 'acoustic' },
      { id: 'square-heart', title: 'Square Heart', tempo: 138, kit: 'electronic' },
    ];
    stated.forEach((wanted) => {
      const demo = named(wanted.id);
      const parsed = parseJsonSongBytes(catalog, demoBytes(demo));
      if (E.isLeft(parsed)) {
        throw new Error(`${demo.fileName}: ${renderSongErrors(parsed.left)}`);
      }
      const project = parsed.right;
      expect(demo.title).toBe(wanted.title);
      expect(project.title).toBe(wanted.title);
      expect(project.tempo).toBe(wanted.tempo);
      expect(project.drumKit).toBe(wanted.kit);
      expect(project.tracks).toHaveLength(8);
      expect(songBars(project)).toBe(60);
      expect(project.scenes).toHaveLength(5);
      expect(project.placements.length).toBeGreaterThan(40);
      expect(project.clips.some((clip) => clip.kind === 'drum')).toBe(true);
      expect(project.clips.some((clip) => clip.kind === 'note')).toBe(true);
    });
  });

  it('opens a first run on Soda Pop Heart', () => {
    expect(FIRST_RUN_DEMO.id).toBe('soda-pop-heart');
    expect(DEMO_SONGS[0]).toBe(FIRST_RUN_DEMO);
  });
});

describe('loading a demo over what stands', () => {
  const project = unwrap(createEmptyProject('Mine'));
  const pristine = { kind: 'pristine-demo', demo: 'soda-pop-heart' } as const;
  const soda = named('soda-pop-heart');
  const square = named('square-heart');

  it('switches freely between untouched demos, and nowhere for the one standing', () => {
    expect(demoLoadDecision(pristine, editorStateOf(project), square)).toEqual({
      kind: 'load',
    });
    expect(demoLoadDecision(pristine, editorStateOf(project), soda)).toEqual({
      kind: 'already-standing',
    });
  });

  it('asks first where an edit stands, an undone edit included', () => {
    const edited = { project, past: [project], future: [] };
    const undone = { project, past: [], future: [project] };
    [edited, undone].forEach((editor) => {
      [soda, square].forEach((wanted) => {
        const decision = demoLoadDecision(pristine, editor, wanted);
        expect(decision.kind).toBe('confirm-first');
      });
    });
  });

  it('asks first over guarded work, naming both songs and the autosave', () => {
    const decision = demoLoadDecision({ kind: 'guarded' }, editorStateOf(project), square);
    expect(decision).toEqual({
      kind: 'confirm-first',
      message:
        'Load the demo "Square Heart"? It replaces the current project ("Mine") ' +
        'and the autosave. Save .kvadrat first to keep the current project.',
    });
  });

  it('guards everything an opening restores or refuses, and only a demo first run is pristine', () => {
    expect(openingStanding('first-run', O.some('soda-pop-heart'))).toEqual(pristine);
    expect(openingStanding('first-run', O.none)).toEqual({ kind: 'guarded' });
    expect(openingStanding('restored', O.some('soda-pop-heart'))).toEqual({ kind: 'guarded' });
    expect(openingStanding('refused', O.some('soda-pop-heart'))).toEqual({ kind: 'guarded' });
  });
});

describe('opening a file over what stands', () => {
  const project = unwrap(createEmptyProject('Mine'));
  const pristine = { kind: 'pristine-demo', demo: 'soda-pop-heart' } as const;

  it('opens freely over an untouched demo, the one standing nobody can lose', () => {
    expect(fileLoadDecision(pristine, editorStateOf(project), 'song.kvadrat')).toEqual({
      kind: 'load',
    });
  });

  it('asks first where an edit stands, an undone edit included', () => {
    const edited = { project, past: [project], future: [] };
    const undone = { project, past: [], future: [project] };
    [edited, undone].forEach((editor) => {
      expect(fileLoadDecision(pristine, editor, 'song.kvadrat').kind).toBe('confirm-first');
    });
  });

  it('asks first over guarded work, naming the file, the song, and the autosave', () => {
    expect(fileLoadDecision({ kind: 'guarded' }, editorStateOf(project), 'song.json')).toEqual({
      kind: 'confirm-first',
      message:
        'Open "song.json"? It replaces the current project ("Mine") ' +
        'and the autosave. Save .kvadrat first to keep the current project.',
    });
  });
});
