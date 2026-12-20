import { DRUM_SOUNDS } from '@kvadrat/domain/music';
import type { PresetSlotState } from '@kvadrat/domain/preset';
import {
  parseBarCount,
  parseDurationTicks,
  parseIdentifier,
  parsePan,
  parsePercent,
  parsePitch,
  parsePresetSlot,
  parseSwing,
  parseTempo,
  parseTick,
  parseVelocity,
} from '@kvadrat/domain/primitives';
import type { Project, ProjectData } from '@kvadrat/domain/project';
import { arrangementFromAbsolute, createEmptyProject, createProject, PRESET_SLOT_COUNT } from '@kvadrat/domain/project';
import { parseTrackIndex } from '@kvadrat/domain/track-index';
import * as O from 'fp-ts/lib/Option.js';

import { crc32 } from '../src/binary-bytes.ts';
import { rightOf } from './notation-fixtures.ts';

/**
 * Fixtures for the binary format tests: a rich project that states
 * everything the domain holds, and chunk surgery written from
 * `docs/binary-format.md` (a 20-byte header, then chunks of a 4-byte
 * type, a flags byte, three reserved bytes, a little-endian u32 payload
 * length, the payload, and a CRC), so a test can insert, remove,
 * duplicate, or rewrite a chunk the way a future writer or a hostile
 * file would. The CRC function itself is judged against published
 * check values in `binary-bytes.test.ts` before anything here uses it.
 */

/** An identifier fixture, parsed like real input. */
export const idOf = (value: string) => rightOf(parseIdentifier(value));

/** A tick fixture. */
export const tickOf = (value: number) => rightOf(parseTick(value));

/** A duration in ticks fixture. */
export const durationOf = (value: number) => rightOf(parseDurationTicks(value));

/** A bar count fixture. */
export const barsCountOf = (value: number) => rightOf(parseBarCount(value));

/** A track index fixture. */
export const trackOf = (value: number) => rightOf(parseTrackIndex(value));

/** A percent fixture. */
export const percentOf = (value: number) => rightOf(parsePercent(value));

/** The data of a fresh project, for a test to state only what it exercises. */
export const emptyData = (): ProjectData => rightOf(createEmptyProject('Test Song'));

/** A validated project from fixture data, failing loudly when invalid. */
export const projectOf = (data: ProjectData): Project => rightOf(createProject(data));

/**
 * A project stating everything version 1 holds, in 7/8 (one bar is
 * 1680 ticks): metadata, a key, swing, the electronic kit, named
 * tracks in an order that is not index order, every mixer state, note
 * and drum clips with any-tick events and all twelve drum sounds,
 * trimmed placements that touch and cross a section boundary, chord
 * bars of one slot and of one slot per beat with a slash bass, a
 * continuation, and no chord, an unstated section, scenes, effects,
 * and pulse, triangle, and noise presets at the first and last slots,
 * one of them with every envelope, an arpeggio, and a vibrato rate no
 * integer or short decimal states exactly.
 */
export const richProject = (): Project => {
  const base = emptyData();
  const tracks = base.tracks.map((track) =>
    track.kind === 'drums'
      ? {
          ...track,
          name: O.some('Kit'),
          mixer: {
            volume: percentOf(92),
            pan: rightOf(parsePan(-12)),
            state: 'on' as const,
            delaySend: percentOf(5),
            reverbSend: percentOf(18),
          },
        }
      : track.index === 0
        ? {
            ...track,
            name: O.some('Lead line'),
            preset: rightOf(parsePresetSlot(255)),
            mixer: {
              volume: percentOf(100),
              pan: rightOf(parsePan(100)),
              state: 'solo' as const,
              delaySend: percentOf(40),
              reverbSend: percentOf(25),
            },
          }
        : track.index === 1
          ? {
              ...track,
              preset: rightOf(parsePresetSlot(1)),
              mixer: { ...track.mixer, state: 'muted' as const, pan: rightOf(parsePan(-100)) },
            }
          : track,
  );
  const presets: readonly PresetSlotState[] = Array.from(
    { length: PRESET_SLOT_COUNT },
    (_unused, slot): PresetSlotState =>
      slot === 0
        ? {
            kind: 'occupied',
            preset: {
              name: idOf('triangle-bass'),
              voice: { kind: 'triangle' },
              volumeEnvelope: O.some({ values: [15, 12, 9], loopStart: O.none }),
              pitchEnvelope: O.none,
              arpeggio: O.none,
              vibrato: O.none,
            },
          }
        : slot === 1
          ? {
              kind: 'occupied',
              preset: {
                name: idOf('noise-hat'),
                voice: { kind: 'noise' },
                volumeEnvelope: O.none,
                pitchEnvelope: O.some({ values: [-2400, 0, 2400], loopStart: O.some(1) }),
                arpeggio: O.none,
                vibrato: O.none,
              },
            }
          : slot === 255
            ? {
                kind: 'occupied',
                preset: {
                  name: idOf('square-lead'),
                  voice: {
                    kind: 'pulse',
                    duty: 12.5,
                    dutyEnvelope: O.some({
                      values: [12.5, 25, 50, 75],
                      loopStart: O.some(2),
                    }),
                  },
                  volumeEnvelope: O.some({
                    values: Array.from({ length: 128 }, (_v, index) => index % 16),
                    loopStart: O.some(127),
                  }),
                  pitchEnvelope: O.some({ values: [0, -35, 1200], loopStart: O.none }),
                  arpeggio: O.some({ semitones: [0, 3, 7, 12, -24, 24], framesPerStep: 30 }),
                  vibrato: O.some({ delayFrames: 240, rateHz: 5.371, depthCents: 200 }),
                },
              }
            : { kind: 'empty' },
  );
  return projectOf({
    ...base,
    title: 'Neon Commute',
    author: O.some('R.'),
    comment: O.some('A comment\nwith a line break and \u00e9lan.'),
    tempo: rightOf(parseTempo(132)),
    timeSignature: { numerator: 7, denominator: 8 },
    key: O.some({ root: 9, mode: 'minor' }),
    swing: rightOf(parseSwing(37)),
    drumKit: 'electronic',
    // Index order is not array order, and the file must keep both.
    tracks: [...tracks.slice(3), ...tracks.slice(0, 3)],
    clips: [
      {
        kind: 'note',
        id: idOf('lead-a'),
        bars: barsCountOf(2),
        notes: [
          {
            pitch: rightOf(parsePitch(12)),
            start: tickOf(1),
            duration: durationOf(239),
            velocity: rightOf(parseVelocity(1)),
          },
          {
            pitch: rightOf(parsePitch(119)),
            start: tickOf(1679),
            duration: durationOf(1681),
            velocity: rightOf(parseVelocity(127)),
          },
          {
            pitch: rightOf(parsePitch(69)),
            start: tickOf(480),
            duration: durationOf(1),
            velocity: rightOf(parseVelocity(100)),
          },
        ],
      },
      { kind: 'note', id: idOf('pad-empty'), bars: barsCountOf(32), notes: [] },
      {
        kind: 'drum',
        id: idOf('drums-a'),
        bars: barsCountOf(1),
        hits: DRUM_SOUNDS.map((sound, index) => ({
          sound,
          start: tickOf(index * 137),
          velocity: rightOf(parseVelocity(60 + index)),
        })),
      },
    ],
    ...arrangementFromAbsolute({ numerator: 7, denominator: 8 }, [
      {
        name: 'Intro',
        bars: barsCountOf(2),
        chords: O.some([
          [
            { kind: 'chord', chord: { root: 9, quality: 'm7', bass: O.some(4) } },
            { kind: 'continuation' },
            { kind: 'continuation' },
            { kind: 'chord', chord: { root: 5, quality: 'maj9', bass: O.none } },
            { kind: 'continuation' },
            { kind: 'no-chord' },
            { kind: 'continuation' },
          ],
          [{ kind: 'continuation' }],
        ]),
      },
      {
        name: 'Verse',
        bars: barsCountOf(4),
        chords: O.some([
          [{ kind: 'chord', chord: { root: 0, quality: 'mMaj7', bass: O.none } }],
          [{ kind: 'continuation' }],
          [{ kind: 'no-chord' }],
          [{ kind: 'chord', chord: { root: 11, quality: 'm7b5', bass: O.some(2) } }],
        ]),
      },
      { name: 'Outro', bars: barsCountOf(1), chords: O.none },
    ], [
      {
        id: idOf('p-lead-1'),
        track: trackOf(0),
        clip: idOf('lead-a'),
        start: tickOf(123),
        offset: tickOf(45),
        length: durationOf(2000),
      },
      {
        // Touching the placement before it, closed at the Intro end.
        id: idOf('p-lead-2'),
        track: trackOf(0),
        clip: idOf('lead-a'),
        start: tickOf(2123),
        offset: tickOf(0),
        length: durationOf(1237),
      },
      {
        id: idOf('p-drums-1'),
        track: trackOf(7),
        clip: idOf('drums-a'),
        start: tickOf(0),
        offset: tickOf(0),
        length: durationOf(1680),
      },
      {
        id: idOf('p-drums-2'),
        track: trackOf(7),
        clip: idOf('drums-a'),
        start: tickOf(10080),
        offset: tickOf(1679),
        length: durationOf(1),
      },
    ]),
    scenes: [
      {
        name: 'Drop',
        clips: [
          { track: trackOf(0), clip: idOf('lead-a') },
          { track: trackOf(7), clip: idOf('drums-a') },
        ],
      },
      { name: 'Empty scene', clips: [] },
    ],
    presets,
    effects: {
      delay: { division: '8t', feedback: percentOf(0), level: percentOf(100) },
      reverb: { size: percentOf(73), level: percentOf(9) },
    },
  });
};

/** One chunk of a file, located by the layout the specification states. */
export type LocatedChunk = {
  readonly type: string;
  readonly offset: number;
  readonly flags: number;
  readonly payload: Uint8Array;
  readonly end: number;
};

/** A little-endian u32 at an offset, read as the specification states it. */
export const u32At = (bytes: Uint8Array, offset: number): number =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(offset, true);

/** The chunks of a file, in order, scanned by length alone. */
export const chunksOf = (bytes: Uint8Array): readonly LocatedChunk[] => {
  /** Chunks from an offset, by length. */
  const scan = (offset: number, found: readonly LocatedChunk[]): readonly LocatedChunk[] => {
    if (offset >= bytes.length) {
      return found;
    }
    const length = u32At(bytes, offset + 8);
    const end = offset + 12 + length + 4;
    return scan(end, [
      ...found,
      {
        type: String.fromCharCode(...bytes.slice(offset, offset + 4)),
        offset,
        flags: bytes[offset + 4] ?? 0,
        payload: bytes.slice(offset + 12, offset + 12 + length),
        end,
      },
    ]);
  };
  return scan(20, []);
};

/** A chunk built from a type, flags, and payload, with a correct CRC. */
export const chunkBytes = (
  type: string,
  flags: number,
  payload: readonly number[],
): Uint8Array => {
  const length = payload.length;
  const body = Uint8Array.from([
    ...Array.from(type, (character) => character.charCodeAt(0)),
    flags,
    0,
    0,
    0,
    length & 0xff,
    (length >>> 8) & 0xff,
    (length >>> 16) & 0xff,
    (length >>> 24) & 0xff,
    ...payload,
  ]);
  const crc = crc32(body);
  return Uint8Array.from([
    ...body,
    crc & 0xff,
    (crc >>> 8) & 0xff,
    (crc >>> 16) & 0xff,
    (crc >>> 24) & 0xff,
  ]);
};

/** A file reassembled from a header and chunk byte strings. */
export const fileOf = (header: Uint8Array, chunks: readonly Uint8Array[]): Uint8Array =>
  Uint8Array.from([...header, ...chunks.flatMap((chunk) => Array.from(chunk))]);

/** The header of a file, with stated version fields and a correct CRC. */
export const headerWith = (
  bytes: Uint8Array,
  formatVersion: number,
  requiredVersion: number,
  flags = 0,
): Uint8Array => {
  const head = Uint8Array.from([
    ...bytes.slice(0, 8),
    formatVersion & 0xff,
    (formatVersion >>> 8) & 0xff,
    requiredVersion & 0xff,
    (requiredVersion >>> 8) & 0xff,
    flags & 0xff,
    (flags >>> 8) & 0xff,
    (flags >>> 16) & 0xff,
    (flags >>> 24) & 0xff,
  ]);
  const crc = crc32(head);
  return Uint8Array.from([
    ...head,
    crc & 0xff,
    (crc >>> 8) & 0xff,
    (crc >>> 16) & 0xff,
    (crc >>> 24) & 0xff,
  ]);
};

/**
 * A file with one chunk replaced by stated chunk bytes, or removed
 * when the replacement is empty, every other byte untouched.
 */
export const withChunkReplaced = (
  bytes: Uint8Array,
  type: string,
  replacement: Uint8Array,
): Uint8Array => {
  const chunk = chunksOf(bytes).find((candidate) => candidate.type === type);
  if (chunk === undefined) {
    throw new Error(`No ${type} chunk in the fixture file`);
  }
  return Uint8Array.from([
    ...bytes.slice(0, chunk.offset),
    ...replacement,
    ...bytes.slice(chunk.end),
  ]);
};

/** A file with stated chunk bytes inserted before the final chunk. */
export const withChunkInserted = (bytes: Uint8Array, inserted: Uint8Array): Uint8Array => {
  const chunks = chunksOf(bytes);
  const last = chunks[chunks.length - 1];
  if (last === undefined) {
    throw new Error('The fixture file has no chunks');
  }
  return Uint8Array.from([...bytes.slice(0, last.offset), ...inserted, ...bytes.slice(last.offset)]);
};

/** A payload with one byte replaced, for a chunk whose CRC is then rebuilt. */
export const payloadWith = (
  payload: Uint8Array,
  offset: number,
  value: number,
): readonly number[] =>
  Array.from(payload, (byte, index) => (index === offset ? value : byte));
