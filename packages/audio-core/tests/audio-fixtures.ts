import type { DrumSound } from '@kvadrat/domain/music';
import type { Preset, PresetSlotState } from '@kvadrat/domain/preset';
import {
  parseBarCount,
  parseDurationTicks,
  parseIdentifier,
  parsePitch,
  parsePresetSlot,
  parseSwing,
  parseTempo,
  parseTick,
  parseVelocity,
} from '@kvadrat/domain/primitives';
import type { Project, ProjectData } from '@kvadrat/domain/project';
import { arrangementFromAbsolute, createEmptyProject, createProject } from '@kvadrat/domain/project';
import { parseTrackIndex } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';

import type { SampleRate } from '../src/dsp-options.ts';
import { parseSampleRate } from '../src/dsp-options.ts';

/** Unwraps a fixture value already established valid, failing loudly. */
export const unwrap = <T>(either: Either<unknown, T>): T => {
  if (E.isLeft(either)) {
    throw new Error(`Expected a valid value, got ${JSON.stringify(either.left)}`);
  }
  return either.right;
};

/** A sample rate fixture in hertz, parsed like real input. */
export const rateOf = (hertz: number): SampleRate => unwrap(parseSampleRate(hertz));

/** A plain square preset with no expression, spread over in tests. */
export const squarePreset = (): Preset => ({
  name: unwrap(parseIdentifier('test-square')),
  voice: { kind: 'pulse', duty: 50, dutyEnvelope: O.none },
  volumeEnvelope: O.none,
  pitchEnvelope: O.none,
  arpeggio: O.none,
  vibrato: O.none,
});

/** One note stated in ticks, pitch, and velocity for a fixture clip. */
export type FixtureNote = {
  readonly start: number;
  readonly duration: number;
  readonly pitch: number;
  readonly velocity: number;
};

/** What a fixture song states; everything else is the empty project. */
export type FixtureSong = {
  readonly preset: Preset;
  readonly notes: readonly FixtureNote[];
  readonly hits: readonly (readonly [DrumSound, number, number])[];
  readonly tempo: number;
  readonly swing: number;
  readonly bars: number;
  readonly kit: ProjectData['drumKit'];
  readonly edit: (data: ProjectData) => ProjectData;
};

/** The default fixture song: one bar, 120 BPM, electronic kit, silent. */
export const fixtureDefaults = (): FixtureSong => ({
  preset: squarePreset(),
  notes: [],
  hits: [],
  tempo: 120,
  swing: 0,
  bars: 1,
  kit: 'electronic',
  edit: (data) => data,
});

/**
 * A validated one-section project: notes on track 0 through preset
 * slot 0, hits on the drum track (index 7), each clip placed whole at
 * the song start. One bar of 4/4 is 1920 ticks.
 */
export const songOf = (song: FixtureSong): Project => {
  const empty: ProjectData = unwrap(createEmptyProject('Audio Test'));
  const slots: readonly PresetSlotState[] = empty.presets.map((slot, index) =>
    index === 0 ? { kind: 'occupied', preset: song.preset } : slot,
  );
  const ticks = song.bars * 1920;
  /** A whole-clip placement at the song start. */
  const placement = (name: string, track: number, clip: string) => ({
    id: unwrap(parseIdentifier(name)),
    track: unwrap(parseTrackIndex(track)),
    clip: unwrap(parseIdentifier(clip)),
    start: unwrap(parseTick(0)),
    offset: unwrap(parseTick(0)),
    length: unwrap(parseDurationTicks(ticks)),
  });
  return unwrap(
    createProject(
      song.edit({
        ...empty,
        tempo: unwrap(parseTempo(song.tempo)),
        swing: unwrap(parseSwing(song.swing)),
        drumKit: song.kit,

        presets: slots,
        tracks: empty.tracks.map((track) =>
          track.kind === 'chip' ? { ...track, preset: unwrap(parsePresetSlot(0)) } : track,
        ),
        clips: [
          {
            kind: 'note',
            id: unwrap(parseIdentifier('notes')),
            bars: unwrap(parseBarCount(song.bars)),
            notes: song.notes.map((note) => ({
              pitch: unwrap(parsePitch(note.pitch)),
              start: unwrap(parseTick(note.start)),
              duration: unwrap(parseDurationTicks(note.duration)),
              velocity: unwrap(parseVelocity(note.velocity)),
            })),
          },
          {
            kind: 'drum',
            id: unwrap(parseIdentifier('hits')),
            bars: unwrap(parseBarCount(song.bars)),
            hits: song.hits.map(([sound, start, velocity]) => ({
              sound,
              start: unwrap(parseTick(start)),
              velocity: unwrap(parseVelocity(velocity)),
            })),
          },
        ],
        ...arrangementFromAbsolute(
          empty.timeSignature,
          [{ name: 'Only', bars: unwrap(parseBarCount(song.bars)), chords: O.none }],
          [placement('p-notes', 0, 'notes'), placement('p-hits', 7, 'hits')],
        ),
      }),
    ),
  );
};

/** The largest absolute sample in a buffer, 0 when empty. */
export const peak = (samples: Float32Array): number =>
  samples.reduce((largest, sample) => Math.max(largest, Math.abs(sample)), 0);

/** Root-mean-square level of a buffer slice, in linear amplitude. */
export const rms = (samples: Float32Array, from = 0, to = samples.length): number => {
  const slice = samples.subarray(from, to);
  return slice.length === 0
    ? 0
    : Math.sqrt(slice.reduce((total, s) => total + s * s, 0) / slice.length);
};

/** The index of the first nonzero sample, or -1 for silence. */
export const firstNonzero = (samples: Float32Array): number =>
  samples.findIndex((sample) => sample !== 0);

/** Rising zero crossings in a buffer slice: one per period of a tone. */
export const risingCrossings = (
  samples: Float32Array,
  from = 0,
  to = samples.length,
): number =>
  Array.from({ length: Math.max(0, to - from - 1) }, (_, i) => from + i).filter(
    (i) => (samples[i] ?? 0) <= 0 && (samples[i + 1] ?? 0) > 0,
  ).length;
