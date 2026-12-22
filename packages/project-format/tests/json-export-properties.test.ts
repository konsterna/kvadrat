import { parseIdentifier, parsePresetSlot } from '@kvadrat/domain/primitives';
import type { Project } from '@kvadrat/domain/project';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { exportJsonSong } from '../src/json-export.ts';
import { parseJsonSongText, parseJsonSongValue } from '../src/json-song.ts';
import { canonical, edited, schemaErrorsOf } from './json-export-fixtures.ts';
import { rightOf } from './notation-fixtures.ts';
import { TEST_CATALOG } from './song-fixtures.ts';

/**
 * The round-trip proposition for representable projects. The generator
 * states songs in JSON terms, because the representable projects are
 * exactly the image of import in the stated equality, then edits the
 * imported project out of that image where JSON carries no order:
 * placement ids renamed, tracks and clips and clip content reversed, a
 * custom preset moved to another slot. Export must still fold it, the
 * public schema must accept the text, and importing it must give the
 * same song in the equality `canonical` states.
 *
 * Limits: three tracks, clips of one or two bars built from eighths,
 * ties, and eighth triplets, drum lanes in sixteenths, at most two
 * overrides per track and section from stated shapes, and the meters
 * below rather than all 96. Thirty-seconds, dotted values, odd trims,
 * and the limits are example tests in `json-export.test.ts`.
 */

/** The meters generated, odd and compound included. */
const METERS: readonly {
  readonly text: string;
  readonly numerator: number;
  readonly eighths: number;
}[] = [
  { text: '4/4', numerator: 4, eighths: 8 },
  { text: '7/8', numerator: 7, eighths: 7 },
  { text: '3/4', numerator: 3, eighths: 6 },
  { text: '6/8', numerator: 6, eighths: 6 },
  { text: '5/4', numerator: 5, eighths: 10 },
  { text: '2/2', numerator: 2, eighths: 8 },
  { text: '13/8', numerator: 13, eighths: 13 },
  { text: '1/4', numerator: 1, eighths: 2 },
];

/** One generated section's choices. */
type SectionSpec = {
  readonly bars: number;
  readonly lead: number;
  readonly bass: number;
  readonly drums: number;
  readonly chords: number;
  readonly seed: number;
};

/** One generated song's choices. */
type SongSpec = {
  readonly meter: number;
  readonly tempo: number;
  readonly key: number;
  readonly custom: boolean;
  readonly scenes: boolean;
  readonly pattern: readonly number[];
  readonly sections: readonly SectionSpec[];
};

/** A pattern value, wrapping, so any clip length reads the same generator. */
const pick = (pattern: readonly number[], index: number): number =>
  pattern[Math.abs(index) % Math.max(1, pattern.length)] ?? 0;

/**
 * One bar of note notation from eighths: single events, a tied pair, or
 * three eighth triplets where two eighths remain, so ties and triplets
 * are generated and not only exampled.
 */
const noteBar = (
  eighths: number,
  pattern: readonly number[],
  offset: number,
  tokens: readonly string[],
): string => {
  /** Events from a position to the bar end. */
  const build = (position: number, events: readonly string[]): readonly string[] => {
    if (position >= eighths) {
      return events;
    }
    const choice = pick(pattern, offset + position * 3);
    const token = tokens[choice % tokens.length] ?? 'C5';
    if (eighths - position >= 2 && choice % 7 === 0) {
      return build(position + 2, [...events, 'A4 8t', 'B4 8t', 'C5 8t']);
    }
    if (eighths - position >= 2 && choice % 7 === 1 && token !== '.') {
      return build(position + 2, [...events, `${token} 8n`, '-']);
    }
    return build(position + 1, [...events, `${token} 8n`]);
  };
  return build(0, []).join(' ');
};

/** A note clip of stated bars. */
const noteClip = (
  bars: number,
  eighths: number,
  pattern: readonly number[],
  offset: number,
  tokens: readonly string[],
): Readonly<Record<string, unknown>> => ({
  bars,
  notes: Array.from({ length: bars }, (_, bar) =>
    noteBar(eighths, pattern, offset + bar * 17, tokens),
  ).join(' | '),
});

/** One drum lane of sixteenths, accents and ghosts included. */
const drumLane = (steps: number, pattern: readonly number[], offset: number): string =>
  Array.from({ length: steps }, (_, index) => {
    const choice = pick(pattern, offset + index * 5) % 6;
    return choice === 0 ? 'x' : choice === 1 ? '>' : choice === 2 ? 'o' : '.';
  }).join('');

/** One track of one section from a stated shape: base, overrides, both, or neither. */
const shape = (
  scenario: number,
  bars: number,
  track: string,
  base: string,
  fill: string,
): {
  readonly base: readonly (readonly [string, string])[];
  readonly overrides: readonly Readonly<Record<string, unknown>>[];
  readonly tags: readonly string[];
} => {
  switch (scenario % 6) {
    case 0:
      return { base: [], overrides: [], tags: ['silent'] };
    case 1:
      return { base: [[track, base]], overrides: [], tags: bars % 2 === 1 ? ['truncated'] : [] };
    case 2:
      return {
        base: [[track, base]],
        overrides: [{ bar: bars, track, clip: null }],
        tags: ['null-override'],
      };
    case 3:
      return {
        base: [[track, base]],
        overrides: [{ bar: bars, track, clip: fill }],
        tags: ['clip-override', 'resume-or-truncate'],
      };
    case 4:
      return {
        base: [],
        overrides: [{ bar: Math.min(2, bars), track, clip: fill }],
        tags: ['baseless-override'],
      };
    default:
      return bars >= 3
        ? {
            base: [[track, base]],
            overrides: [
              { bar: 1, track, clip: null },
              { bar: bars, track, clip: fill },
            ],
            tags: ['null-override', 'clip-override'],
          }
        : { base: [[track, base]], overrides: [], tags: [] };
  }
};

/** The chords of one section: unstated, one slot a bar, or per beat. */
const chordsOf = (
  spec: SectionSpec,
  numerator: number,
): { readonly chords?: readonly string[]; readonly tags: readonly string[] } => {
  const names = ['Am', 'F', 'C', 'E7', 'Bbmaj7', 'F#m7b5', 'N.C.', 'C/E'];
  if (spec.chords % 3 === 0) {
    return { tags: ['unstated-chords'] };
  }
  if (spec.chords % 3 === 1 || numerator === 1) {
    return {
      chords: Array.from(
        { length: spec.bars },
        (_, bar) => names[(spec.seed + bar) % names.length] ?? 'Am',
      ),
      tags: ['bar-chords'],
    };
  }
  return {
    chords: Array.from({ length: spec.bars }, (_, bar) =>
      Array.from({ length: numerator }, (_, beat) =>
        beat === 0
          ? (names[(spec.seed + bar) % names.length] ?? 'Am')
          : beat === Math.floor(numerator / 2)
            ? (names[(spec.seed + bar + 3) % names.length] ?? 'F')
            : '.',
      ).join(' '),
    ),
    tags: ['beat-chords'],
  };
};

/** A generated song as a JSON document, with what it exercised. */
const songOf = (
  spec: SongSpec,
): { readonly document: Readonly<Record<string, unknown>>; readonly tags: readonly string[] } => {
  const meter = METERS[spec.meter % METERS.length] ?? { text: '4/4', numerator: 4, eighths: 8 };
  const steps = meter.eighths * 2;
  const lead = ['C5', 'E5', 'G5', 'A5!110', '.', 'C5+E5+G5', 'A#4', 'D5'];
  const low = ['A1', 'C2', 'E2', '.', 'F1', 'G1!90'];
  const sections = spec.sections.map((section, index) => {
    const tracks = [
      shape(section.lead, section.bars, 'lead', 'lead-a', 'lead-b'),
      shape(section.bass, section.bars, 'bass', 'bass-a', 'lead-b'),
      shape(section.drums, section.bars, 'drums', 'beat-b', 'beat'),
    ];
    const chords = chordsOf(section, meter.numerator);
    const bases = tracks.flatMap((track) => track.base);
    const overrides = tracks.flatMap((track) => track.overrides);
    return {
      section: {
        name: `section-${String(index + 1)}`,
        bars: section.bars,
        ...(chords.chords === undefined ? {} : { chords: chords.chords }),
        ...(bases.length === 0 ? {} : { clips: Object.fromEntries(bases) }),
        ...(overrides.length === 0 ? {} : { overrides }),
      },
      tags: [...tracks.flatMap((track) => track.tags), ...chords.tags],
    };
  });
  const keys = [undefined, 'A minor', 'Bb major', 'F# minor'];
  const key = keys[spec.key % keys.length];
  return {
    document: {
      format: 'kvadrat',
      formatVersion: '0.2',
      title: 'Generated',
      tempo: spec.tempo,
      timeSignature: meter.text,
      ...(key === undefined ? {} : { key }),
      swing: spec.tempo % 101,
      tracks: [
        { id: 'lead', role: 'lead', preset: 'square-lead', mixer: { volume: 70, pan: 10 } },
        { id: 'bass', role: 'bass', preset: spec.custom ? 'mine' : 'triangle-bass' },
        { id: 'drums', role: 'drums' },
      ],
      ...(spec.custom
        ? {
            presets: {
              mine: {
                waveform: 'pulse',
                duty: 25,
                volumeEnvelope: { values: [15, 10, 8], loopStart: 1 },
                arpeggio: { semitones: [0, 12] },
              },
              spare: { waveform: 'noise' },
            },
          }
        : {}),
      clips: {
        'lead-a': noteClip(2, meter.eighths, spec.pattern, 0, lead),
        'lead-b': noteClip(1, meter.eighths, spec.pattern, 31, lead),
        'bass-a': noteClip(2, meter.eighths, spec.pattern, 57, low),
        beat: {
          bars: 1,
          steps: {
            kick: drumLane(steps, spec.pattern, 3),
            hat: drumLane(steps, spec.pattern, 11),
          },
        },
        'beat-b': {
          bars: 2,
          steps: {
            kick: drumLane(steps, spec.pattern, 23),
            snare: [drumLane(steps, spec.pattern, 41), drumLane(steps, spec.pattern, 43)],
          },
        },
        unused: noteClip(1, meter.eighths, spec.pattern, 71, lead),
      },
      sections: sections.map(({ section }) => section),
      ...(spec.scenes
        ? { scenes: [{ name: 'loop', clips: { lead: 'lead-a', drums: 'beat' } }] }
        : {}),
    },
    tags: [
      meter.text,
      ...(spec.custom ? ['custom-preset'] : []),
      ...(spec.scenes ? ['scene'] : []),
      ...sections.flatMap(({ tags }) => tags),
    ],
  };
};

/**
 * The imported project edited out of import's image where JSON carries
 * no order: ids renamed, arrays reversed, a custom preset moved.
 */
const rearranged = (project: Project, custom: boolean): Project =>
  edited(project, {
    tracks: [...project.tracks].toReversed().map((track) =>
      custom && track.kind === 'chip' && track.index === 1
        ? { ...track, preset: rightOf(parsePresetSlot(150)) }
        : track,
    ),
    clips: [...project.clips].toReversed().map((clip) =>
      clip.kind === 'note'
        ? { ...clip, notes: [...clip.notes].toReversed() }
        : { ...clip, hits: [...clip.hits].toReversed() },
    ),
    placements: [...project.placements].toReversed().map((placement, index) => ({
      ...placement,
      id: rightOf(parseIdentifier(`block-${String(index)}`)),
    })),
    presets: custom
      ? project.presets.map((slot, index) =>
          index === 150
            ? (project.presets[64] ?? { kind: 'empty' as const })
            : index === 64
              ? { kind: 'empty' as const }
              : slot,
        )
      : project.presets,
  });

/** The generated song choices. */
const songs: fc.Arbitrary<SongSpec> = fc.record({
  meter: fc.integer({ min: 0, max: 7 }),
  tempo: fc.integer({ min: 40, max: 240 }),
  key: fc.integer({ min: 0, max: 3 }),
  custom: fc.boolean(),
  scenes: fc.boolean(),
  pattern: fc.array(fc.integer({ min: 0, max: 23 }), { minLength: 24, maxLength: 24 }),
  sections: fc.array(
    fc.record({
      bars: fc.integer({ min: 1, max: 8 }),
      lead: fc.integer({ min: 0, max: 5 }),
      bass: fc.integer({ min: 0, max: 5 }),
      drums: fc.integer({ min: 0, max: 5 }),
      chords: fc.integer({ min: 0, max: 2 }),
      seed: fc.integer({ min: 0, max: 7 }),
    }),
    { minLength: 1, maxLength: 3 },
  ),
});

describe('JSON export round-trip', () => {
  it('imports the export of a generated representable project to the same song', async () => {
    const seen: string[] = [];
    await fc.assert(
      fc.property(songs, (spec) => {
        const { document, tags } = songOf(spec);
        seen.push(...tags);
        const project = rearranged(rightOf(parseJsonSongValue(TEST_CATALOG, document)), spec.custom);
        const text = rightOf(exportJsonSong(TEST_CATALOG, project));
        expect(schemaErrorsOf(text)).toBe('');
        const again = rightOf(parseJsonSongText(TEST_CATALOG, text));
        expect(canonical(again)).toEqual(canonical(project));
        expect(rightOf(exportJsonSong(TEST_CATALOG, again))).toBe(text);
      }),
      { seed: 20261220, numRuns: 120 },
    );
    // The generator is part of the proposition, so it is judged: odd
    // meters, every override shape, custom presets, scenes, and chord
    // spellings all occur in number at this seed, well under what it
    // produces and well over a degenerate generator.
    /** How often a tag occurred. */
    const count = (tag: string): number => seen.filter((entry) => entry === tag).length;
    expect(new Set(seen.filter((tag) => tag.includes('/'))).size).toBeGreaterThanOrEqual(6);
    expect(count('7/8') + count('13/8') + count('5/4')).toBeGreaterThan(15);
    expect(count('null-override')).toBeGreaterThan(30);
    expect(count('clip-override')).toBeGreaterThan(30);
    expect(count('baseless-override')).toBeGreaterThan(15);
    expect(count('truncated')).toBeGreaterThan(5);
    expect(count('custom-preset')).toBeGreaterThan(30);
    expect(count('scene')).toBeGreaterThan(30);
    expect(count('beat-chords')).toBeGreaterThan(20);
    expect(count('unstated-chords')).toBeGreaterThan(20);
  }, 30_000);
});
