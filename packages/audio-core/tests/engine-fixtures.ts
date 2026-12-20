import { parsePan, parsePercent } from '@kvadrat/domain/primitives';
import type { ProjectData } from '@kvadrat/domain/project';

import type { DrumKitDefinition } from '../src/drums.ts';
import { drumKitFrom } from '../src/drums.ts';
import { fixtureDefaults, rateOf, songOf, squarePreset, unwrap } from './audio-fixtures.ts';

/** FNV-1a over the exact float bits. */
export const hashSamples = (samples: Float32Array): string => {
  const bits = new Uint32Array(samples.buffer, samples.byteOffset, samples.length);
  const hash = bits.reduce(
    (state, word) => Math.imul(state ^ word, 0x01000193) >>> 0,
    0x811c9dc5,
  );
  return hash.toString(16).padStart(8, '0');
};

/** Mixer and effects edit: sends on, hot levels, long delay. */
const wet = (data: ProjectData): ProjectData => ({
  ...data,
  effects: {
    delay: {
      division: '8n.',
      feedback: unwrap(parsePercent(80)),
      level: unwrap(parsePercent(70)),
    },
    reverb: { size: unwrap(parsePercent(65)), level: unwrap(parsePercent(60)) },
  },
  tracks: data.tracks.map((track, index) =>
    index === 0
      ? {
          ...track,
          mixer: {
            volume: unwrap(parsePercent(100)),
            pan: unwrap(parsePan(-30)),
            state: 'on' as const,
            delaySend: unwrap(parsePercent(40)),
            reverbSend: unwrap(parsePercent(35)),
          },
        }
      : index === 7
        ? {
            ...track,
            mixer: {
              ...track.mixer,
              volume: unwrap(parsePercent(100)),
              pan: unwrap(parsePan(20)),
              delaySend: unwrap(parsePercent(15)),
              reverbSend: unwrap(parsePercent(30)),
            },
          }
        : track,
  ),
});

/** The dense golden song. */
export const denseSong = () =>
  songOf({
    ...fixtureDefaults(),
    tempo: 137,
    swing: 70,
    bars: 2,
    edit: wet,
    notes: [
      { start: 0, duration: 1920, pitch: 45, velocity: 127 },
      { start: 0, duration: 960, pitch: 69, velocity: 120 },
      { start: 0, duration: 960, pitch: 76, velocity: 120 },
      { start: 120, duration: 600, pitch: 81, velocity: 127 },
      { start: 140, duration: 600, pitch: 84, velocity: 127 },
      { start: 360, duration: 240, pitch: 88, velocity: 110 },
      { start: 720, duration: 1200, pitch: 64, velocity: 100 },
      { start: 1080, duration: 480, pitch: 71, velocity: 127 },
      { start: 1920, duration: 1920, pitch: 41, velocity: 127 },
      { start: 2040, duration: 900, pitch: 77, velocity: 127 },
      { start: 2060, duration: 900, pitch: 72, velocity: 90 },
      { start: 3000, duration: 840, pitch: 93, velocity: 127 },
    ],
    hits: [
      ['kick', 0, 127],
      ['hat', 120, 90],
      ['snare', 480, 127],
      ['clap', 480, 100],
      ['open-hat', 960, 110],
      ['kick', 1080, 127],
      ['crash', 1920, 127],
      ['tom-low', 2400, 120],
      ['ride', 2880, 100],
      ['shaker', 3120, 80],
      ['snare', 3600, 127],
    ],
  });

/** A noise-preset song. */
export const noiseSong = () =>
  songOf({
    ...fixtureDefaults(),
    tempo: 151,
    swing: 40,
    edit: wet,
    preset: { ...squarePreset(), voice: { kind: 'noise' } },
    notes: [
      { start: 0, duration: 480, pitch: 50, velocity: 127 },
      { start: 120, duration: 720, pitch: 90, velocity: 100 },
      { start: 960, duration: 960, pitch: 70, velocity: 127 },
    ],
    hits: [['kick', 0, 127]],
  });

/** A synthetic stereo sampled kit at 44100 hertz. */
export const sampledKit = (): DrumKitDefinition =>
  drumKitFrom((sound) => ({
    kind: 'sample',
    sampleRate: rateOf(44100),
    channels: {
      kind: 'stereo',
      left: Float32Array.from({ length: 9000 }, (_, i) =>
        Math.sin(i / (9 + sound.length)) * Math.exp(-i / 2500),
      ),
      right: Float32Array.from({ length: 8700 }, (_, i) =>
        Math.cos(i / (7 + sound.length)) * Math.exp(-i / 2200),
      ),
    },
  }));


/** A song sounding the sampled kit, for the golden and block checks. */
export const sampledSong = () =>
  songOf({
    ...fixtureDefaults(),
    tempo: 137,
    swing: 70,
    kit: 'acoustic',
    edit: wet,
    notes: [{ start: 0, duration: 960, pitch: 69, velocity: 120 }],
    hits: [
      ['kick', 0, 127],
      ['snare', 480, 110],
      ['crash', 960, 127],
    ],
  });
