import { resolveChords, songBars } from '@kvadrat/domain/timeline';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import { parseJsonSongBytes } from '../src/json-song.ts';
import { rightOf } from './notation-fixtures.ts';
import { fixtureBytes, songErrorsOf, TEST_CATALOG } from './song-fixtures.ts';

/**
 * A shared fixture parsed through the bytes entry point, as a shell does.
 */
const parseFixture = (relative: string) =>
  parseJsonSongBytes(TEST_CATALOG, fixtureBytes(relative));

describe('valid fixtures', () => {
  it('minimal: defaults, eight tracks, and one placement per repetition', () => {
    const project = rightOf(parseFixture('valid/minimal.json'));
    expect(project.title).toBe('First Square');
    expect(project.tempo).toBe(120);
    expect(project.timeSignature).toEqual({ numerator: 4, denominator: 4 });
    expect(project.swing).toBe(0);
    expect(project.drumKit).toBe('acoustic');
    expect(O.isNone(project.key)).toBe(true);
    expect(project.effects).toEqual({
      delay: { division: '8n.', feedback: 35, level: 50 },
      reverb: { size: 50, level: 50 },
    });
    expect(project.presets).toHaveLength(256);
    expect(project.tracks).toHaveLength(8);
    expect(project.tracks[0]).toMatchObject({
      kind: 'chip',
      index: 0,
      id: 'lead',
      role: 'lead',
      preset: 0,
      mixer: { volume: 80, pan: 0, state: 'on', delaySend: 0, reverbSend: 0 },
    });
    // Unlisted positions are empty chip tracks, never a second drum track.
    expect(project.tracks.slice(1).map((track) => track.id)).toEqual([
      'track-2', 'track-3', 'track-4', 'track-5', 'track-6', 'track-7', 'track-8',
    ]);
    expect(project.tracks.every((track) => track.kind === 'chip')).toBe(true);
    const melody = project.clips[0];
    expect(melody?.kind).toBe('note');
    expect(melody?.kind === 'note' ? melody.notes.map((note) => note.pitch) : []).toEqual([
      72, 76, 79, 76,
    ]);
    expect(
      project.placements.map(({ id, track, clip, start, offset, length }) => ({
        id, track, clip, start, offset, length,
      })),
    ).toEqual(
      [0, 1920, 3840, 5760].map((start, index) => ({
        id: `x-${String(index + 1)}`,
        track: 0,
        clip: 'melody',
        start,
        offset: 0,
        length: 1920,
      })),
    );
  });

  it('neon-commute: sections, fills, gaps, chords, scenes, and mixer', () => {
    const project = rightOf(parseFixture('valid/neon-commute.json'));
    expect(songBars(project)).toBe(24);
    expect(project.sections.map((section) => [section.name, section.bars])).toEqual([
      ['intro', 4], ['verse', 8], ['chorus', 8], ['outro', 4],
    ]);
    expect(project.key).toEqual(O.some({ root: 9, mode: 'minor' }));
    expect(project.placements).toHaveLength(58);
    // Stated chords are stored one slot per beat: "Am" is a chord and
    // three continuations, and bar 2 changes halfway, F then G.
    const intro = project.sections[0];
    const chords = intro === undefined || O.isNone(intro.chords) ? [] : intro.chords.value;
    expect(chords.map((bar) => bar.length)).toEqual([4, 4, 4, 4]);
    expect(chords[0]?.map((slot) => slot.kind)).toEqual([
      'chord', 'continuation', 'continuation', 'continuation',
    ]);
    const resolved = resolveChords(project);
    expect(
      resolved.slice(4, 8).map((beat) => (beat.state.kind === 'chord' ? beat.state.chord.root : beat.state.kind)),
    ).toEqual([5, 5, 7, 7]);
    // The fill replaces verse bar 8 and chorus bars 4 and 8, in full.
    expect(
      project.placements
        .filter((placement) => placement.clip === 'drums-fill')
        .map((placement) => [placement.track, placement.start, placement.offset, placement.length]),
    ).toEqual([
      [4, 7 * 1920 + 4 * 1920, 0, 1920],
      [4, 15 * 1920, 0, 1920],
      [4, 19 * 1920, 0, 1920],
    ]);
    // A null override is a gap: no arp in chorus bar 8, no drums in the
    // last outro bar, and the bars before them still sound.
    expect(project.placements.some((p) => p.track === 1 && p.start === 19 * 1920)).toBe(false);
    expect(project.placements.some((p) => p.track === 1 && p.start === 18 * 1920)).toBe(true);
    expect(project.placements.some((p) => p.track === 4 && p.start === 23 * 1920)).toBe(false);
    expect(project.placements.some((p) => p.track === 4 && p.start === 22 * 1920)).toBe(true);
    // The two-bar chorus drum clip is trimmed around the bar 4 fill.
    expect(
      project.placements
        .filter((p) => p.clip === 'drums-b' && p.start >= 12 * 1920 && p.start < 16 * 1920)
        .map((p) => [p.start / 1920, p.offset, p.length]),
    ).toEqual([
      [12, 0, 3840],
      [14, 0, 1920],
    ]);
    const drumsA = project.clips.find((clip) => clip.id === 'drums-a');
    expect(drumsA?.kind === 'drum' ? drumsA.hits : []).toHaveLength(14);
    expect(
      drumsA?.kind === 'drum'
        ? drumsA.hits.filter((hit) => hit.velocity === 127).map((hit) => [hit.sound, hit.start])
        : [],
    ).toEqual([['hat', 15 * 120]]);
    expect(project.scenes.map((scene) => [scene.name, scene.clips.length])).toEqual([
      ['verse', 3], ['chorus', 4],
    ]);
    expect(project.tracks[0]?.mixer).toEqual({
      volume: 85, pan: 0, state: 'on', delaySend: 30, reverbSend: 20,
    });
    expect(project.effects.reverb).toEqual({ size: 55, level: 45 });
    expect(project.tracks[4]).toMatchObject({ kind: 'drums', id: 'drums' });
    expect(project.tracks).toHaveLength(8);
  });

  it('odd-meter: 7/8 by formula, seven slots and fourteen steps', () => {
    const project = rightOf(parseFixture('valid/odd-meter.json'));
    expect(project.timeSignature).toEqual({ numerator: 7, denominator: 8 });
    expect(project.placements.map((p) => [p.track, p.clip, p.start, p.length])).toEqual([
      [0, 'riff', 0, 1680],
      [0, 'riff', 1680, 1680],
      [1, 'drums-a', 0, 1680],
      [1, 'drums-a', 1680, 1680],
    ]);
    const drums = project.clips.find((clip) => clip.id === 'drums-a');
    expect(drums?.kind === 'drum' ? drums.hits : []).toHaveLength(12);
    // Bar 2 opens on a continuation: F carries over the bar line until E7.
    expect(
      resolveChords(project).map((beat) =>
        beat.state.kind === 'chord' ? beat.state.chord.root : beat.state.kind,
      ),
    ).toEqual([9, 9, 9, 9, 5, 5, 5, 5, 5, 5, 5, 4, 4, 4]);
  });
});

describe('invalid-schema fixtures, exact messages', () => {
  const cases: readonly (readonly [string, string])[] = [
    [
      'bad-note-name.json',
      'clips.melody [structural]: "H5" (token 1) is not valid note notation. Events are pitches like "F#4", chords like "C4+E4", "." for a rest, "-" for a tie, and "|" for a bar line, with an optional duration such as "8n".',
    ],
    [
      'bad-time-signature.json',
      'timeSignature [structural]: "4/16" is not a time signature. Write "<numerator>/<denominator>" with a numerator of 1 to 32 and a denominator of 2, 4, or 8, as in "7/8".',
    ],
    [
      'clip-both-kinds.json',
      'clips.melody [structural]: the clip has both "notes" and "steps"; a clip is a note clip or a drum clip, never both.',
    ],
    [
      'garbage-chord-slot.json',
      'sections[0] ("main").chords[0] [structural]: "H7" (slot 3) is not a chord slot. A slot is a chord symbol like "Am7", "." to continue the previous chord, or "N.C." for no chord.',
    ],
    [
      'preset-on-drum-track.json',
      'tracks[0] ("lead") [structural]: the drum track takes no "preset"; drums play through the song drum kit.',
    ],
    ['tempo-out-of-range.json', 'tempo [structural]: 500 is outside 40 to 240.'],
    [
      'unknown-chord-quality.json',
      'sections[0] ("main").chords[0] [structural]: "Cdim9" (slot 1) is not a chord slot. A slot is a chord symbol like "Am7", "." to continue the previous chord, or "N.C." for no chord.',
    ],
    [
      'unknown-field.json',
      'surprise [structural]: unknown field "surprise"; known fields are "$schema", "format", "version", "title", "author", "comment", "tempo", "timeSignature", "key", "swing", "drumKit", "tracks", "presets", "clips", "sections", "sequence", "scenes", "effects". Unknown fields are errors, never ignored.',
    ],
    [
      'unsupported-version.json',
      'version [semantic]: version 2 was made by a newer version of Kvadrat; this build reads version 1. Update Kvadrat to open it.',
    ],
  ];
  cases.forEach(([file, message]) => {
    it(file, () => {
      expect(songErrorsOf(parseFixture(`invalid-schema/${file}`))).toBe(message);
    });
  });
});

describe('invalid-semantic fixtures, exact messages', () => {
  const cases: readonly (readonly [string, string])[] = [
    [
      'bar-too-long.json',
      'clips.melody [semantic]: bar 1 is an eighth note too long: 1 bar in 4/4 is 1920 ticks, but the notation adds up to 2160 ticks. Remove an eighth note, or change "bars" if the clip should be longer.',
    ],
    [
      'chord-leading-continuation.json',
      'sections[0] ("main").chords[0] [semantic]: "." continues the previous chord, but this is the first chord of the song. State a chord, or "N.C." for no chord.',
    ],
    [
      'chord-slot-count.json',
      'sections[0] ("main").chords[0] [semantic]: "C . G" has 3 slots; a bar in 4/4 has 1 slot (whole bar) or 4 slots (one per beat). Use "." for beats where the chord continues.',
    ],
    [
      'chords-length-mismatch.json',
      'sections[0] ("main").chords [semantic]: 2 chord bars for a 4-bar section; "chords" has exactly one string per bar (4 bars).',
    ],
    [
      'note-clip-on-drum-track.json',
      'sections[0] ("main").clips.drums [semantic]: "melody" is a note clip; track "drums" is the drum track and takes drum clips (clips with "steps").',
    ],
    [
      'unknown-clip-reference.json',
      'sections[0] ("main").clips.lead [semantic]: unknown clip "missing-clip".',
    ],
    [
      'wrong-step-count.json',
      'clips.beat.steps.kick [semantic]: 7 steps, expected 16 (sixteenths) or 32 (thirty-seconds) in 4/4.',
    ],
  ];
  cases.forEach(([file, message]) => {
    it(file, () => {
      expect(songErrorsOf(parseFixture(`invalid-semantic/${file}`))).toBe(message);
    });
  });
});
