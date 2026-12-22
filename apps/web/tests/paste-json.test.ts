import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import { describe, expect, it } from 'vitest';

import { openPastedJson, webFactoryCatalog } from '../src/files/project-files';

/** Unwraps a fixture that must succeed, failing the test by name. */
const unwrap = <L, R>(either: Either<L, R>): R => {
  if (E.isLeft(either)) {
    throw new Error(JSON.stringify(either.left));
  }
  return either.right;
};

/** The guide's minimal complete song, as an agent would paste it. */
const SONG = JSON.stringify({
  clips: { melody: { bars: 1, notes: 'C5 4n E5 G5 E5' } },
  format: 'kvadrat',
  sections: [{ bars: 4, clips: { lead: 'melody' }, name: 'main' }],
  tempo: 120,
  title: 'Pasted Square',
  tracks: [{ id: 'lead', preset: 'square-lead', role: 'lead' }],
  formatVersion: '0.2',
});

describe('pasted JSON', () => {
  it('opens a valid song through the file import path', () => {
    const catalog = unwrap(webFactoryCatalog());
    const opened = unwrap(openPastedJson(catalog, SONG));
    expect(opened.format).toBe('json');
    expect(opened.project.title).toBe('Pasted Square');
  });

  it('refuses an empty paste before the parser, in plain words', () => {
    const catalog = unwrap(webFactoryCatalog());
    const refused = openPastedJson(catalog, '  \n ');
    expect(E.isLeft(refused) && refused.left.kind).toBe('json-open');
    expect(E.isLeft(refused) && refused.left.message).toContain('Nothing was pasted');
  });

  it('states a refusal in the author\u2019s own names, path first', () => {
    const catalog = unwrap(webFactoryCatalog());
    const typo = SONG.replace('square-lead', 'squar-lead');
    const refused = openPastedJson(catalog, typo);
    expect(E.isLeft(refused) && refused.left.kind).toBe('json-open');
    expect(E.isLeft(refused) && refused.left.message).toContain('tracks[0] ("lead").preset');
    expect(E.isLeft(refused) && refused.left.message).toContain('"square-lead"');
  });

  it('refuses text that is not a song at all', () => {
    const catalog = unwrap(webFactoryCatalog());
    const refused = openPastedJson(catalog, 'not json');
    expect(E.isLeft(refused) && refused.left.kind).toBe('json-open');
    expect(E.isLeft(refused) && refused.left.message.length).toBeGreaterThan(0);
  });
});
