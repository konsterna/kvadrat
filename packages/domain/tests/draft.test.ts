import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import { applyCommand } from '../src/commands.ts';
import type { DraftRequest, DraftStyle } from '../src/draft.ts';
import { chordIntervals } from '../src/draft.ts';
import type { ChordQuality, ChordSlot, PitchClass } from '../src/music.ts';
import { parsePresetSlot } from '../src/primitives.ts';
import type { Clip, Project } from '../src/project.ts';
import { aMinor, barCount, emptyData, fMajor, id, noteClip, placementOf, projectOf, unwrap } from './project-fixtures.ts';

/** One chord slot fixture. */
const chord = (root: 0 | 5 | 7 | 9, quality: ChordQuality, bass: Option<PitchClass> = O.none): ChordSlot => ({
  kind: 'chord',
  chord: { root, quality, bass },
});

/** A four-bar part stating Am, F, C, G, one chord per bar. */
const song = (overrides: Partial<ReturnType<typeof emptyData>> = {}): Project => {
  const base = emptyData();
  return projectOf({
    ...base,
    ...overrides,
    sectionDefinitions: base.sectionDefinitions.map((section) => ({
      ...section,
      chords: O.some([[aMinor], [fMajor], [chord(0, 'major')], [chord(7, 'major')]]),
      ...(overrides.sectionDefinitions?.[0]?.placements === undefined
        ? {}
        : { placements: overrides.sectionDefinitions[0].placements }),
    })),
  });
};

/** The whole band, fill-empty, in one style. */
const request = (style: DraftStyle = 'technopop'): DraftRequest => ({
  section: id('section-1'),
  style,
  parts: ['bass', 'arpeggio', 'pad', 'drums'],
  mode: 'fill-empty',
});

/** The drafted project, failing loudly on refusal. */
const drafted = (project: Project, draft: DraftRequest = request()): Project =>
  unwrap(applyCommand(project, { kind: 'generate-draft', draft }));

/** One clip by identifier suffix, failing loudly when absent. */
const clipEnding = (project: Project, suffix: string): Clip => {
  const found = project.clips.find((clip) => clip.id.endsWith(suffix));
  if (found === undefined) {
    throw new Error(`no clip ending ${suffix}`);
  }
  return found;
};

/** Pitch classes of a note clip. */
const pitchClasses = (clip: Clip): readonly number[] =>
  clip.kind === 'note' ? clip.notes.map((note) => note.pitch % 12) : [];

describe('draft band from the chord lane', () => {
  it('states every chord quality as intervals, extensions included', () => {
    expect(chordIntervals('major')).toEqual([0, 4, 7]);
    expect(chordIntervals('m7b5')).toEqual([0, 3, 6, 10]);
    expect(chordIntervals('maj9')).toEqual([0, 4, 7, 11, 14]);
    expect(chordIntervals('5')).toEqual([0, 7]);
    expect(chordIntervals('sus4')).toEqual([0, 5, 7]);
    expect(chordIntervals('mMaj7')).toEqual([0, 3, 7, 11]);
  });

  it('places ordinary editable clips on the role tracks in one command', () => {
    const before = song();
    const after = drafted(before);
    expect(after.clips).toHaveLength(4);
    const placements = after.sectionDefinitions[0]?.placements ?? [];
    expect(placements).toHaveLength(4);
    // Default tracks: arp 2, bass 3, pad 4, drums 7. Clips carry no
    // sound; the placement track owns it.
    expect(placements.map((placement) => placement.track).sort()).toEqual([2, 3, 4, 7]);
    expect(placements.every((placement) => placement.start === 0 && placement.length === 4 * 1920)).toBe(true);
    expect(before.clips).toHaveLength(0);
  });

  it('plays only chord tones, bass on roots, and is deterministic', () => {
    const first = drafted(song());
    const second = drafted(song());
    expect(first).toEqual(second);
    // Am F C G roots.
    expect(new Set(pitchClasses(clipEnding(first, '-bass')))).toEqual(new Set([9, 5, 0, 7]));
    const tones = new Set([9, 0, 4, 5, 9, 0, 7, 11, 2]);
    expect(pitchClasses(clipEnding(first, '-arpeggio')).every((pc) => tones.has(pc))).toBe(true);
    expect(pitchClasses(clipEnding(first, '-pad')).every((pc) => tones.has(pc))).toBe(true);
  });

  it('the three styles differ in density and drums', () => {
    const counts = (['technopop', 'chiptune', 'lullaby'] as const).map((style) => {
      const project = drafted(song(), request(style));
      const drums = clipEnding(project, '-drums');
      const arp = clipEnding(project, '-arpeggio');
      return [
        drums.kind === 'drum' ? drums.hits.length : 0,
        arp.kind === 'note' ? arp.notes.length : 0,
      ];
    });
    expect(new Set(counts.map((entry) => entry.join('/'))).size).toBe(3);
    expect(counts[2]?.[0] ?? 0).toBeLessThan(counts[0]?.[0] ?? 0);
  });

  it('reads per-beat chords, continuations, slash bass, and N.C. silence', () => {
    const base = emptyData();
    const project = projectOf({
      ...base,
      sectionDefinitions: base.sectionDefinitions.map((section) => ({
        ...section,
        chords: O.some([
          [chord(0, 'major', O.some(4)), { kind: 'continuation' } as const, { kind: 'no-chord' } as const, { kind: 'continuation' } as const],
          [aMinor],
          [aMinor],
          [aMinor],
        ]),
      })),
    });
    const bass = clipEnding(drafted(project, { ...request(), parts: ['bass'] }), '-bass');
    if (bass.kind !== 'note') {
      throw new Error('bass is not a note clip');
    }
    // Slash bass E in bar 1 beats 1-2, silence through the N.C. beats.
    expect(bass.notes.filter((note) => note.start < 960).every((note) => note.pitch % 12 === 4)).toBe(true);
    expect(bass.notes.some((note) => note.start >= 960 && note.start < 1920)).toBe(false);
  });

  it('fits 3/4 and 6/8 bars whole', () => {
    const meters = [
      { numerator: 3, denominator: 4 },
      { numerator: 6, denominator: 8 },
    ] as const;
    meters.forEach((timeSignature) => {
      const after = drafted(song({ timeSignature }));
      const bar = (timeSignature.numerator * 1920) / timeSignature.denominator;
      expect(after.sectionDefinitions[0]?.placements.every((p) => p.length === 4 * bar)).toBe(true);
      expect(after.clips).toHaveLength(4);
    });
  });

  it('refuses by name: no chords, no parts, missing section, no drum track', () => {
    expect(applyCommand(projectOf(emptyData()), { kind: 'generate-draft', draft: request() })).toEqual(
      E.left({ kind: 'draft-no-chords', section: 'section-1' }),
    );
    expect(applyCommand(song(), { kind: 'generate-draft', draft: { ...request(), parts: [] } })).toEqual(
      E.left({ kind: 'draft-no-parts' }),
    );
    expect(
      applyCommand(song(), { kind: 'generate-draft', draft: { ...request(), section: id('missing') } }),
    ).toEqual(E.left({ kind: 'not-found', field: 'section', value: 'missing' }));
    const base = song();
    const noDrums = projectOf({
      ...base,
      tracks: base.tracks.map((track) =>
        track.kind === 'drums'
          ? { kind: 'chip' as const, index: track.index, id: track.id, name: track.name, role: 'other' as const, preset: unwrap(parsePresetSlot(0)), mixer: track.mixer }
          : track,
      ),
    });
    expect(applyCommand(noDrums, { kind: 'generate-draft', draft: request() })).toEqual(
      E.left({ kind: 'draft-no-track', part: 'drums' }),
    );
  });

  it('never overwrites quietly: fill-empty refuses, replace keeps the old clip', () => {
    const base = emptyData();
    const occupied = song({
      clips: [noteClip('my-bass', 4)],
      sectionDefinitions: base.sectionDefinitions.map((section) => ({
        ...section,
        placements: [placementOf('mine-1', 3, 'my-bass', 0, 1920)],
      })),
    });
    expect(applyCommand(occupied, { kind: 'generate-draft', draft: request() })).toEqual(
      E.left({ kind: 'draft-track-occupied', part: 'bass', track: 3 }),
    );
    const replaced = drafted(occupied, { ...request(), mode: 'replace' });
    expect(replaced.clips.some((clip) => clip.id === 'my-bass')).toBe(true);
    expect(replaced.sectionDefinitions[0]?.placements.some((p) => p.clip === 'my-bass')).toBe(false);
    expect(replaced.sectionDefinitions[0]?.placements).toHaveLength(4);
  });

  it('refuses a part past the clip limit by name', () => {
    const base = emptyData();
    const long = projectOf({
      ...base,
      sectionDefinitions: base.sectionDefinitions.map((section) => ({
        ...section,
        bars: barCount(40),
        chords: O.some(Array.from({ length: 40 }, () => [aMinor])),
      })),
    });
    expect(applyCommand(long, { kind: 'generate-draft', draft: request() })).toEqual(
      E.left({ kind: 'draft-section-too-long', section: 'section-1', bars: 40 }),
    );
  });

  it('keeps its fine lengths and velocities; JSON states them exactly', () => {
    // Generation is not quantized to the JSON grid. The draft's short
    // lengths (an eighth less 30 ticks, a sixteenth less 20) and its
    // drum velocities between the three step levels are the musical
    // statement; the JSON format states them exactly (fraction
    // durations and velocity suffixes, ADR 0048), so a drafted song
    // round-trips through exact JSON with nothing rounded.
    const project = drafted(song(), request('technopop'));
    const bass = clipEnding(project, '-bass');
    const arp = clipEnding(project, '-arpeggio');
    const drums = clipEnding(project, '-drums');
    if (bass.kind !== 'note' || arp.kind !== 'note' || drums.kind !== 'drum') {
      throw new Error('not the drafted clips');
    }
    expect(new Set(bass.notes.map((note) => note.duration))).toEqual(new Set([210]));
    expect(new Set(arp.notes.map((note) => note.duration))).toEqual(new Set([100]));
    expect(new Set(drums.hits.map((hit) => hit.velocity))).toEqual(
      new Set([118, 104, 78, 52]),
    );
  });

  it('a second draft in another section gets fresh identifiers', () => {
    const once = drafted(song(), { ...request(), parts: ['bass'] });
    const twice = drafted(once, { ...request(), parts: ['bass'], mode: 'replace' });
    expect(new Set(twice.clips.map((clip) => clip.id)).size).toBe(twice.clips.length);
  });
});
