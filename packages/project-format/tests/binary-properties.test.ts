import type { ChordQuality, ChordSlot } from '@kvadrat/domain/music';
import { barTicks, DRUM_SOUNDS, parsePitchClass } from '@kvadrat/domain/music';
import type { PresetSlotState } from '@kvadrat/domain/preset';
import {
  parsePan,
  parsePitch,
  parsePresetSlot,
  parseSwing,
  parseTempo,
  parseVelocity,
} from '@kvadrat/domain/primitives';
import type { Clip, Placement, Project, Section, Track } from '@kvadrat/domain/project';
import { arrangementFromAbsolute, createProject, PRESET_SLOT_COUNT } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { decodeBinaryProject } from '../src/binary-decode.ts';
import { encodeBinaryProject } from '../src/binary-encode.ts';
import { renderBinaryError } from '../src/binary-errors.ts';
import { BINARY_MAGIC, MAX_BINARY_BYTES, MAX_NOTES_PER_CLIP } from '../src/binary-format.ts';
import {
  barsCountOf,
  chunkBytes,
  chunksOf,
  durationOf,
  emptyData,
  idOf,
  percentOf,
  projectOf,
  richProject,
  tickOf,
  trackOf,
  withChunkInserted,
  withChunkReplaced,
} from './binary-fixtures.ts';
import { rightOf } from './notation-fixtures.ts';

/**
 * Property verification of the binary format, `docs/verification.md`
 * propositions B1 to B7: round-trip identity over generated projects,
 * determinism, exhaustive variant codes, and hostile bytes that never
 * throw, never load as a different song, and are caught at every
 * truncation and every single byte. Every property states a seed and
 * a bounded run count. A property searches for a counterexample; it is
 * evidence over its generator, never a proof, and the generator below
 * says what it can and cannot produce and is judged in its own test.
 */

const SEED = 20261220;

/** A generated integer in a range. */
const int = (min: number, max: number) => fc.integer({ min, max });

/** A permille of a bound, so one specification fits any meter. */
const within = (value: number, bound: number): number =>
  bound <= 0 ? 0 : Math.floor((value / 1000) * bound);

/** The chord qualities, stated here so the format's table is judged. */
const QUALITIES: readonly ChordQuality[] = [
  'major', 'm', 'maj7', 'm7', '7', 'm7b5', 'dim', 'dim7', 'aug', 'sus2',
  'sus4', '6', 'm6', '9', 'm9', 'maj9', 'add9', '5', 'mMaj7',
];

/** The chip roles, stated here for the same reason. */
const ROLES = ['lead', 'harmony', 'arp', 'bass', 'pad', 'noise', 'other'] as const;

/** One generated clip: its bars and its events as fractions of it. */
type ClipSpec = {
  readonly bars: number;
  readonly events: readonly {
    readonly start: number;
    readonly length: number;
    readonly pitch: number;
    readonly velocity: number;
  }[];
};

/** Clip specifications with events inside any meter by construction. */
const clipSpec: fc.Arbitrary<ClipSpec> = fc.record({
  bars: int(1, 4),
  events: fc.array(
    fc.record({ start: int(0, 1000), length: int(0, 1000), pitch: int(12, 119), velocity: int(1, 127) }),
    { maxLength: 7 },
  ),
});

/** One generated preset: a voice and the expression it may carry. */
const presetSpec = fc.record({
  voice: int(0, 2),
  duty: int(0, 3),
  frames: fc.array(int(0, 15), { minLength: 1, maxLength: 12 }),
  cents: fc.array(int(-2400, 2400), { minLength: 1, maxLength: 6 }),
  expression: int(0, 15),
  loop: int(0, 1000),
  rateHz: fc.double({ min: 0.5, max: 12, noNaN: true }),
  delayFrames: int(0, 240),
  depthCents: int(1, 200),
  semitones: fc.array(int(-24, 24), { minLength: 2, maxLength: 8 }),
  framesPerStep: int(1, 30),
});

/**
 * A whole generated project, as a specification a builder turns into a
 * valid project in any of the 96 meters. It can produce: any meter,
 * tempo, swing, kit, key or none, a drum track anywhere or none,
 * tracks rotated out of index order, note and drum clips with any-tick
 * events, sections with unstated, one-slot, and per-beat chord lanes,
 * trimmed placements at any tick that may cross section boundaries,
 * scenes, and occupied preset slots of every voice with envelopes,
 * arpeggios, and arbitrary vibrato rates. It cannot produce: maximum
 * counts, a clip past four bars, more than four occupied slots, or
 * text past the stated titles. Those are example tests, here and in
 * `binary-project.test.ts`, not a claim this generator makes.
 */
const projectSpec = fc.record({
  numerator: int(1, 32),
  denominator: fc.constantFrom(2, 4, 8),
  tempo: int(40, 240),
  swing: int(0, 100),
  kit: int(0, 1),
  key: fc.option(fc.record({ root: int(0, 11), mode: int(0, 1) }), { nil: undefined }),
  title: fc.constantFrom('Generated', 'A \u{1f600} song', 'e\u0301lan', 'Unpaired \ud800 title', 'x'),
  author: fc.option(fc.constantFrom('R.', 'An author'), { nil: undefined }),
  comment: fc.option(fc.constantFrom('', 'A comment.'), { nil: undefined }),
  drumTrack: int(0, 8),
  rotation: int(0, 7),
  tracks: fc.array(
    fc.record({
      role: int(0, 6),
      preset: int(0, 255),
      volume: int(0, 100),
      pan: int(-100, 100),
      state: int(0, 2),
      named: int(0, 1),
    }),
    { minLength: 8, maxLength: 8 },
  ),
  noteClips: fc.array(clipSpec, { minLength: 1, maxLength: 3 }),
  drumClips: fc.array(clipSpec, { minLength: 1, maxLength: 2 }),
  sections: fc.array(
    fc.record({
      bars: int(1, 4),
      chords: int(0, 2),
      slots: fc.array(int(0, 9999), { minLength: 32, maxLength: 32 }),
    }),
    { minLength: 1, maxLength: 4 },
  ),
  placements: fc.array(
    fc.array(
      fc.record({ gap: int(0, 900), offset: int(0, 1000), length: int(0, 1000), clip: int(0, 9) }),
      { maxLength: 3 },
    ),
    { minLength: 8, maxLength: 8 },
  ),
  scenes: fc.array(int(0, 255), { maxLength: 3 }),
  presets: fc.array(presetSpec, { maxLength: 4 }),
  division: int(0, 4),
  percents: fc.array(int(0, 100), { minLength: 4, maxLength: 4 }),
});

/** The specification type the builder consumes. */
type ProjectSpec = typeof projectSpec extends fc.Arbitrary<infer T> ? T : never;

/** An optional stated value as the domain's Option. */
const optionOf = <T>(value: T | undefined): Option<T> =>
  value === undefined ? O.none : O.some(value);

/** One chord slot from a generated number, a first slot never continuing. */
const slotOf = (value: number, first: boolean): ChordSlot => {
  const kind = first ? value % 2 : value % 3;
  if (kind === 1 && first) {
    return { kind: 'no-chord' };
  }
  if (kind === 1) {
    return { kind: 'continuation' };
  }
  if (kind === 2) {
    return { kind: 'no-chord' };
  }
  const root = value % 12;
  return {
    kind: 'chord',
    chord: {
      root: rightOf(parsePitchClass(root)),
      quality: QUALITIES[Math.floor(value / 12) % QUALITIES.length] ?? 'major',
      bass: value % 4 === 0 ? O.some(4) : O.none,
    },
  };
};

/** The sections of a specification, chord chains sound by construction. */
const sectionsOf = (spec: ProjectSpec): readonly Section[] =>
  spec.sections.map((section, index) => ({
    name: `Section ${String(index + 1)}`,
    bars: barsCountOf(section.bars),
    chords:
      section.chords === 0
        ? O.none
        : O.some(
            Array.from({ length: section.bars }, (_unused, bar) => {
              const slots = section.chords === 1 ? 1 : spec.numerator;
              return Array.from({ length: slots }, (_slot, slot) =>
                slotOf(section.slots[(bar * 7 + slot) % 32] ?? 0, bar === 0 && slot === 0),
              );
            }),
          ),
  }));

/** The clips of a specification, events inside them in this meter. */
const clipsOf = (spec: ProjectSpec, bar: number): readonly Clip[] => [
  ...spec.noteClips.map(
    (clip, index): Clip => ({
      kind: 'note',
      id: idOf(`notes-${String(index)}`),
      bars: barsCountOf(clip.bars),
      notes: clip.events.map((event) => {
        const start = within(event.start, clip.bars * bar - 1);
        return {
          pitch: rightOf(parsePitch(event.pitch)),
          start: tickOf(start),
          duration: durationOf(1 + within(event.length, clip.bars * bar - start - 1)),
          velocity: rightOf(parseVelocity(event.velocity)),
        };
      }),
    }),
  ),
  ...spec.drumClips.map(
    (clip, index): Clip => ({
      kind: 'drum',
      id: idOf(`drums-${String(index)}`),
      bars: barsCountOf(clip.bars),
      hits: clip.events.map((event, hit) => ({
        sound: DRUM_SOUNDS[(event.pitch + hit) % DRUM_SOUNDS.length] ?? 'kick',
        start: tickOf(within(event.start, clip.bars * bar - 1)),
        velocity: rightOf(parseVelocity(event.velocity)),
      })),
    }),
  ),
];

/** The tracks of a specification, rotated out of index order. */
const tracksOf = (spec: ProjectSpec): readonly Track[] => {
  const states = ['on', 'muted', 'solo'] as const;
  const tracks = spec.tracks.map((track, index): Track => {
    const mixer = {
      volume: percentOf(track.volume),
      pan: rightOf(parsePan(track.pan)),
      state: states[track.state] ?? 'on',
      delaySend: percentOf(track.volume % 101),
      reverbSend: percentOf((track.volume * 7) % 101),
    };
    const head = {
      index: trackOf(index),
      id: idOf(`track-${String(index)}`),
      name: track.named === 1 ? O.some(`Track ${String(index)}`) : O.none,
      mixer,
    };
    return index === spec.drumTrack
      ? { kind: 'drums', ...head }
      : {
          kind: 'chip',
          ...head,
          role: ROLES[track.role] ?? 'other',
          preset: rightOf(parsePresetSlot(track.preset)),
        };
  });
  return [...tracks.slice(spec.rotation), ...tracks.slice(0, spec.rotation)];
};

/**
 * The placements of one track, laid end to end with generated gaps so
 * they cannot overlap, each trimmed inside its clip and the song.
 */
const placementsOf = (
  spec: ProjectSpec,
  clips: readonly Clip[],
  bar: number,
  songTicks: number,
  ends: readonly number[] = [songTicks],
): readonly Placement[] =>
  spec.placements.flatMap((stated, track) => {
    const usable = clips.filter((clip) =>
      track === spec.drumTrack ? clip.kind === 'drum' : clip.kind === 'note',
    );
    const laid = stated.reduce<{
      readonly cursor: number;
      readonly placed: readonly Placement[];
    }>(
      (state, placement, index) => {
        const clip = usable[placement.clip % usable.length];
        const start = state.cursor + placement.gap;
        if (clip === undefined || start >= songTicks) {
          return state;
        }
        const clipTicks = clip.bars * bar;
        const offset = within(placement.offset, clipTicks - 1);
        const length = Math.min(
          1 + within(placement.length, clipTicks - offset - 1),
          (ends.find((end) => end > start) ?? songTicks) - start,
        );
        return {
          cursor: start + length,
          placed: [
            ...state.placed,
            {
              id: idOf(`p-${String(track)}-${String(index)}`),
              track: trackOf(track),
              clip: clip.id,
              start: tickOf(start),
              offset: tickOf(offset),
              length: durationOf(length),
            },
          ],
        };
      },
      { cursor: 0, placed: [] },
    );
    return laid.placed;
  });

/** The preset slots of a specification, occupied slots spread out. */
const presetsOf = (spec: ProjectSpec): readonly PresetSlotState[] => {
  const duties = [12.5, 25, 50, 75] as const;
  const occupied = new Map(
    spec.presets.map((preset, index) => {
      /** An envelope of stated frames, looping where the spec says. */
      const envelope = <T>(values: readonly T[]) => ({
        values,
        loopStart: preset.expression % 2 === 0 ? O.some(within(preset.loop, values.length - 1)) : O.none,
      });
      const state: PresetSlotState = {
        kind: 'occupied',
        preset: {
          name: idOf(`preset-${String(index)}`),
          voice:
            preset.voice === 0
              ? {
                  kind: 'pulse',
                  duty: duties[preset.duty] ?? 50,
                  dutyEnvelope:
                    preset.expression % 4 >= 2
                      ? O.some(envelope(preset.frames.map((frame) => duties[frame % 4] ?? 50)))
                      : O.none,
                }
              : preset.voice === 1
                ? { kind: 'triangle' }
                : { kind: 'noise' },
          volumeEnvelope: preset.expression % 2 === 0 ? O.some(envelope(preset.frames)) : O.none,
          pitchEnvelope: preset.expression % 4 >= 2 ? O.some(envelope(preset.cents)) : O.none,
          arpeggio:
            preset.expression % 8 >= 4
              ? O.some({ semitones: preset.semitones, framesPerStep: preset.framesPerStep })
              : O.none,
          vibrato:
            preset.expression >= 8
              ? O.some({
                  delayFrames: preset.delayFrames,
                  rateHz: preset.rateHz,
                  depthCents: preset.depthCents,
                })
              : O.none,
        },
      };
      return [(index * 61) % PRESET_SLOT_COUNT, state] as const;
    }),
  );
  return Array.from(
    { length: PRESET_SLOT_COUNT },
    (_unused, slot): PresetSlotState => occupied.get(slot) ?? { kind: 'empty' },
  );
};

/** A valid project from a specification. */
const projectFrom = (spec: ProjectSpec): Project => {
  const timeSignature = { numerator: spec.numerator, denominator: spec.denominator };
  const bar = barTicks(timeSignature);
  const clips = clipsOf(spec, bar);
  const sections = sectionsOf(spec);
  const songTicks = sections.reduce((total, section) => total + section.bars * bar, 0);
  const divisions = ['4n', '8n', '8n.', '16n', '8t'] as const;
  return projectOf({
    title: spec.title,
    author: optionOf(spec.author),
    comment: optionOf(spec.comment),
    tempo: rightOf(parseTempo(spec.tempo)),
    timeSignature,
    key:
      spec.key === undefined
        ? O.none
        : O.some({
            root: rightOf(parsePitchClass(spec.key.root)),
            mode: spec.key.mode === 0 ? 'major' : 'minor',
          }),
    swing: rightOf(parseSwing(spec.swing)),
    drumKit: spec.kit === 0 ? 'acoustic' : 'electronic',
    tracks: tracksOf(spec),
    clips,
    ...arrangementFromAbsolute(
      timeSignature,
      sections,
      placementsOf(
        spec,
        clips,
        bar,
        songTicks,
        sections.map(
          (_, index) =>
            sections.slice(0, index + 1).reduce((total, section) => total + section.bars, 0) * bar,
        ),
      ),
    ),
    scenes: spec.scenes.map((bits, index) => ({
      name: `Scene ${String(index + 1)}`,
      clips: Array.from({ length: 8 }, (_unused, track) => track)
        .filter((track) => (bits & (1 << track)) !== 0)
        .flatMap((track) => {
          const clip = clips.find((candidate) =>
            track === spec.drumTrack ? candidate.kind === 'drum' : candidate.kind === 'note',
          );
          return clip === undefined ? [] : [{ track: trackOf(track), clip: clip.id }];
        }),
    })),
    presets: presetsOf(spec),
    effects: {
      delay: {
        division: divisions[spec.division] ?? '8n.',
        feedback: percentOf(spec.percents[0] ?? 0),
        level: percentOf(spec.percents[1] ?? 0),
      },
      reverb: { size: percentOf(spec.percents[2] ?? 0), level: percentOf(spec.percents[3] ?? 0) },
    },
  });
};

/** Generated projects. */
const projects: fc.Arbitrary<Project> = projectSpec.map(projectFrom);

/**
 * What anything a reader accepts must satisfy, checked independently
 * of the reader: the domain revalidates it, eight tracks and 256 slots
 * stand, and writing it and reading it back gives the same project.
 */
const judged = (bytes: Uint8Array): void => {
  const decoded = decodeBinaryProject(bytes);
  if (E.isLeft(decoded)) {
    expect(renderBinaryError(decoded.left).length).toBeGreaterThan(0);
    return;
  }
  expect(E.isRight(createProject(decoded.right))).toBe(true);
  expect(decoded.right.tracks).toHaveLength(8);
  expect(decoded.right.presets).toHaveLength(256);
  const written = encodeBinaryProject(decoded.right);
  expect(E.isRight(written)).toBe(true);
  if (E.isRight(written)) {
    expect(decodeBinaryProject(written.right)).toEqual(E.right(decoded.right));
  }
};

describe('round-trip identity', () => {
  it('B1: a generated project to bytes to a project is the same project', async () => {
    await fc.assert(
      fc.property(projects, (project) => {
        const bytes = rightOf(encodeBinaryProject(project));
        expect(decodeBinaryProject(bytes)).toEqual(E.right(project));
      }),
      { seed: SEED, numRuns: 150 },
    );
  }, 30_000);

  it('B2: the same project always serializes to the same bytes', async () => {
    await fc.assert(
      fc.property(projects, (project) => {
        expect(encodeBinaryProject(project)).toEqual(encodeBinaryProject(project));
        const bytes = rightOf(encodeBinaryProject(project));
        // Reading and writing again is also the same bytes: one
        // project has one file, not one per save.
        expect(encodeBinaryProject(rightOf(decodeBinaryProject(bytes)))).toEqual(E.right(bytes));
      }),
      { seed: SEED, numRuns: 60 },
    );
  }, 30_000);

  it('judges its own generator, so the properties above are about something', async () => {
    const sampled = await fc.sample(projects, { seed: SEED, numRuns: 60 });
    expect(new Set(sampled.map((p) => `${String(p.timeSignature.numerator)}/${String(p.timeSignature.denominator)}`)).size).toBeGreaterThan(15);
    expect(sampled.some((p) => p.tracks.every((t) => t.kind === 'chip'))).toBe(true);
    expect(sampled.some((p) => p.presets.some((s) => s.kind === 'occupied'))).toBe(true);
    expect(sampled.some((p) => p.sections.some((s) => O.isSome(s.chords)))).toBe(true);
    expect(sampled.some((p) => p.scenes.length > 0)).toBe(true);
    expect(
      sampled.some((p) => p.placements.some((x) => x.start % barTicks(p.timeSignature) !== 0)),
    ).toBe(true);
    expect(sampled.some((p) => p.placements.some((x) => x.offset > 0))).toBe(true);
    expect(
      sampled.some((p) =>
        p.presets.some((s) => s.kind === 'occupied' && O.isSome(s.preset.vibrato)),
      ),
    ).toBe(true);
  }, 30_000);

  it('B3: every variant code round-trips, enumerated', () => {
    const base = emptyData();
    // All 19 chord qualities, on stated roots, with and without a bass.
    const chords = projectOf({
      ...base,
      ...arrangementFromAbsolute(base.timeSignature, QUALITIES.map((quality, index) => ({
        name: `S${String(index)}`,
        bars: barsCountOf(1),
        chords: O.some([
          [
            {
              kind: 'chord' as const,
              chord: {
                root: rightOf(parsePitchClass(index % 12)),
                quality,
                bass: index % 2 === 0 ? O.some(rightOf(parsePitchClass((index + 4) % 12))) : O.none,
              },
            },
          ],
        ]),
      })), []),
    });
    expect(decodeBinaryProject(rightOf(encodeBinaryProject(chords)))).toEqual(E.right(chords));
    // Every delay division, kit, key mode, and mixer state.
    const divisions = ['4n', '8n', '8n.', '16n', '8t'] as const;
    divisions.forEach((division, index) => {
      const project = projectOf({
        ...base,
        drumKit: index % 2 === 0 ? 'acoustic' : 'electronic',
        key: O.some({ root: rightOf(parsePitchClass(index)), mode: index % 2 === 0 ? 'major' : 'minor' }),
        effects: {
          delay: { division, feedback: percentOf(index), level: percentOf(50) },
          reverb: { size: percentOf(50), level: percentOf(50) },
        },
        tracks: base.tracks.map((track, at) => ({
          ...track,
          mixer: { ...track.mixer, state: (['on', 'muted', 'solo'] as const)[at % 3] ?? 'on' },
        })),
      });
      expect(decodeBinaryProject(rightOf(encodeBinaryProject(project)))).toEqual(E.right(project));
    });
    // Every chip role and duty cycle. The twelve drum sounds stand in
    // the rich fixture, in the golden file.
    const duties = [12.5, 25, 50, 75] as const;
    const roles = projectOf({
      ...base,
      tracks: base.tracks.map((track, index) =>
        track.kind === 'chip' ? { ...track, role: ROLES[index] ?? 'other' } : track,
      ),
      presets: Array.from({ length: PRESET_SLOT_COUNT }, (_unused, slot): PresetSlotState =>
        slot < duties.length
          ? {
              kind: 'occupied',
              preset: {
                name: idOf(`duty-${String(slot)}`),
                voice: { kind: 'pulse', duty: duties[slot] ?? 50, dutyEnvelope: O.none },
                volumeEnvelope: O.none,
                pitchEnvelope: O.none,
                arpeggio: O.none,
                vibrato: O.none,
              },
            }
          : { kind: 'empty' },
      ),
    });
    expect(decodeBinaryProject(rightOf(encodeBinaryProject(roles)))).toEqual(E.right(roles));
  });

  it('B4: maximum counts round-trip inside the file limit', () => {
    const base = emptyData();
    const clips: readonly Clip[] = [
      {
        kind: 'note',
        id: idOf('dense'),
        bars: barsCountOf(1),
        notes: Array.from({ length: MAX_NOTES_PER_CLIP }, (_unused, index) => ({
          pitch: rightOf(parsePitch(12 + (index % 108))),
          start: tickOf(index % 1920),
          duration: durationOf(1),
          velocity: rightOf(parseVelocity(100)),
        })),
      },
      {
        kind: 'drum',
        id: idOf('drums-max'),
        bars: barsCountOf(1),
        hits: Array.from({ length: MAX_NOTES_PER_CLIP }, (_unused, index) => ({
          sound: DRUM_SOUNDS[index % DRUM_SOUNDS.length] ?? 'kick',
          start: tickOf(index % 1920),
          velocity: rightOf(parseVelocity(100)),
        })),
      },
      ...Array.from({ length: 254 }, (_unused, index): Clip => ({
        kind: 'note',
        id: idOf(`clip-${String(index)}`),
        bars: barsCountOf(1),
        notes: [],
      })),
    ];
    const project = projectOf({
      ...base,
      clips,
      ...arrangementFromAbsolute(
        base.timeSignature,
        Array.from({ length: 64 }, (_unused, index) => ({
          name: `Section ${String(index)}`,
          bars: barsCountOf(8),
          chords: O.none,
        })),
        Array.from({ length: 4096 }, (_unused, index) => ({
        id: idOf(`p${String(index)}`),
        track: trackOf(Math.floor(index / 512)),
        clip: idOf(Math.floor(index / 512) === 7 ? 'drums-max' : 'clip-0'),
        start: tickOf((index % 512) * 1920),
        offset: tickOf(0),
        length: durationOf(1920),
        })),
      ),
      scenes: Array.from({ length: 32 }, (_unused, index) => ({
        name: `Scene ${String(index)}`,
        clips: Array.from({ length: 8 }, (_t, track) => ({
          track: trackOf(track),
          clip: idOf(track === 7 ? 'drums-max' : 'clip-0'),
        })),
      })),
      presets: Array.from({ length: PRESET_SLOT_COUNT }, (_unused, slot): PresetSlotState => ({
        kind: 'occupied',
        preset: {
          name: idOf(`preset-${String(slot)}`),
          voice: { kind: 'triangle' },
          volumeEnvelope: O.none,
          pitchEnvelope: O.none,
          arpeggio: O.none,
          vibrato: O.none,
        },
      })),
    });
    const bytes = rightOf(encodeBinaryProject(project));
    expect(bytes.length).toBeLessThan(MAX_BINARY_BYTES);
    expect(decodeBinaryProject(bytes)).toEqual(E.right(project));
  }, 30000);
});

describe('hostile bytes', () => {
  it('B5: arbitrary and magic-prefixed bytes never throw', async () => {
    await fc.assert(
      fc.property(fc.uint8Array({ maxLength: 512 }), (bytes) => {
        judged(bytes);
        judged(Uint8Array.from([...BINARY_MAGIC, ...bytes]));
      }),
      { seed: SEED, numRuns: 300 },
    );
  }, 30_000);

  it('B5: mutated payloads with rebuilt CRCs never throw, and acceptance is judged', async () => {
    // A flipped byte in a file dies at its CRC, so the field parsers
    // are fuzzed the way a hostile writer reaches them: payload bytes
    // changed, CRC rebuilt, structure intact.
    const base = rightOf(encodeBinaryProject(richProject()));
    const types = ['SONG', 'TRKS', 'CLPS', 'SECT', 'SEQU', 'SCEN', 'PRST'] as const;
    const accepted: number[] = [];
    await fc.assert(
      fc.property(
        fc.constantFrom(...types),
        fc.array(fc.record({ at: int(0, 1000), value: int(0, 255) }), {
          minLength: 1,
          maxLength: 5,
        }),
        (type, changes) => {
          const chunk = chunksOf(base).find((candidate) => candidate.type === type);
          const payload = Array.from(chunk?.payload ?? []);
          changes.forEach((change) => {
            payload[within(change.at, payload.length - 1)] = change.value;
          });
          const bytes = withChunkReplaced(base, type, chunkBytes(type, 1, payload));
          if (E.isRight(decodeBinaryProject(bytes))) {
            accepted.push(1);
          }
          judged(bytes);
        },
      ),
      { seed: SEED, numRuns: 300 },
    );
    // Some mutations are another valid song (a tempo, a title letter),
    // so the accepted checks above really ran.
    expect(accepted.length).toBeGreaterThan(0);
  }, 30_000);

  it('B5: an unknown optional chunk of any payload is skipped', async () => {
    const base = rightOf(encodeBinaryProject(richProject()));
    await fc.assert(
      fc.property(fc.uint8Array({ maxLength: 256 }), (payload) => {
        const bytes = withChunkInserted(base, chunkBytes('XTRA', 0, Array.from(payload)));
        expect(decodeBinaryProject(bytes)).toEqual(E.right(richProject()));
      }),
      { seed: SEED, numRuns: 50 },
    );
  }, 30_000);

  it('B6: truncation at every point of a valid file is a clean error', () => {
    const base = rightOf(encodeBinaryProject(richProject()));
    Array.from({ length: base.length }, (_unused, length) => length).forEach((length) => {
      expect(E.isLeft(decodeBinaryProject(base.slice(0, length)))).toBe(true);
    });
  });

  it('B7: single-byte corruption never loads, at every byte', () => {
    // Two corruptions a byte: every bit flipped, and one bit. The
    // magic, the header CRC, and a CRC over every chunk byte but the
    // CRC itself leave no byte a change can hide in; a changed length
    // moves the CRC to bytes that do not give it. This is enumerated
    // over this file, which is the claim, and no wider.
    const base = rightOf(encodeBinaryProject(richProject()));
    [0xff, 0x01].forEach((mask) => {
      Array.from(base).forEach((byte, index) => {
        const corrupt = Uint8Array.from(base);
        corrupt[index] = byte ^ mask;
        expect(E.isLeft(decodeBinaryProject(corrupt))).toBe(true);
      });
    });
  }, 30000);
});
