import { DRUM_SOUNDS } from '@kvadrat/domain/music';
import { parseIdentifier, parsePresetSlot } from '@kvadrat/domain/primitives';
import type { PresetSlotState } from '@kvadrat/domain/preset';
import type { Clip, Placement, Project } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import type { JsonExportChangeDetail, JsonExportError, JsonExportErrorDetail } from '../src/json-export-errors.js';
import { exportJsonSong, exportJsonSongLossy } from '../src/json-export.js';
import {
  renderJsonExportChangeDetail,
  renderJsonExportChanges,
  renderJsonExportErrorDetail,
  renderJsonExportErrors,
} from '../src/json-export-errors.js';
import { parseJsonSongBytes, parseJsonSongText } from '../src/json-song.js';
import { isRecord } from '../src/json-syntax.js';
import {
  canonical,
  durationOf,
  edited,
  pitchOf,
  projectOf,
  schemaErrorsOf,
  tickOf,
  velocityOf,
} from './json-export-fixtures.js';
import { barsOf, rightOf } from './notation-fixtures.js';
import { fixtureBytes, presetNamed, TEST_CATALOG } from './song-fixtures.js';

/** The exported text of a project that must be representable. */
const exported = (project: Project): string => rightOf(exportJsonSong(TEST_CATALOG, project));

/** The refusal errors of a project that must not be representable. */
const refusal = (project: Project): readonly JsonExportError[] => {
  const result = exportJsonSong(TEST_CATALOG, project);
  if (E.isRight(result)) {
    throw new Error(`Expected a refusal, got: ${result.right}`);
  }
  return result.left;
};

/** The kinds of a refusal, in order. */
const kinds = (project: Project): readonly string[] =>
  refusal(project).map((error) => error.detail.kind);

/** An exported document as plain data. */
const documentOf = (text: string): Readonly<Record<string, unknown>> => {
  const parsed: unknown = JSON.parse(text);
  if (!isRecord(parsed)) {
    throw new Error('Export was not an object');
  }
  return parsed;
};

/** One field of an exported object, as an object. */
const recordField = (
  record: Readonly<Record<string, unknown>>,
  field: string,
): Readonly<Record<string, unknown>> => {
  const value = record[field];
  if (!isRecord(value)) {
    throw new Error(`Field ${field} was not an object`);
  }
  return value;
};

/** A placement stated in ticks. */
const placement = (
  id: string,
  track: Project['placements'][number]['track'],
  clip: string,
  start: number,
  offset: number,
  length: number,
): Placement => ({
  id: rightOf(parseIdentifier(id)),
  track,
  clip: rightOf(parseIdentifier(clip)),
  start: tickOf(start),
  offset: tickOf(offset),
  length: durationOf(length),
});

/** The first track index of a project, as the domain brands it. */
const trackIndex = (project: Project, index: number): Project['tracks'][number]['index'] => {
  const track = project.tracks.find((candidate) => candidate.index === index);
  if (track === undefined) {
    throw new Error('No such track');
  }
  return track.index;
};

/** A note clip replacing the default melody content. */
const withNotes = (
  notes: readonly {
    readonly pitch: number;
    readonly start: number;
    readonly duration: number;
    readonly velocity?: number;
  }[],
  bars = 1,
): Project => {
  const project = projectOf();
  const clip: Clip = {
    kind: 'note',
    id: rightOf(parseIdentifier('melody')),
    bars: barsOf(bars),
    notes: notes.map((note) => ({
      pitch: pitchOf(note.pitch),
      start: tickOf(note.start),
      duration: durationOf(note.duration),
      velocity: velocityOf(note.velocity ?? 100),
    })),
  };
  return edited(project, { clips: [clip], placements: [] });
};

describe('export of the shared fixtures', () => {
  it('round-trips every valid fixture through the schema, the parser, and a second export', () => {
    ['minimal.json', 'neon-commute.json', 'odd-meter.json'].forEach((name) => {
      const project = rightOf(parseJsonSongBytes(TEST_CATALOG, fixtureBytes(`valid/${name}`)));
      const text = exported(project);
      expect(schemaErrorsOf(text), name).toBe('');
      const again = rightOf(parseJsonSongText(TEST_CATALOG, text));
      expect(canonical(again), name).toEqual(canonical(project));
      // Stable, not merely equivalent: the second export is the same text.
      expect(exported(again), name).toBe(text);
      expect(text.endsWith('\n')).toBe(true);
      expect(text).toContain('\n  "format": "kvadrat",');
    });
  });

  it('folds the neon commute fills and gaps back into overrides, not a timeline', () => {
    const project = rightOf(
      parseJsonSongBytes(TEST_CATALOG, fixtureBytes('valid/neon-commute.json')),
    );
    const text = exported(project);
    expect(text).toContain('"clip": "drums-fill"');
    expect(text).toContain('"clip": null');
    expect(text).not.toContain('p-1');
    expect(text).not.toContain('placements');
  });
});

describe('notation rendering', () => {
  it('writes ties, rests, velocity, chords, triplets, and bar lines', () => {
    const project = projectOf({
      clips: {
        melody: { bars: 2, notes: 'C5+E5!110 2n - 8n . 8n A4 8t B4 8t C5 8t | D5 1n' },
      },
      sections: [{ name: 'main', bars: 2, clips: { lead: 'melody' } }],
    });
    const text = exported(project);
    expect(recordField(recordField(documentOf(text), 'clips'), 'melody')['notes']).toBe(
      'C5+E5!110 2n - 8n . A4 8t B4 C5 | D5 1n',
    );
    expect(canonical(rightOf(parseJsonSongText(TEST_CATALOG, text)))).toEqual(canonical(project));
  });

  it('spells sharps with no key and Bb, Eb, and Ab in a flat key', () => {
    const clips = { melody: { bars: 1, notes: 'A#4 4n D#4 G#4 C#5' } };
    expect(exported(projectOf({ clips }))).toContain('A#4 4n D#4 G#4 C#5');
    expect(exported(projectOf({ clips, key: 'Bb major' }))).toContain('Bb4 4n Eb4 Ab4 C#5');
    expect(exported(projectOf({ clips, key: 'Bb major' }))).toContain('"key": "Bb major"');
  });

  it('writes drum accents, ghosts, and thirty-second lanes only where needed', () => {
    const project = projectOf({
      tracks: [
        { id: 'lead', role: 'lead', preset: 'square-lead' },
        { id: 'drums', role: 'drums' },
      ],
      clips: {
        melody: { bars: 1, notes: 'C5 1n' },
        beat: {
          bars: 2,
          steps: {
            kick: 'x.......x.......',
            hat: ['..o...o...o...o>', '..o...o...o...o.'],
            snare: '.........x......................',
          },
        },
      },
      sections: [{ name: 'main', bars: 2, clips: { drums: 'beat' } }],
    });
    const steps = recordField(recordField(recordField(documentOf(exported(project)), 'clips'), 'beat'), 'steps');
    expect(steps['kick']).toBe('x.......x.......');
    expect(steps['hat']).toEqual(['..o...o...o...o>', '..o...o...o...o.']);
    expect(steps['snare']).toBe('.........x......................');
  });

  it('spells a continuing bar as one continuation and a changing bar per beat', () => {
    const project = projectOf({
      sections: [
        {
          name: 'main',
          bars: 4,
          chords: ['Am', 'Am', 'Am . F .', 'N.C.'],
          clips: { lead: 'melody' },
        },
      ],
    });
    const sections = documentOf(exported(project))['sections'];
    const first: unknown = Array.isArray(sections) ? sections[0] : undefined;
    expect(isRecord(first) ? first['chords'] : []).toEqual(['Am', '.', '. . F .', 'N.C.']);
  });

  it('keeps an empty note clip as rests and an empty drum clip as a silent lane', () => {
    const project = projectOf({
      clips: {
        melody: { bars: 1, notes: 'C5 1n' },
        spare: { bars: 1, notes: '. 1n' },
        quiet: { bars: 1, steps: { kick: '................' } },
      },
    });
    const text = exported(project);
    expect(canonical(rightOf(parseJsonSongText(TEST_CATALOG, text)))).toEqual(canonical(project));
  });
});

describe('document rendering', () => {
  it('carries metadata, custom presets, scenes, mixer, and effects exactly', () => {
    const project = projectOf({
      author: 'A Composer',
      comment: 'Stated in full.',
      key: 'F# minor',
      swing: 25,
      drumKit: 'electronic',
      tracks: [
        {
          id: 'lead',
          name: 'Lead Square',
          role: 'lead',
          preset: 'my-lead',
          mixer: { volume: 71, pan: -20, state: 'solo', delaySend: 30, reverbSend: 5 },
        },
      ],
      presets: {
        'my-lead': {
          waveform: 'pulse',
          duty: 25,
          volumeEnvelope: { values: [15, 12, 10], loopStart: 1 },
          pitchEnvelope: { values: [0, 100, 0] },
          dutyEnvelope: { values: [12.5, 25, 50] },
          arpeggio: { semitones: [0, 12, 7], framesPerStep: 3 },
          vibrato: { delayFrames: 9, rateHz: 5.25, depthCents: 40 },
        },
        unused: { waveform: 'noise' },
      },
      scenes: [{ name: 'verse', clips: { lead: 'melody' } }, { name: 'empty', clips: {} }],
      effects: {
        delay: { division: '8t', feedback: 44, level: 33 },
        reverb: { size: 66, level: 22 },
      },
    });
    const text = exported(project);
    expect(schemaErrorsOf(text)).toBe('');
    expect(canonical(rightOf(parseJsonSongText(TEST_CATALOG, text)))).toEqual(canonical(project));
    expect(text.indexOf('"my-lead"')).toBeLessThan(text.indexOf('"unused"'));
  });

  it('omits only trailing padding import recreates, and lists an empty interior track', () => {
    const project = projectOf({
      tracks: [
        { id: 'lead', role: 'lead', preset: 'square-lead' },
        { id: 'spare', role: 'other', preset: 'pulse-arp' },
        { id: 'drums', role: 'drums' },
      ],
    });
    const tracks = documentOf(exported(project))['tracks'];
    expect(Array.isArray(tracks) ? tracks.length : 0).toBe(3);
    expect(exported(project)).toContain('"id": "spare"');
    expect(exported(project)).not.toContain('track-4');
  });

  it('does not carry placement ids, slot numbers, or array order', () => {
    const project = projectOf({
      presets: { mine: { waveform: 'triangle' } },
      tracks: [{ id: 'lead', role: 'lead', preset: 'mine' }],
    });
    const moved = edited(project, {
      tracks: [...project.tracks].toReversed().map((track) =>
        track.kind === 'chip' && track.index === 0
          ? { ...track, preset: rightOf(parsePresetSlot(200)) }
          : track,
      ),
      presets: project.presets.map((slot, index): PresetSlotState =>
        index === 200
          ? (project.presets[64] ?? { kind: 'empty' })
          : index === 64
            ? { kind: 'empty' }
            : slot,
      ),
      placements: project.placements.map((placed, index) => ({
        ...placed,
        id: rightOf(parseIdentifier(`block-${String(index)}`)),
      })),
    });
    expect(canonical(rightOf(parseJsonSongText(TEST_CATALOG, exported(moved))))).toEqual(
      canonical(moved),
    );
  });
});

describe('folding', () => {
  it('folds a truncated repetition, a resume offset, a null gap, and a baseless override', () => {
    const project = projectOf({
      tracks: [
        { id: 'lead', role: 'lead', preset: 'square-lead' },
        { id: 'bass', role: 'bass', preset: 'triangle-bass' },
      ],
      clips: {
        melody: { bars: 2, notes: 'C5 1n | E5 1n' },
        fill: { bars: 1, notes: 'G5 1n' },
        low: { bars: 2, notes: 'A1 1n | C2 1n' },
      },
      sections: [
        {
          name: 'seven',
          bars: 7,
          clips: { lead: 'melody' },
          overrides: [
            { bar: 3, track: 'lead', clip: 'fill' },
            { bar: 6, track: 'lead', clip: null },
            { bar: 2, track: 'bass', clip: 'low' },
          ],
        },
      ],
    });
    const text = exported(project);
    expect(canonical(rightOf(parseJsonSongText(TEST_CATALOG, text)))).toEqual(canonical(project));
    expect(text).toContain('"lead": "melody"');
  });

  it('folds a trimmed placement a base and null overrides expand to exactly', () => {
    const base = projectOf({
      clips: { melody: { bars: 2, notes: 'C5 1n | E5 1n' } },
      sections: [{ name: 'main', bars: 4 }],
    });
    // Bar 2 alone, the second bar of the clip: a base clip silenced
    // around it expands to exactly this placement, offset included.
    const project = edited(base, {
      placements: [placement('only', trackIndex(base, 0), 'melody', 1920, 1920, 1920)],
    });
    expect(canonical(rightOf(parseJsonSongText(TEST_CATALOG, exported(project))))).toEqual(
      canonical(project),
    );
  });

  it('refuses a same-sounding arrangement whose placements differ', () => {
    const base = projectOf({
      clips: { melody: { bars: 1, notes: '. 1n' } },
      sections: [{ name: 'main', bars: 4 }],
    });
    // A silent clip trimmed to half a bar sounds like nothing, and is
    // still not the arrangement JSON would expand to.
    const project = edited(base, {
      placements: [placement('quiet', trackIndex(base, 0), 'melody', 0, 0, 960)],
    });
    expect(kinds(project)).toEqual(['placement-not-bar-aligned']);
  });
});

describe('refusals', () => {
  it('refuses no clips, and every note notation kind', () => {
    const project = projectOf();
    expect(kinds(edited(project, { clips: [], placements: [] }))).toEqual(['no-clips']);
    expect(
      kinds(withNotes([
        { pitch: 72, start: 0, duration: 960 },
        { pitch: 74, start: 480, duration: 480 },
      ])),
    ).toContain('notes-overlap');
    expect(
      kinds(withNotes([
        { pitch: 72, start: 0, duration: 480 },
        { pitch: 76, start: 0, duration: 960 },
      ])),
    ).toContain('chord-notes-differ');
    expect(
      kinds(withNotes([
        { pitch: 72, start: 0, duration: 480 },
        { pitch: 72, start: 0, duration: 480 },
      ])),
    ).toContain('duplicate-pitch');
    expect(
      kinds(
        withNotes(
          Array.from({ length: 9 }, (_, index) => ({
            pitch: 60 + index,
            start: 0,
            duration: 480,
          })),
        ),
      ),
    ).toContain('chord-too-many-pitches');
    expect(kinds(withNotes([{ pitch: 72, start: 0, duration: 100 }]))).toEqual([
      'unspellable-span',
    ]);
    const dense = withNotes(
      Array.from({ length: 512 }, (_, group) =>
        Array.from({ length: 8 }, (_, index) => ({
          pitch: 60 + index,
          start: group * 120,
          duration: 120,
        })),
      ).flat(),
      32,
    );
    expect(kinds(dense)).toEqual(['note-notation-too-long']);
  });

  it('refuses every drum kind', () => {
    const project = projectOf({
      clips: { melody: { bars: 1, notes: 'C5 1n' }, beat: { bars: 1, steps: { kick: 'x...............' } } },
    });
    /** The project with stated drum hits. */
    const withHits = (
      hits: readonly { readonly start: number; readonly velocity: number }[],
    ): Project =>
      edited(project, {
        clips: project.clips.map((clip) =>
          clip.kind === 'drum'
            ? {
                ...clip,
                hits: hits.map((hit) => ({
                  sound: 'kick' as const,
                  start: tickOf(hit.start),
                  velocity: velocityOf(hit.velocity),
                })),
              }
            : clip,
        ),
      });
    expect(kinds(withHits([{ start: 30, velocity: 100 }]))).toEqual(['drum-hit-off-grid']);
    expect(kinds(withHits([{ start: 0, velocity: 90 }]))).toEqual(['drum-hit-velocity']);
    expect(
      kinds(withHits([
        { start: 0, velocity: 100 },
        { start: 0, velocity: 127 },
      ])),
    ).toEqual(['duplicate-drum-hit']);
  });

  it('refuses placements across a section, unfoldable combinations, and override overflow', () => {
    const two = projectOf({
      clips: { melody: { bars: 2, notes: 'C5 1n | E5 1n' } },
      sections: [
        { name: 'a', bars: 2 },
        { name: 'b', bars: 2 },
      ],
    });
    expect(
      kinds(
        edited(two, {
          placements: [placement('cross', trackIndex(two, 0), 'melody', 1920, 0, 3840)],
        }),
      ),
    ).toEqual(['placement-crosses-section']);

    const pair = projectOf({
      clips: {
        melody: { bars: 2, notes: 'C5 1n | E5 1n' },
        other: { bars: 2, notes: 'D5 1n | F5 1n' },
      },
      sections: [{ name: 'main', bars: 4 }],
    });
    expect(
      kinds(
        edited(pair, {
          placements: [
            placement('one', trackIndex(pair, 0), 'melody', 0, 0, 1920),
            placement('two', trackIndex(pair, 0), 'other', 1920, 1920, 1920),
          ],
        }),
      ),
    ).toEqual(['arrangement-unfoldable']);

    const wide = projectOf({
      tracks: [
        ...['lead', 'arp', 'pad', 'bass', 'noise', 'extra', 'more'].map((id) => ({
          id,
          role: 'other',
          preset: 'square-lead',
        })),
        { id: 'drums', role: 'drums' },
      ],
      clips: {
        melody: { bars: 1, notes: 'C5 1n' },
        beat: { bars: 1, steps: { kick: 'x...............' } },
      },
      sections: [{ name: 'long', bars: 64 }],
    });
    const alternating = edited(wide, {
      placements: wide.tracks.flatMap((track) =>
        Array.from({ length: 32 }, (_, index) =>
          placement(
            `p-${String(track.index)}-${String(index)}`,
            track.index,
            track.kind === 'drums' ? 'beat' : 'melody',
            index * 2 * 1920,
            0,
            1920,
          ),
        ),
      ),
    });
    expect(kinds(alternating)).toEqual(['too-many-overrides']);
  });

  it('refuses preset kinds and a document past the file limit', () => {
    const project = projectOf();
    expect(
      kinds(
        edited(project, {
          tracks: project.tracks.map((track) =>
            track.kind === 'chip' && track.index === 0
              ? { ...track, preset: rightOf(parsePresetSlot(100)) }
              : track,
          ),
        }),
      ),
    ).toEqual(['track-preset-empty']);

    const shadowed = edited(project, {
      tracks: project.tracks.map((track) =>
        track.kind === 'chip' && track.index === 0
          ? { ...track, preset: rightOf(parsePresetSlot(100)) }
          : track,
      ),
      presets: project.presets.map((slot, index): PresetSlotState =>
        index === 0
          ? { kind: 'empty' }
          : index === 100
            ? {
                kind: 'occupied',
                preset: {
                  ...presetNamed('square-lead'),
                  voice: { kind: 'pulse', duty: 25, dutyEnvelope: O.none },
                },
              }
            : slot,
      ),
    });
    // The padding tracks point at the emptied slot 0 but are omitted, so
    // the shadow is the one refusal.
    expect(kinds(shadowed)).toEqual(['preset-shadows-factory']);

    const many = edited(project, {
      presets: project.presets.map((slot, index): PresetSlotState =>
        index >= 64 && index < 64 + 192
          ? { kind: 'occupied', preset: presetNamed(`custom-${String(index)}`) }
          : index === 10
            ? { kind: 'occupied', preset: presetNamed('custom-extra') }
            : slot,
      ),
    });
    expect(kinds(many)).toEqual(['too-many-custom-presets']);

    const huge = projectOf({
      timeSignature: '32/2',
      clips: { melody: { bars: 1, notes: '. 1n. '.repeat(10) + '. 1n' } },
      sections: [{ name: 'main', bars: 1 }],
    });
    const drumClips: readonly Clip[] = Array.from({ length: 23 }, (_, clip) => ({
      kind: 'drum',
      id: rightOf(parseIdentifier(`beat-${String(clip)}`)),
      bars: barsOf(32),
      hits: DRUM_SOUNDS.flatMap((sound) =>
        Array.from({ length: 32 }, (_, bar) => ({
          sound,
          start: tickOf(bar * 30720 + 60 + bar * 120),
          velocity: velocityOf(100),
        })),
      ),
    }));
    expect(kinds(edited(huge, { clips: [...huge.clips, ...drumClips], placements: [] }))).toEqual([
      'document-too-large',
    ]);
  });

  it('lists every unrepresentable item together, in musical units', () => {
    const project = projectOf({
      clips: {
        melody: { bars: 1, notes: 'C5 1n' },
        beat: { bars: 1, steps: { kick: 'x...............' } },
      },
      sections: [{ name: 'main', bars: 4 }],
    });
    const broken = edited(project, {
      clips: project.clips.map((clip) =>
        clip.kind === 'note'
          ? {
              ...clip,
              notes: [
                { pitch: pitchOf(72), start: tickOf(0), duration: durationOf(100), velocity: velocityOf(100) },
                { pitch: pitchOf(74), start: tickOf(480), duration: durationOf(110), velocity: velocityOf(100) },
              ],
            }
          : {
              ...clip,
              hits: [{ sound: 'kick' as const, start: tickOf(30), velocity: velocityOf(90) }],
            },
      ),
      placements: [placement('nudged', trackIndex(project, 0), 'melody', 30, 0, 1920)],
    });
    const errors = refusal(broken);
    expect(errors.map((error) => error.detail.kind)).toEqual([
      'drum-hit-off-grid',
      'drum-hit-velocity',
      'unspellable-span',
      'unspellable-span',
      'placement-not-bar-aligned',
    ]);
    const text = renderJsonExportErrors(errors);
    expect(text).toContain('clips.melody');
    expect(text).toContain('100 ticks');
    expect(text).toContain('lossy');
  });
});

describe('lossy export', () => {
  it('changes nothing in a representable project', () => {
    const project = projectOf();
    const result = rightOf(exportJsonSongLossy(TEST_CATALOG, project));
    expect(result.changes).toEqual([]);
    expect(result.text).toBe(exported(project));
  });

  it('quantizes and drops, reports every change, and the report is what changed', () => {
    const project = projectOf({
      tracks: [
        { id: 'lead', role: 'lead', preset: 'square-lead' },
        { id: 'drums', role: 'drums' },
      ],
      clips: {
        melody: { bars: 1, notes: 'C5 1n' },
        beat: { bars: 1, steps: { kick: 'x...............' } },
      },
      sections: [{ name: 'main', bars: 4 }],
    });
    const broken = edited(project, {
      clips: project.clips.map((clip) =>
        clip.kind === 'note'
          ? {
              ...clip,
              notes: [
                { pitch: pitchOf(72), start: tickOf(30), duration: durationOf(500), velocity: velocityOf(100) },
                { pitch: pitchOf(74), start: tickOf(300), duration: durationOf(480), velocity: velocityOf(100) },
              ],
            }
          : {
              ...clip,
              hits: [{ sound: 'kick' as const, start: tickOf(90), velocity: velocityOf(90) }],
            },
      ),
      placements: [placement('nudged', trackIndex(project, 0), 'melody', 100, 0, 1800)],
    });
    const result = rightOf(exportJsonSongLossy(TEST_CATALOG, broken));
    expect(result.changes.map((change) => change.detail.kind)).toEqual([
      'drum-hit-quantized',
      'note-quantized',
      'note-dropped',
      'placement-quantized',
    ]);
    expect(schemaErrorsOf(result.text)).toBe('');
    const again = rightOf(parseJsonSongText(TEST_CATALOG, result.text));
    const melody = again.clips.find((clip) => clip.id === 'melody');
    expect(melody?.kind === 'note' ? melody.notes : []).toEqual([
      { pitch: 72, start: 60, duration: 480, velocity: 100 },
    ]);
    const beat = again.clips.find((clip) => clip.id === 'beat');
    expect(beat?.kind === 'drum' ? beat.hits : []).toEqual([
      { sound: 'kick', start: 120, velocity: 100 },
    ]);
    expect(
      again.placements.map(({ start, offset, length }) => ({ start, offset, length })),
    ).toEqual([{ start: 0, offset: 0, length: 1920 }]);
    expect(renderJsonExportChanges(result.changes)).toContain('clips.melody');
  });

  it('drops what it cannot fold and replaces an empty preset, by name', () => {
    const pair = projectOf({
      clips: {
        melody: { bars: 2, notes: 'C5 1n | E5 1n' },
        other: { bars: 2, notes: 'D5 1n | F5 1n' },
      },
      sections: [{ name: 'main', bars: 4 }],
    });
    const broken = edited(pair, {
      tracks: pair.tracks.map((track) =>
        track.kind === 'chip' && track.index === 0
          ? { ...track, preset: rightOf(parsePresetSlot(100)) }
          : track,
      ),
      placements: [
        placement('one', trackIndex(pair, 0), 'melody', 0, 0, 1920),
        placement('two', trackIndex(pair, 0), 'other', 1920, 1920, 1920),
      ],
    });
    const result = rightOf(exportJsonSongLossy(TEST_CATALOG, broken));
    expect(result.changes.map((change) => change.detail.kind)).toEqual([
      'placement-dropped',
      'placement-dropped',
      'preset-replaced',
    ]);
    expect(rightOf(parseJsonSongText(TEST_CATALOG, result.text)).placements).toEqual([]);
  });

  it('still refuses what loss cannot repair: no clips', () => {
    const project = projectOf();
    const result = exportJsonSongLossy(
      TEST_CATALOG,
      edited(project, { clips: [], placements: [] }),
    );
    expect(E.isLeft(result) ? result.left.map((error) => error.detail.kind) : []).toEqual([
      'no-clips',
    ]);
  });
});

describe('messages', () => {
  it('renders every refusal and change kind with its facts', () => {
    const errors: readonly JsonExportErrorDetail[] = [
      { kind: 'no-clips' },
      { kind: 'document-too-large', bytes: 5000000, maxBytes: 4194304 },
      { kind: 'note-notation-too-long', characters: 12000, max: 10000 },
      { kind: 'notes-overlap', firstStart: 0, firstEnd: 960, secondStart: 480 },
      { kind: 'chord-notes-differ', start: 480 },
      { kind: 'duplicate-pitch', start: 0, pitch: 72 },
      { kind: 'chord-too-many-pitches', start: 0, count: 9, max: 8 },
      { kind: 'unspellable-span', span: 'gap', start: 100, ticks: 110 },
      { kind: 'drum-hit-off-grid', sound: 'kick', start: 30 },
      { kind: 'drum-hit-velocity', sound: 'hat', start: 0, velocity: 90 },
      { kind: 'duplicate-drum-hit', sound: 'snare', start: 0 },
      { kind: 'placement-crosses-section', placement: 'a', section: 'verse' },
      { kind: 'placement-not-bar-aligned', placement: 'a', start: 30, offset: 0, length: 1920, barTicks: 1920 },
      { kind: 'arrangement-unfoldable', placements: ['a', 'b'] },
      { kind: 'too-many-overrides', count: 200, max: 128 },
      { kind: 'track-preset-empty', track: 'lead', slot: 100 },
      { kind: 'preset-shadows-factory', name: 'square-lead' },
      { kind: 'too-many-custom-presets', count: 193, max: 192 },
    ];
    const rendered = errors.map(renderJsonExportErrorDetail);
    expect(rendered[0]).toBe(
      'the project has no clips, and a JSON song states 1 to 256. Write a clip first; an empty project lives in the binary format.',
    );
    expect(rendered.join('\n')).toContain('5000000 bytes');
    expect(rendered.join('\n')).toContain('ghost 55, normal 100, and accent 127');
    expect(rendered.join('\n')).toContain('"a", "b"');
    expect(rendered.every((text) => text.endsWith('.') && !text.includes('undefined'))).toBe(true);
    const changes: readonly JsonExportChangeDetail[] = [
      { kind: 'note-quantized', pitch: 72, fromStart: 30, toStart: 60, fromDuration: 500, toDuration: 480, fromVelocity: 100, toVelocity: 100 },
      { kind: 'note-dropped', pitch: 74, start: 300, reason: 'overlap' },
      { kind: 'drum-hit-quantized', sound: 'kick', fromStart: 90, toStart: 120, fromVelocity: 90, toVelocity: 100 },
      { kind: 'drum-hit-dropped', sound: 'kick', start: 0 },
      { kind: 'placement-quantized', placement: 'a', from: { start: 30, offset: 0, length: 1800 }, to: { start: 0, offset: 0, length: 1920 } },
      { kind: 'placement-dropped', placement: 'a', reason: 'unfoldable' },
      { kind: 'preset-replaced', track: 'lead', preset: 'square-lead' },
      { kind: 'preset-definition-dropped', name: 'mine', reason: 'shadows-factory' },
    ];
    const reports = changes.map(renderJsonExportChangeDetail);
    expect(reports.join('\n')).toContain('thirty-second grid');
    expect(reports.every((text) => text.endsWith('.') && !text.includes('undefined'))).toBe(true);
    expect(renderJsonExportChanges([])).toBe('');
  });

  it('lossy export drops shadowed and excess preset definitions, reported', () => {
    const project = projectOf();
    const shadowed = edited(project, {
      presets: project.presets.map((slot, index): PresetSlotState =>
        index === 0
          ? {
              kind: 'occupied',
              preset: {
                ...presetNamed('square-lead'),
                voice: { kind: 'pulse', duty: 25, dutyEnvelope: O.none },
              },
            }
          : index >= 64 && index < 64 + 192
            ? { kind: 'occupied', preset: presetNamed(`custom-${String(index)}`) }
            : index === 10
              ? { kind: 'occupied', preset: presetNamed('custom-extra') }
              : slot,
      ),
    });
    const result = rightOf(exportJsonSongLossy(TEST_CATALOG, shadowed));
    expect(result.changes.map((change) => change.detail.kind)).toEqual([
      'preset-definition-dropped',
      'preset-definition-dropped',
    ]);
    expect(schemaErrorsOf(result.text)).toBe('');
  });
});
