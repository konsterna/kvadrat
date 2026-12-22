import { parseTick } from '@kvadrat/domain/primitives';
import { createEmptyProject } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import {
  binaryProjectFile,
  jsonProjectFile,
  openProjectBytes,
  wavProjectFile,
  webFactoryCatalog,
} from '../src/files/project-files';
import { parseAutosave, restoreAutosave, serializeAutosave } from '../src/state/autosave';
import { dispatchCommand, editorStateOf } from '../src/state/editor-state';

/** Unwraps a fixture that must succeed, failing the test by name. */
const unwrap = <L, R>(either: Either<L, R>): R => {
  if (E.isLeft(either)) {
    throw new Error(JSON.stringify(either.left));
  }
  return either.right;
};

/** One small valid JSON song, as an agent would write it. */
const SONG = JSON.stringify({
  clips: { melody: { bars: 1, notes: 'C5 4n E5 G5 E5' } },
  format: 'kvadrat',
  sections: [{ bars: 4, clips: { lead: 'melody' }, name: 'main' }],
  tempo: 120,
  title: 'First Square',
  tracks: [{ id: 'lead', preset: 'square-lead', role: 'lead' }],
  formatVersion: '0.2',
});

/** An envelope with its project text replaced. */
const withProject = (_envelope: string, project: string): string =>
  JSON.stringify({ kind: 'kvadrat-autosave', version: 1, encoding: 'base64-binary', project });

describe('autosave', () => {
  it('round-trips the canonical binary project exactly', () => {
    const project = unwrap(createEmptyProject('Kept'));
    expect(unwrap(parseAutosave(unwrap(serializeAutosave(project))))).toEqual(project);
  });

  it('refuses corruption by name and never blocks opening', () => {
    const fallback = unwrap(createEmptyProject('Fallback'));
    const good = unwrap(serializeAutosave(fallback));
    const cases: readonly (readonly [string, string])[] = [
      ['not json', 'not-json'],
      ['{"kind":"other"}', 'not-autosave'],
      [good.replace('"version":1', '"version":99'), 'unsupported-version'],
      [withProject(good, '!!!'), 'invalid-base64'],
      [withProject(good, 'AAAA'), 'binary-refused'],
    ];
    cases.forEach(([text, kind]) => {
      const parsed = parseAutosave(text);
      expect(E.isLeft(parsed) && parsed.left.kind).toBe(kind);
      const restored = restoreAutosave(O.some(text), fallback);
      expect(restored.kind).toBe('refused');
      expect(restored.project).toBe(fallback);
    });
    expect(restoreAutosave(O.none, fallback).kind).toBe('first-run');
    expect(restoreAutosave(O.some(good), fallback).kind).toBe('restored');
  });
});

describe('project files', () => {
  it('opens JSON and binary by content, not by name', () => {
    const catalog = unwrap(webFactoryCatalog());
    const opened = unwrap(openProjectBytes(catalog, new TextEncoder().encode(SONG)));
    expect(opened.format).toBe('json');
    const binary = unwrap(binaryProjectFile(opened.project));
    expect(binary.fileName).toBe('First-Square.kvadrat');
    const reopened = unwrap(openProjectBytes(catalog, binary.bytes));
    expect(reopened.format).toBe('binary');
    expect(reopened.project).toEqual(opened.project);
    expect(E.isLeft(openProjectBytes(catalog, new TextEncoder().encode('nope')))).toBe(true);
  });

  it('exports exact JSON, refuses the unrepresentable, and loses only on request', () => {
    const catalog = unwrap(webFactoryCatalog());
    const project = unwrap(openProjectBytes(catalog, new TextEncoder().encode(SONG))).project;
    expect(unwrap(jsonProjectFile(catalog, project, 'exact')).changes).toEqual([]);
    const first = project.placements[0];
    if (first === undefined) {
      throw new Error('the song has no placement');
    }
    const trimmed = project.placements
      .slice(1)
      .reduce(
        (state, placement) =>
          unwrap(dispatchCommand(state, { kind: 'remove-placement', placement: O.isSome(placement.source) ? placement.source.value : placement.id })),
        editorStateOf(project),
      );
    const moved = unwrap(
      dispatchCommand(trimmed, {
        kind: 'move-placement',
        placement: O.isSome(first.source) ? first.source.value : first.id,
        track: first.track,
        start: unwrap(parseTick(1)),
      }),
    ).project;
    const exact = jsonProjectFile(catalog, moved, 'exact');
    expect(E.isLeft(exact) && exact.left.message.length > 0).toBe(true);
    const lossy = unwrap(jsonProjectFile(catalog, moved, 'lossy'));
    expect(lossy.file.fileName.endsWith('.json')).toBe(true);
    expect(lossy.changes.length).toBeGreaterThan(0);
  });

  it('renders WAV bytes and refuses a sounding kit nobody supplied', () => {
    const empty = unwrap(createEmptyProject('Quiet'));
    const wav = unwrap(wavProjectFile(empty, O.none));
    expect(new TextDecoder().decode(wav.bytes.slice(0, 4))).toBe('RIFF');
    expect(wav.fileName).toBe('Quiet.wav');
    const catalog = unwrap(webFactoryCatalog());
    const drums = unwrap(
      openProjectBytes(
        catalog,
        new TextEncoder().encode(
          JSON.stringify({
            clips: { beat: { bars: 1, steps: { kick: 'x...............' } } },
            format: 'kvadrat',
            sections: [{ bars: 1, clips: { drums: 'beat' }, name: 'main' }],
            tempo: 120,
            title: 'Beat',
            tracks: [{ id: 'drums', role: 'drums' }],
            formatVersion: '0.2',
          }),
        ),
      ),
    ).project;
    const refused = wavProjectFile(drums, O.none);
    expect(E.isLeft(refused) && refused.left.kind).toBe('render');
  });
});
