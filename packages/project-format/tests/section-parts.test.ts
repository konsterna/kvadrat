import * as E from 'fp-ts/lib/Either.js';
import { describe, expect, it } from 'vitest';

import { decodeBinaryProject } from '../src/binary-decode.ts';
import { encodeBinaryProject } from '../src/binary-encode.ts';
import { exportJsonSong } from '../src/json-export.ts';
import { parseJsonSongText, parseJsonSongValue } from '../src/json-song.ts';
import { canonical, projectOf, schemaErrorsOf } from './json-export-fixtures.ts';
import { rightOf } from './notation-fixtures.ts';
import { songErrorsOf, songWith, TEST_CATALOG } from './song-fixtures.ts';

/**
 * A chorus defined once and sequenced three times: plain, with a fill
 * and a silent bar, and dropped whole (ADR 0028).
 */
const SONG = {
  tracks: [
    { id: 'lead', role: 'lead', preset: 'square-lead' },
    { id: 'drums', role: 'drums' },
  ],
  clips: {
    hook: { bars: 2, notes: 'C5 1n | E5 1n' },
    beat: { bars: 1, steps: { kick: 'x...............' } },
    fill: { bars: 1, steps: { snare: 'x...............' } },
  },
  sections: [
    { name: 'intro', bars: 2, clips: { lead: 'hook' } },
    { name: 'chorus', bars: 4, chords: ['C', '.', 'F', 'G'], clips: { lead: 'hook', drums: 'beat' } },
  ],
  sequence: [
    'intro',
    'chorus',
    {
      section: 'chorus',
      name: 'chorus-2',
      overrides: [
        { bar: 4, track: 'drums', clip: 'fill' },
        { bar: 2, track: 'lead', clip: null },
      ],
    },
    { section: 'chorus', name: 'dropped', silencedTracks: ['lead', 'drums'] },
  ],
};

describe('section parts in the formats', () => {
  it('imports parts once and a sequence, and exports them back without copies', () => {
    const project = projectOf(SONG);
    expect(project.sectionDefinitions.map((section) => section.name)).toEqual(['intro', 'chorus']);
    expect(project.sections.map((section) => section.name)).toEqual([
      'intro',
      'chorus',
      'chorus-2',
      'dropped',
    ]);
    const text = rightOf(exportJsonSong(TEST_CATALOG, project));
    expect(schemaErrorsOf(text)).toBe('');
    const document: unknown = JSON.parse(text);
    expect(document).toMatchObject({
      sections: [{ name: 'intro' }, { name: 'chorus' }],
    });
    expect(text).toContain('"sequence"');
    expect(text).toContain('"silencedTracks"');
    const back = rightOf(parseJsonSongText(TEST_CATALOG, text));
    expect(canonical(back)).toEqual(canonical(project));
  });

  it('binary round-trips definitions, instances, overrides, and silences exactly', () => {
    const project = projectOf(SONG);
    expect(decodeBinaryProject(rightOf(encodeBinaryProject(project)))).toEqual(E.right(project));
  });

  it('refuses unknown and duplicate sections and an override on a silenced track', () => {
    expect(
      songErrorsOf(parseJsonSongValue(TEST_CATALOG, songWith({ ...SONG, sequence: ['choruss'] }))),
    ).toContain('unknown section "choruss"');
    expect(
      songErrorsOf(
        parseJsonSongValue(
          TEST_CATALOG,
          songWith({ sections: [{ name: 'a', bars: 1 }, { name: 'a', bars: 1 }] }),
        ),
      ),
    ).toContain('defined once');
    expect(
      songErrorsOf(
        parseJsonSongValue(
          TEST_CATALOG,
          songWith({
            ...SONG,
            sequence: [
              {
                section: 'chorus',
                silencedTracks: ['lead'],
                overrides: [{ bar: 1, track: 'lead', clip: null }],
              },
            ],
          }),
        ),
      ),
    ).toContain('would never sound');
  });

  it('without a sequence, parts play once each in order', () => {
    const project = projectOf({ sections: [{ name: 'a', bars: 1 }, { name: 'b', bars: 2 }] });
    expect(project.sequence).toHaveLength(2);
    expect(project.sections.map((section) => section.bars)).toEqual([1, 2]);
  });
});
