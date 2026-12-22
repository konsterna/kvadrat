import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import { createFactoryPresetCatalog, FACTORY_PRESET_SLOTS } from '../src/factory-catalog.ts';
import { parseJsonSongText, parseJsonSongValue } from '../src/json-song.ts';
import { rightOf } from './notation-fixtures.ts';
import { presetNamed, songErrorsOf, songWith, TEST_CATALOG } from './song-fixtures.ts';

/**
 * A song stated as data, parsed with the test catalog.
 */
const parse = (patch: Readonly<Record<string, unknown>>) =>
  parseJsonSongValue(TEST_CATALOG, songWith(patch));

const BAR = 1920;

describe('import expansion, exactly (specification section 11)', () => {
  it('truncates a last repetition through length: 2 bars in a 7-bar section', () => {
    const project = rightOf(
      parse({
        clips: { bass: { bars: 2, notes: 'A1 1n | F1 1n' } },
        sections: [{ name: 'main', bars: 7, clips: { lead: 'bass' } }],
      }),
    );
    expect(project.placements.map((p) => [p.start / BAR, p.offset, p.length / BAR])).toEqual([
      [0, 0, 2], [2, 0, 2], [4, 0, 2], [6, 0, 1],
    ]);
  });

  it('resumes a base clip mid-clip through offset after an override', () => {
    const project = rightOf(
      parse({
        clips: {
          long: { bars: 4, notes: 'A3 1n | B3 1n | C4 1n | D4 1n' },
          fill: { bars: 1, notes: 'E5 1n' },
        },
        sections: [
          {
            name: 'main',
            bars: 8,
            clips: { lead: 'long' },
            overrides: [{ bar: 2, track: 'lead', clip: 'fill' }],
          },
        ],
      }),
    );
    // Before the fill, the fill in full, the base resumed at its third
    // bar for the rest of that repetition only, then a fresh repetition.
    expect(
      project.placements.map((p) => [p.clip, p.start / BAR, p.offset / BAR, p.length / BAR]),
    ).toEqual([
      ['long', 0, 0, 1],
      ['fill', 1, 0, 1],
      ['long', 2, 2, 2],
      ['long', 4, 0, 4],
    ]);
  });

  it('a null override is a one-bar gap with the same resume', () => {
    const project = rightOf(
      parse({
        clips: { long: { bars: 4, notes: 'A3 1n | B3 1n | C4 1n | D4 1n' } },
        sections: [
          {
            name: 'main',
            bars: 4,
            clips: { lead: 'long' },
            overrides: [{ bar: 3, track: 'lead', clip: null }],
          },
        ],
      }),
    );
    expect(project.placements.map((p) => [p.start / BAR, p.offset / BAR, p.length / BAR])).toEqual([
      [0, 0, 2],
      [3, 3, 1],
    ]);
  });

  it('a track with no base clip gets placements only from its overrides', () => {
    const project = rightOf(
      parse({
        sections: [
          {
            name: 'main',
            bars: 4,
            overrides: [
              { bar: 4, track: 'lead', clip: 'melody' },
              { bar: 2, track: 'lead', clip: null },
            ],
          },
        ],
      }),
    );
    expect(project.placements.map((p) => [p.start / BAR, p.length / BAR])).toEqual([[3, 1]]);
  });

  it('placement ids are deterministic and key order does not matter', () => {
    const stated = songWith({
      clips: {
        zebra: { bars: 1, notes: 'C5 1n' },
        alpha: { bars: 1, notes: 'E5 1n' },
      },
      sections: [{ name: 'main', bars: 2, clips: { lead: 'zebra' } }],
    });
    const reordered = Object.fromEntries(Object.entries(stated).toReversed());
    const first = rightOf(parseJsonSongValue(TEST_CATALOG, stated));
    expect(rightOf(parseJsonSongValue(TEST_CATALOG, reordered))).toEqual(first);
    expect(first.clips.map((clip) => clip.id)).toEqual(['alpha', 'zebra']);
    expect(first.placements.map((p) => p.id)).toEqual(['x-1', 'x-2']);
    expect(first.sectionDefinitions[0]?.placements.map((p) => p.id)).toEqual(['p-1', 'p-2']);
    // The unused clip is material, not an error, and it is kept.
    expect(first.clips).toHaveLength(2);
  });
});

describe('presets and the factory catalog boundary', () => {
  it('custom presets take sorted slots beyond the factory set, with defaults', () => {
    const project = rightOf(
      parse({
        tracks: [{ id: 'lead', role: 'lead', preset: 'my-lead' }],
        presets: {
          'my-lead': {
            waveform: 'pulse',
            volumeEnvelope: { values: [15, 12, 8], loopStart: 1 },
            arpeggio: { semitones: [0, 12] },
            vibrato: {},
          },
          'a-pad': { waveform: 'triangle' },
        },
      }),
    );
    expect(FACTORY_PRESET_SLOTS).toBe(64);
    expect(project.presets[64]).toMatchObject({ kind: 'occupied', preset: { name: 'a-pad' } });
    expect(project.presets[65]).toMatchObject({ kind: 'occupied', preset: { name: 'my-lead' } });
    expect(project.tracks[0]).toMatchObject({ preset: 65 });
    const slot = project.presets[65];
    expect(slot?.kind === 'occupied' ? slot.preset : undefined).toMatchObject({
      voice: { kind: 'pulse', duty: 50 },
      arpeggio: O.some({ semitones: [0, 12], framesPerStep: 2 }),
      vibrato: O.some({ delayFrames: 12, rateHz: 5.5, depthCents: 35 }),
    });
    // Factory presets occupy their catalog slots; the rest stay empty.
    expect(project.presets[0]).toMatchObject({ kind: 'occupied', preset: { name: 'square-lead' } });
    expect(project.presets[4]).toEqual({ kind: 'empty' });
    expect(project.presets[255]).toEqual({ kind: 'empty' });
  });

  it('a catalog is at most the factory slots, with unique names', () => {
    const tooMany = createFactoryPresetCatalog(
      Array.from({ length: 65 }, (_, index) => presetNamed(`preset-${String(index)}`)),
    );
    expect(E.isLeft(tooMany) ? tooMany.left : undefined).toEqual({
      kind: 'factory-catalog-too-large',
      count: 65,
      max: 64,
    });
    const duplicate = createFactoryPresetCatalog([presetNamed('a-lead'), presetNamed('a-lead')]);
    expect(E.isLeft(duplicate) ? duplicate.left : undefined).toEqual({
      kind: 'factory-catalog-duplicate',
      name: 'a-lead',
    });
  });

  it('an unknown preset lists the closest known names', () => {
    expect(
      songErrorsOf(parse({ tracks: [{ id: 'lead', role: 'lead', preset: 'squar-lead' }] })),
    ).toBe(
      'tracks[0] ("lead").preset [semantic]: unknown preset "squar-lead"; it is neither a factory preset nor defined in "presets". Closest known presets: "square-lead", "soft-pad", "pulse-arp".',
    );
  });

  it('a custom preset must not shadow a factory name, and loops stay inside', () => {
    expect(songErrorsOf(parse({ presets: { 'square-lead': { waveform: 'noise' } } }))).toBe(
      'presets.square-lead [semantic]: custom preset "square-lead" shadows the factory preset of that name; choose another name.',
    );
    expect(
      songErrorsOf(
        parse({
          presets: { mine: { waveform: 'noise', volumeEnvelope: { values: [1, 2], loopStart: 2 } } },
        }),
      ),
    ).toBe(
      'presets.mine.volumeEnvelope [semantic]: "loopStart" 2 is at or past the end of 2 envelope frames; it is an index into "values", from 0.',
    );
  });
});

describe('whole-song semantic rules', () => {
  it('suggests the closest clip for a mistyped reference', () => {
    expect(
      songErrorsOf(
        parse({
          clips: { 'lead-chorus': { bars: 1, notes: 'C5 1n' } },
          sections: [{ name: 'main', bars: 4, clips: { lead: 'lead-chours' } }],
        }),
      ),
    ).toBe(
      'sections[0] ("main").clips.lead [semantic]: unknown clip "lead-chours". Closest known clip: "lead-chorus".',
    );
  });

  it('collects independent semantic errors together', () => {
    const errors = songErrorsOf(
      parse({
        tracks: [
          { id: 'lead', role: 'lead', preset: 'square-lead' },
          { id: 'lead', role: 'bass', preset: 'triangle-bass' },
          { id: 'drums-a', role: 'drums' },
          { id: 'drums-b', role: 'drums' },
        ],
        sections: [{ name: 'main', bars: 4, clips: { ghost: 'melody', lead: 'missing' } }],
      }),
    );
    expect(errors).toContain('track id "lead" is stated twice');
    expect(errors).toContain('"drums-a", "drums-b" are all drum tracks');
    expect(errors).toContain('unknown track "ghost"');
    expect(errors).toContain('unknown clip "missing"');
    expect(errors.split('\n')).toHaveLength(4);
  });

  it('never continues past a structural failure into semantics', () => {
    const errors = songErrorsOf(
      parse({
        surprise: true,
        sections: [{ name: 'main', bars: 4, clips: { lead: 'missing' } }],
      }),
    );
    expect(errors).toContain('[structural]');
    expect(errors).not.toContain('[semantic]');
  });

  it('override fit, position, and overlap, each in bars', () => {
    const clips = {
      melody: { bars: 1, notes: 'C5 1n' },
      'drums-fill': { bars: 2, notes: 'E5 1n | G5 1n' },
    };
    expect(
      songErrorsOf(
        parse({
          clips,
          sections: [
            {
              name: 'verse',
              bars: 8,
              overrides: [{ bar: 8, track: 'lead', clip: 'drums-fill' }],
            },
          ],
        }),
      ),
    ).toBe(
      'sections[0] ("verse").overrides[0] [semantic]: bar 8 plus the 2 bars of "drums-fill" runs past the end of the 8-bar section; an override fits entirely inside its section.',
    );
    expect(
      songErrorsOf(
        parse({
          clips,
          sections: [
            { name: 'verse', bars: 8, overrides: [{ bar: 9, track: 'lead', clip: null }] },
          ],
        }),
      ),
    ).toContain('bar 9 is outside the 8-bar section');
    expect(
      songErrorsOf(
        parse({
          clips,
          sections: [
            {
              name: 'verse',
              bars: 8,
              overrides: [
                { bar: 2, track: 'lead', clip: 'drums-fill' },
                { bar: 3, track: 'lead', clip: 'melody' },
              ],
            },
          ],
        }),
      ),
    ).toContain('overrides on track "lead" starting at bars 2 and 3 overlap');
  });

  it('a part is self-contained: no definition opens with a continuation', () => {
    expect(
      songErrorsOf(
        parse({
          sections: [
            { name: 'a', bars: 1, chords: ['Am'] },
            { name: 'b', bars: 1 },
            { name: 'c', bars: 1, chords: ['.'] },
          ],
        }),
      ),
    ).toContain('this is the first chord of the song');
    // N.C. is a state a continuation can carry.
    expect(
      E.isRight(
        parse({
          sections: [{ name: 'a', bars: 2, chords: ['N.C.', '.'] }],
        }),
      ),
    ).toBe(true);
  });

  it('scenes name known tracks and clips of the right kind', () => {
    expect(songErrorsOf(parse({ scenes: [{ name: 'x', clips: { lead: 'missing' } }] }))).toContain(
      'scenes[0] ("x").clips.lead [semantic]: unknown clip "missing"',
    );
    expect(
      songErrorsOf(
        parse({
          clips: { beat: { bars: 1, steps: { kick: 'x...............' } } },
          sections: [{ name: 'main', bars: 1 }],
          scenes: [{ name: 'x', clips: { lead: 'beat' } }],
        }),
      ),
    ).toContain('"beat" is a drum clip; track "lead" is a chip track');
  });

  it('512 bars is a song, 513 is not', () => {
    /** Eight 64-bar sections, and a tail where stated. */
    const sections = (extra: number) => [
      ...Array.from({ length: 8 }, (_, index) => ({
        name: `s${String(index)}`,
        bars: 64,
        clips: { lead: 'melody' },
      })),
      ...(extra === 0 ? [] : [{ name: 'tail', bars: extra }]),
    ];
    expect(rightOf(parse({ sections: sections(0) })).placements).toHaveLength(512);
    expect(songErrorsOf(parse({ sections: sections(1) }))).toBe(
      'sections [semantic]: the song is 513 bars; a song is at most 512 bars across all of its sections.',
    );
  });

  it('formatVersion: invalid, incompatible, not guaranteed, and legacy differ', () => {
    expect(songErrorsOf(parse({ formatVersion: '2' }))).toContain('is not a format version');
    expect(songErrorsOf(parse({ formatVersion: '1.0' }))).toContain('not compatible');
    expect(songErrorsOf(parse({ formatVersion: '0.1' }))).toContain('no compatibility guarantee');
    expect(songErrorsOf(parse({ formatVersion: '0.3' }))).toContain('no compatibility guarantee');
    // The pre-semver integer field names the migration, not a missing field.
    const legacy = Object.fromEntries(
      Object.entries(songWith({})).filter(([key]) => key !== 'formatVersion'),
    );
    expect(songErrorsOf(parseJsonSongValue(TEST_CATALOG, { ...legacy, version: 1 }))).toContain(
      'that was format 0.1',
    );
    // An incompatible file is refused before its unknown fields are judged.
    expect(songErrorsOf(parse({ formatVersion: '1.0', future: true }))).toContain('not compatible');
    expect(songErrorsOf(parse({ formatVersion: '1.0', future: true }))).not.toContain(
      'unknown field',
    );
  });
});

describe('structural rules the schema states', () => {
  it('types, missing fields, enums, identifiers, and ranges', () => {
    expect(songErrorsOf(parseJsonSongValue(TEST_CATALOG, [1]))).toContain(
      'the document is an array',
    );
    expect(songErrorsOf(parse({ tempo: 'fast' }))).toBe(
      'tempo [structural]: expected a number, found a string.',
    );
    expect(songErrorsOf(parse({ tempo: 120.5 }))).toContain('120.5 is not a whole number');
    const missing = Object.fromEntries(
      Object.entries(songWith({})).filter(([key]) => key !== 'title'),
    );
    expect(songErrorsOf(parseJsonSongValue(TEST_CATALOG, missing))).toBe(
      'document [structural]: required field "title" is missing.',
    );
    expect(songErrorsOf(parse({ format: 'other' }))).toContain('"other" is not a Kvadrat song');
    expect(songErrorsOf(parse({ drumKit: 'loud' }))).toContain(
      '"loud" is not one of "acoustic", "electronic"',
    );
    expect(
      songErrorsOf(parse({ tracks: [{ id: 'Lead!', role: 'lead', preset: 'square-lead' }] })),
    ).toContain('"Lead!" is not an identifier');
    expect(songErrorsOf(parse({ title: 'x'.repeat(121) }))).toContain(
      '121 characters; expected 1 to 120',
    );
    expect(songErrorsOf(parse({ key: 'H minor' }))).toContain('"H minor" is not a key');
    expect(songErrorsOf(parse({ swing: 101 }))).toContain('101 is outside 0 to 100');
  });

  it('track, clip, and preset shapes', () => {
    expect(songErrorsOf(parse({ tracks: [{ id: 'lead', role: 'lead' }] }))).toContain(
      'a chip track states a "preset" name',
    );
    expect(songErrorsOf(parse({ clips: { empty: { bars: 1 } } }))).toContain(
      'neither "notes" nor "steps"',
    );
    expect(
      songErrorsOf(parse({ clips: { beat: { bars: 1, steps: { cowbell: 'x...............' } } } })),
    ).toContain('"cowbell" is not a drum sound');
    expect(songErrorsOf(parse({ clips: { beat: { bars: 1, steps: {} } } }))).toContain(
      '0 drum lanes',
    );
    expect(
      songErrorsOf(parse({ presets: { mine: { waveform: 'triangle', duty: 25 } } })),
    ).toContain('"duty" is pulse only; this preset is "triangle"');
    expect(
      songErrorsOf(parse({ presets: { mine: { waveform: 'pulse', duty: 30 } } })),
    ).toContain('30 is not a duty cycle');
    expect(
      songErrorsOf(
        parse({ presets: { mine: { waveform: 'noise', volumeEnvelope: { values: [16] } } } }),
      ),
    ).toContain('16 is outside 0 to 15');
    expect(
      songErrorsOf(parse({ tracks: [{ id: 'lead', role: 'lead', preset: 'square-lead', mixer: { pan: -101 } }] })),
    ).toContain('-101 is outside -100 to 100');
    expect(songErrorsOf(parse({ effects: { delay: { division: '3n' } } }))).toContain(
      '"3n" is not one of',
    );
  });

  it('count limits are enforced before large data is built', () => {
    expect(
      songErrorsOf(
        parse({
          tracks: Array.from({ length: 9 }, (_, index) => ({
            id: `t-${String(index)}`,
            role: 'lead',
            preset: 'square-lead',
          })),
        }),
      ),
    ).toBe('tracks [structural]: 9 tracks; expected 1 to 8 tracks.');
    expect(
      songErrorsOf(
        parse({
          clips: Object.fromEntries(
            Array.from({ length: 257 }, (_, index) => [
              `clip-${String(index)}`,
              { bars: 1, notes: 'C5 1n' },
            ]),
          ),
        }),
      ),
    ).toContain('257 clips; expected 1 to 256 clips');
    expect(
      songErrorsOf(parse({ clips: { melody: { bars: 1, notes: 'C5 '.repeat(4000) } } })),
    ).toContain('characters; expected 1 to 10000');
    expect(
      songErrorsOf(
        parse({
          sections: [
            {
              name: 'main',
              bars: 64,
              overrides: Array.from({ length: 129 }, () => ({
                bar: 1,
                track: 'lead',
                clip: null,
              })),
            },
          ],
        }),
      ),
    ).toContain('129 overrides; expected at most 128 overrides');
  });

  it('padded track ids never collide with listed ones', () => {
    const project = rightOf(
      parse({
        tracks: [{ id: 'track-2', role: 'lead', preset: 'square-lead' }],
        sections: [{ name: 'main', bars: 1, clips: { 'track-2': 'melody' } }],
      }),
    );
    expect(new Set(project.tracks.map((track) => track.id)).size).toBe(8);
    expect(project.tracks[1]?.id).toBe('track-2-2');
  });

  it('text, bytes, and value entry points agree', () => {
    const stated = songWith({ author: 'A', comment: '' });
    expect(rightOf(parseJsonSongText(TEST_CATALOG, JSON.stringify(stated)))).toEqual(
      rightOf(parseJsonSongValue(TEST_CATALOG, stated)),
    );
  });
});
