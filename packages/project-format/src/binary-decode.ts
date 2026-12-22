import type { DomainError } from '@kvadrat/domain/errors';
import type { ChordSlot, DrumKit, Key, TimeSignature } from '@kvadrat/domain/music';
import { parsePitchClass, parseTimeSignature } from '@kvadrat/domain/music';
import type { Effects, MixerSettings, PresetSlotState, PresetVoice } from '@kvadrat/domain/preset';
import {
  ENVELOPE_MAX_FRAMES,
  parseArpeggio,
  parseDutyEnvelope,
  parsePitchEnvelope,
  parseVibrato,
  parseVolumeEnvelope,
} from '@kvadrat/domain/preset';
import type { Swing, Tempo } from '@kvadrat/domain/primitives';
import {
  parseBarCount,
  parseBarNumber,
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
import type {
  Clip,
  Placement,
  Project,
  Scene,
  SectionDefinition,
  SectionInstance,
  Track,
} from '@kvadrat/domain/project';
import {
  createProject,
  MAX_CLIPS,
  MAX_PLACEMENTS,
  MAX_SCENES,
  MAX_SECTIONS,
  MAX_SEQUENCE,
  PRESET_SLOT_COUNT,
} from '@kvadrat/domain/project';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import { parseTrackIndex, TRACK_COUNT } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { Cursor, Read } from './binary-bytes.ts';
import {
  crc32,
  readCode,
  readCount,
  readF64,
  readI8,
  readI16,
  readMany,
  readOption,
  readString,
  readU8,
  readU16,
  readU32,
} from './binary-bytes.ts';
import type { BinaryError } from './binary-errors.ts';
import {
  BINARY_MAGIC,
  CHIP_ROLES_BY_CODE,
  CHORD_QUALITIES_BY_CODE,
  CHUNK_HEADER_BYTES,
  CHUNK_PAYLOAD_VERSION,
  CRC_BYTES,
  CRITICAL_FLAG,
  DELAY_DIVISIONS_BY_CODE,
  DRUM_KITS_BY_CODE,
  DRUM_SOUNDS_BY_CODE,
  DUTY_CYCLES_BY_CODE,
  HEADER_BYTES,
  HEADER_FLAG_SEMVER,
  isKnownChunk,
  KEY_MODES_BY_CODE,
  KNOWN_CHUNKS,
  MAX_BINARY_BYTES,
  MAX_CHUNKS,
  MAX_HITS_PER_CLIP,
  MAX_NOTES_PER_CLIP,
  MIXER_STATES_BY_CODE,
} from './binary-format.ts';
import {
  BINARY_FORMAT_VERSION,
  BINARY_FORMAT_VERSION_TEXT,
  formatVersionText,
  isFormatCompatible,
} from './format-version.ts';

/**
 * Reading a `.kvadrat` file, specified in `docs/binary-format.md`.
 * Bytes in, a project or one error as data out; no throw on any input,
 * no partial project, no repair.
 *
 * The order of judgment is the design. Size and magic first, then the
 * header CRC before the header is believed, then version: a file that
 * requires a newer reader is refused by name before its chunks are
 * scanned, and a newer format that requires only this reader is read,
 * its unknown optional chunks skipped by length. Chunk structure and
 * every CRC come next, whole file, before any payload is interpreted,
 * so corruption is reported as corruption and an unknown critical
 * chunk as music this build cannot read. Only then are fields parsed,
 * each through the domain parser that owns its bound, each count judged
 * against its limit and the bytes left in its chunk before anything is
 * built for it, and the project those fields state is judged whole by
 * `createProject`. A correct CRC proves the bytes are the bytes that
 * were written; it proves nothing about the music, and this reader
 * never asks it to.
 */

/**
 * A little-endian u16 at an absolute offset the caller has bounded.
 */
const u16At = (bytes: Uint8Array, offset: number): number =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint16(offset, true);

/**
 * A little-endian u32 at an absolute offset the caller has bounded.
 */
const u32At = (bytes: Uint8Array, offset: number): number =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(offset, true);

/**
 * The header, judged: size, magic, CRC, versions, flags. The CRC comes
 * before the versions are believed, so a flipped version byte is
 * corruption, not a file from the future.
 */
const readHeader = (bytes: Uint8Array): Either<BinaryError, Uint8Array> => {
  if (bytes.length > MAX_BINARY_BYTES) {
    return E.left({ kind: 'file-too-large', bytes: bytes.length, maxBytes: MAX_BINARY_BYTES });
  }
  if (
    bytes.length >= BINARY_MAGIC.length &&
    BINARY_MAGIC.some((byte, index) => bytes[index] !== byte)
  ) {
    return E.left({ kind: 'bad-magic', found: Array.from(bytes.slice(0, BINARY_MAGIC.length)) });
  }
  if (bytes.length < HEADER_BYTES) {
    return E.left({
      kind: 'truncated',
      what: 'the file header',
      offset: 0,
      neededBytes: HEADER_BYTES,
      availableBytes: bytes.length,
    });
  }
  const stored = u32At(bytes, HEADER_BYTES - CRC_BYTES);
  const computed = crc32(bytes.slice(0, HEADER_BYTES - CRC_BYTES));
  if (stored !== computed) {
    return E.left({ kind: 'header-crc-mismatch', stored, computed });
  }
  const first = u16At(bytes, 8);
  const second = u16At(bytes, 10);
  const flags = u32At(bytes, 12);
  if ((flags & HEADER_FLAG_SEMVER) === 0) {
    // The pre-semver layout: two integer versions, format and
    // required reader, judged as that layout judged them, then
    // refused as legacy (ADR 0049): before 1.0 nothing is
    // guaranteed, and this build does not read integer versions.
    if (first < 1 || second < 1 || second > first) {
      return E.left({ kind: 'invalid-version', formatVersion: first, requiredVersion: second });
    }
    return E.left({ kind: 'version-legacy', found: first });
  }
  if (flags !== HEADER_FLAG_SEMVER) {
    return E.left({ kind: 'invalid-header-flags', flags });
  }
  const found = { major: first, minor: second };
  if (isFormatCompatible(BINARY_FORMAT_VERSION, found)) {
    return E.right(bytes);
  }
  return E.left(
    found.major === BINARY_FORMAT_VERSION.major
      ? {
          kind: 'version-not-guaranteed' as const,
          found: formatVersionText(found),
          supported: BINARY_FORMAT_VERSION_TEXT,
        }
      : {
          kind: 'version-incompatible' as const,
          found: formatVersionText(found),
          supported: BINARY_FORMAT_VERSION_TEXT,
        },
  );
};

/**
 * One known chunk, located and CRC-checked, its payload not yet read.
 */
type ScannedChunk = {
  readonly type: string;
  readonly offset: number;
  readonly payloadStart: number;
  readonly payloadEnd: number;
};

/**
 * The chunks of a file, scanned by length: every CRC checked, unknown
 * optional chunks skipped, an unknown critical chunk refused, known
 * chunks exactly once, TAIL last. Length is untrusted and is judged
 * against the file limit and the bytes that remain before it is used
 * for anything, including finding the CRC.
 */
const scanChunks = (
  bytes: Uint8Array,
  offset: number,
  count: number,
  found: readonly ScannedChunk[],
): Either<BinaryError, readonly ScannedChunk[]> => {
  if (offset >= bytes.length) {
    return E.left({ kind: 'missing-chunk', chunk: 'TAIL' });
  }
  if (count >= MAX_CHUNKS) {
    return E.left({ kind: 'too-many-chunks', maxChunks: MAX_CHUNKS });
  }
  if (bytes.length - offset < CHUNK_HEADER_BYTES) {
    return E.left({
      kind: 'truncated',
      what: 'a chunk header',
      offset,
      neededBytes: CHUNK_HEADER_BYTES,
      availableBytes: bytes.length - offset,
    });
  }
  const typeBytes = Array.from(bytes.slice(offset, offset + 4));
  const type = String.fromCharCode(...typeBytes);
  const length = u32At(bytes, offset + 8);
  if (length > MAX_BINARY_BYTES) {
    return E.left({
      kind: 'limit-exceeded',
      chunk: type,
      field: 'chunk payload bytes',
      value: length,
      max: MAX_BINARY_BYTES,
      offset,
    });
  }
  const payloadStart = offset + CHUNK_HEADER_BYTES;
  const payloadEnd = payloadStart + length;
  const end = payloadEnd + CRC_BYTES;
  if (end > bytes.length) {
    return E.left({
      kind: 'truncated',
      what: `chunk ${type} and its CRC`,
      offset,
      neededBytes: end - offset,
      availableBytes: bytes.length - offset,
    });
  }
  const stored = u32At(bytes, payloadEnd);
  const computed = crc32(bytes.slice(offset, payloadEnd));
  if (stored !== computed) {
    return E.left({ kind: 'chunk-crc-mismatch', chunk: type, offset, stored, computed });
  }
  if (!/^[A-Z0-9]{4}$/.test(type)) {
    return E.left({ kind: 'invalid-chunk-type', offset, bytes: typeBytes });
  }
  const flags = bytes[offset + 4] ?? 0;
  const reserved = Array.from(bytes.slice(offset + 5, offset + 8));
  const known = isKnownChunk(type);
  if (
    (flags !== 0 && flags !== CRITICAL_FLAG) ||
    reserved.some((byte) => byte !== 0) ||
    (known && flags !== CRITICAL_FLAG)
  ) {
    return E.left({ kind: 'invalid-chunk-flags', chunk: type, offset, flags, reserved });
  }
  if (!known) {
    return flags === CRITICAL_FLAG
      ? E.left({ kind: 'unknown-critical-chunk', chunk: type, offset })
      : scanChunks(bytes, end, count + 1, found);
  }
  if (found.some((chunk) => chunk.type === type)) {
    return E.left({ kind: 'duplicate-chunk', chunk: type, offset });
  }
  const chunks = [...found, { type, offset, payloadStart, payloadEnd }];
  if (type !== 'TAIL') {
    return scanChunks(bytes, end, count + 1, chunks);
  }
  return end === bytes.length
    ? E.right(chunks)
    : E.left({ kind: 'trailing-bytes', offset: end, bytes: bytes.length - end });
};

/**
 * One field through the domain parser that owns its bound, the parser's
 * own error kept with where in the file the field stands.
 */
const readParsed = <Value, T>(
  cursor: Cursor,
  field: string,
  reader: (cursor: Cursor, field: string) => Read<Value>,
  parse: (value: Value) => Either<DomainError, T>,
): Read<T> => {
  const read = reader(cursor, field);
  if (E.isLeft(read)) {
    return read;
  }
  const parsed = parse(read.right.value);
  return E.isLeft(parsed)
    ? E.left({
        kind: 'invalid-field',
        chunk: cursor.chunk,
        field,
        offset: cursor.offset,
        error: parsed.left,
      })
    : E.right({ value: parsed.right, next: read.right.next });
};

/**
 * An identifier field: a string, then the domain's identifier rule.
 */
const readIdentifier = (cursor: Cursor, field: string) =>
  readParsed(cursor, field, readString, parseIdentifier);

/**
 * A percent field.
 */
const readPercent = (cursor: Cursor, field: string) =>
  readParsed(cursor, field, readU8, parsePercent);

/**
 * A track index field: a byte inside the eight tracks.
 */
const readTrackIndex = (cursor: Cursor, field: string): Read<TrackIndex> => {
  const read = readU8(cursor, field);
  if (E.isLeft(read)) {
    return read;
  }
  const parsed = parseTrackIndex(read.right.value);
  return E.isLeft(parsed)
    ? E.left({
        kind: 'invalid-code',
        chunk: cursor.chunk,
        field,
        offset: cursor.offset,
        code: read.right.value,
        expected: 'a track index from 0 to 7',
      })
    : E.right({ value: parsed.right, next: read.right.next });
};

/**
 * What SONG states: everything in a project that is not a list.
 */
type SongFields = {
  readonly title: string;
  readonly author: Option<string>;
  readonly comment: Option<string>;
  readonly tempo: Tempo;
  readonly timeSignature: TimeSignature;
  readonly key: Option<Key>;
  readonly swing: Swing;
  readonly drumKit: DrumKit;
  readonly effects: Effects;
};

/**
 * A stated key: root pitch class and mode.
 */
const readKey = (cursor: Cursor): Read<Key> => {
  const root = readParsed(cursor, 'key root', readU8, parsePitchClass);
  if (E.isLeft(root)) {
    return root;
  }
  const mode = readCode(root.right.next, 'key mode', KEY_MODES_BY_CODE, 'a key mode code from 0 to 1');
  return E.isLeft(mode)
    ? mode
    : E.right({ value: { root: root.right.value, mode: mode.right.value }, next: mode.right.next });
};

/**
 * The send effects, percents through the domain parser.
 */
const readEffects = (cursor: Cursor): Read<Effects> => {
  const division = readCode(
    cursor,
    'delay division',
    DELAY_DIVISIONS_BY_CODE,
    'a delay division code from 0 to 4',
  );
  if (E.isLeft(division)) {
    return division;
  }
  const feedback = readPercent(division.right.next, 'delay feedback');
  if (E.isLeft(feedback)) {
    return feedback;
  }
  const delayLevel = readPercent(feedback.right.next, 'delay level');
  if (E.isLeft(delayLevel)) {
    return delayLevel;
  }
  const size = readPercent(delayLevel.right.next, 'reverb size');
  if (E.isLeft(size)) {
    return size;
  }
  const reverbLevel = readPercent(size.right.next, 'reverb level');
  return E.isLeft(reverbLevel)
    ? reverbLevel
    : E.right({
        value: {
          delay: {
            division: division.right.value,
            feedback: feedback.right.value,
            level: delayLevel.right.value,
          },
          reverb: { size: size.right.value, level: reverbLevel.right.value },
        },
        next: reverbLevel.right.next,
      });
};

/**
 * The fields of SONG, in the order the specification states them.
 */
const readSong = (cursor: Cursor): Read<SongFields> => {
  const title = readString(cursor, 'title');
  if (E.isLeft(title)) {
    return title;
  }
  const author = readOption(title.right.next, 'author', (next) => readString(next, 'author'));
  if (E.isLeft(author)) {
    return author;
  }
  const comment = readOption(author.right.next, 'comment', (next) => readString(next, 'comment'));
  if (E.isLeft(comment)) {
    return comment;
  }
  const tempo = readParsed(comment.right.next, 'tempo', readU16, parseTempo);
  if (E.isLeft(tempo)) {
    return tempo;
  }
  const numerator = readU8(tempo.right.next, 'time signature numerator');
  if (E.isLeft(numerator)) {
    return numerator;
  }
  const denominator = readU8(numerator.right.next, 'time signature denominator');
  if (E.isLeft(denominator)) {
    return denominator;
  }
  const timeSignature = parseTimeSignature(numerator.right.value, denominator.right.value);
  if (E.isLeft(timeSignature)) {
    return E.left({
      kind: 'invalid-field',
      chunk: cursor.chunk,
      field: 'time signature',
      offset: tempo.right.next.offset,
      error: timeSignature.left,
    });
  }
  const key = readOption(denominator.right.next, 'key', readKey);
  if (E.isLeft(key)) {
    return key;
  }
  const swing = readParsed(key.right.next, 'swing', readU8, parseSwing);
  if (E.isLeft(swing)) {
    return swing;
  }
  const drumKit = readCode(
    swing.right.next,
    'drum kit',
    DRUM_KITS_BY_CODE,
    'a drum kit code from 0 to 1',
  );
  if (E.isLeft(drumKit)) {
    return drumKit;
  }
  const effects = readEffects(drumKit.right.next);
  return E.isLeft(effects)
    ? effects
    : E.right({
        value: {
          title: title.right.value,
          author: author.right.value,
          comment: comment.right.value,
          tempo: tempo.right.value,
          timeSignature: timeSignature.right,
          key: key.right.value,
          swing: swing.right.value,
          drumKit: drumKit.right.value,
          effects: effects.right.value,
        },
        next: effects.right.next,
      });
};

/**
 * One track in the mixer.
 */
const readMixer = (cursor: Cursor): Read<MixerSettings> => {
  const volume = readPercent(cursor, 'mixer volume');
  if (E.isLeft(volume)) {
    return volume;
  }
  const pan = readParsed(volume.right.next, 'mixer pan', readI16, parsePan);
  if (E.isLeft(pan)) {
    return pan;
  }
  const state = readCode(pan.right.next, 'mixer state', MIXER_STATES_BY_CODE, 'a mixer state code from 0 to 2');
  if (E.isLeft(state)) {
    return state;
  }
  const delaySend = readPercent(state.right.next, 'delay send');
  if (E.isLeft(delaySend)) {
    return delaySend;
  }
  const reverbSend = readPercent(delaySend.right.next, 'reverb send');
  return E.isLeft(reverbSend)
    ? reverbSend
    : E.right({
        value: {
          volume: volume.right.value,
          pan: pan.right.value,
          state: state.right.value,
          delaySend: delaySend.right.value,
          reverbSend: reverbSend.right.value,
        },
        next: reverbSend.right.next,
      });
};

/** Track kind codes: a chip track, or the drum track. */
const TRACK_KINDS: readonly ('chip' | 'drums')[] = ['chip', 'drums'];

/**
 * One track. The drum track states no role and no preset, so a file
 * cannot put one on it.
 */
const readTrack = (cursor: Cursor): Read<Track> => {
  const kind = readCode(cursor, 'track kind', TRACK_KINDS, '0 for a chip track or 1 for the drum track');
  if (E.isLeft(kind)) {
    return kind;
  }
  const index = readTrackIndex(kind.right.next, 'track index');
  if (E.isLeft(index)) {
    return index;
  }
  const id = readIdentifier(index.right.next, 'track id');
  if (E.isLeft(id)) {
    return id;
  }
  const name = readOption(id.right.next, 'track name', (next) => readString(next, 'track name'));
  if (E.isLeft(name)) {
    return name;
  }
  if (kind.right.value === 'drums') {
    const mixer = readMixer(name.right.next);
    return E.isLeft(mixer)
      ? mixer
      : E.right({
          value: {
            kind: 'drums',
            index: index.right.value,
            id: id.right.value,
            name: name.right.value,
            mixer: mixer.right.value,
          },
          next: mixer.right.next,
        });
  }
  const role = readCode(name.right.next, 'track role', CHIP_ROLES_BY_CODE, 'a chip role code from 0 to 6');
  if (E.isLeft(role)) {
    return role;
  }
  const preset = readParsed(role.right.next, 'preset slot', readU8, parsePresetSlot);
  if (E.isLeft(preset)) {
    return preset;
  }
  const mixer = readMixer(preset.right.next);
  return E.isLeft(mixer)
    ? mixer
    : E.right({
        value: {
          kind: 'chip',
          index: index.right.value,
          id: id.right.value,
          name: name.right.value,
          role: role.right.value,
          preset: preset.right.value,
          mixer: mixer.right.value,
        },
        next: mixer.right.next,
      });
};

/** Clip kind codes: notes, or drum hits. */
const CLIP_KINDS: readonly ('note' | 'drum')[] = ['note', 'drum'];

/**
 * One note at clip-relative ticks.
 */
const readNote = (cursor: Cursor) => {
  const start = readParsed(cursor, 'note start', readU32, parseTick);
  if (E.isLeft(start)) {
    return start;
  }
  const duration = readParsed(start.right.next, 'note duration', readU32, parseDurationTicks);
  if (E.isLeft(duration)) {
    return duration;
  }
  const pitch = readParsed(duration.right.next, 'note pitch', readU8, parsePitch);
  if (E.isLeft(pitch)) {
    return pitch;
  }
  const velocity = readParsed(pitch.right.next, 'note velocity', readU8, parseVelocity);
  return E.isLeft(velocity)
    ? velocity
    : E.right({
        value: {
          pitch: pitch.right.value,
          start: start.right.value,
          duration: duration.right.value,
          velocity: velocity.right.value,
        },
        next: velocity.right.next,
      });
};

/**
 * One drum hit at a clip-relative tick.
 */
const readHit = (cursor: Cursor) => {
  const start = readParsed(cursor, 'drum hit start', readU32, parseTick);
  if (E.isLeft(start)) {
    return start;
  }
  const sound = readCode(start.right.next, 'drum sound', DRUM_SOUNDS_BY_CODE, 'a drum sound code from 0 to 11');
  if (E.isLeft(sound)) {
    return sound;
  }
  const velocity = readParsed(sound.right.next, 'drum hit velocity', readU8, parseVelocity);
  return E.isLeft(velocity)
    ? velocity
    : E.right({
        value: { sound: sound.right.value, start: start.right.value, velocity: velocity.right.value },
        next: velocity.right.next,
      });
};

/**
 * One clip, its event count judged before its events are built.
 */
const readClip = (cursor: Cursor): Read<Clip> => {
  const kind = readCode(cursor, 'clip kind', CLIP_KINDS, '0 for a note clip or 1 for a drum clip');
  if (E.isLeft(kind)) {
    return kind;
  }
  const id = readIdentifier(kind.right.next, 'clip id');
  if (E.isLeft(id)) {
    return id;
  }
  const bars = readParsed(id.right.next, 'clip bars', readU8, parseBarCount);
  if (E.isLeft(bars)) {
    return bars;
  }
  if (kind.right.value === 'note') {
    const count = readCount(bars.right.next, 'notes', MAX_NOTES_PER_CLIP, 10);
    if (E.isLeft(count)) {
      return count;
    }
    const notes = readMany(count.right.next, count.right.value, readNote);
    return E.isLeft(notes)
      ? notes
      : E.right({
          value: { kind: 'note', id: id.right.value, bars: bars.right.value, notes: notes.right.value },
          next: notes.right.next,
        });
  }
  const count = readCount(bars.right.next, 'drum hits', MAX_HITS_PER_CLIP, 6);
  if (E.isLeft(count)) {
    return count;
  }
  const hits = readMany(count.right.next, count.right.value, readHit);
  return E.isLeft(hits)
    ? hits
    : E.right({
        value: { kind: 'drum', id: id.right.value, bars: bars.right.value, hits: hits.right.value },
        next: hits.right.next,
      });
};

/** Chord slot codes: a chord, a continuation, or no chord. */
const CHORD_SLOT_KINDS: readonly ('chord' | 'continuation' | 'no-chord')[] = [
  'chord',
  'continuation',
  'no-chord',
];

/**
 * One chord slot. Whether a continuation has anything to continue is
 * the project's rule, judged whole at the end.
 */
const readChordSlot = (cursor: Cursor): Read<ChordSlot> => {
  const kind = readCode(
    cursor,
    'chord slot',
    CHORD_SLOT_KINDS,
    '0 for a chord, 1 for a continuation, or 2 for no chord',
  );
  if (E.isLeft(kind)) {
    return kind;
  }
  if (kind.right.value !== 'chord') {
    return E.right({ value: { kind: kind.right.value }, next: kind.right.next });
  }
  const root = readParsed(kind.right.next, 'chord root', readU8, parsePitchClass);
  if (E.isLeft(root)) {
    return root;
  }
  const quality = readCode(
    root.right.next,
    'chord quality',
    CHORD_QUALITIES_BY_CODE,
    'a chord quality code from 0 to 18',
  );
  if (E.isLeft(quality)) {
    return quality;
  }
  const bass = readOption(quality.right.next, 'chord bass', (next) =>
    readParsed(next, 'chord bass', readU8, parsePitchClass),
  );
  return E.isLeft(bass)
    ? bass
    : E.right({
        value: {
          kind: 'chord',
          chord: { root: root.right.value, quality: quality.right.value, bass: bass.right.value },
        },
        next: bass.right.next,
      });
};

/**
 * One section marker and its chord lane, where one is stated. A bar
 * holds at most 32 slots in a file, the widest meter's beats; whether
 * the count is one or this song's numerator is the project's rule.
 */
const readSection = (cursor: Cursor): Read<SectionDefinition> => {
  const id = readIdentifier(cursor, 'section id');
  if (E.isLeft(id)) {
    return id;
  }
  const name = readString(id.right.next, 'section name');
  if (E.isLeft(name)) {
    return name;
  }
  const bars = readParsed(name.right.next, 'section bars', readU8, parseBarCount);
  if (E.isLeft(bars)) {
    return bars;
  }
  const chords = readOption(bars.right.next, 'section chords', (next) => {
    const count = readCount(next, 'chord bars', 64, 4);
    if (E.isLeft(count)) {
      return count;
    }
    return readMany(count.right.next, count.right.value, (bar) => {
      const slots = readCount(bar, 'chord slots', 32, 1);
      return E.isLeft(slots)
        ? slots
        : readMany(slots.right.next, slots.right.value, readChordSlot);
    });
  });
  if (E.isLeft(chords)) {
    return chords;
  }
  const count = readCount(chords.right.next, 'section placements', MAX_PLACEMENTS, 23);
  if (E.isLeft(count)) {
    return count;
  }
  const placements = readMany(count.right.next, count.right.value, readPlacement);
  return E.isLeft(placements)
    ? placements
    : E.right({
        value: {
          id: id.right.value,
          name: name.right.value,
          bars: bars.right.value,
          chords: chords.right.value,
          placements: placements.right.value,
        },
        next: placements.right.next,
      });
};

/**
 * One sequence instance: id, section, optional label, overrides (at most
 * one a track a bar in a file), and silenced tracks. References and fit
 * are the project's rules, judged whole.
 */
const readInstance = (cursor: Cursor): Read<SectionInstance> => {
  const id = readIdentifier(cursor, 'instance id');
  if (E.isLeft(id)) {
    return id;
  }
  const section = readIdentifier(id.right.next, 'instance section');
  if (E.isLeft(section)) {
    return section;
  }
  const name = readOption(section.right.next, 'instance name', (next) =>
    readString(next, 'instance name'),
  );
  if (E.isLeft(name)) {
    return name;
  }
  const count = readCount(name.right.next, 'instance overrides', 512, 3);
  if (E.isLeft(count)) {
    return count;
  }
  const overrides = readMany(count.right.next, count.right.value, (next) => {
    const track = readTrackIndex(next, 'override track');
    if (E.isLeft(track)) {
      return track;
    }
    const bar = readParsed(track.right.next, 'override bar', readU8, parseBarNumber);
    if (E.isLeft(bar)) {
      return bar;
    }
    const clip = readOption(bar.right.next, 'override clip', (inner) =>
      readIdentifier(inner, 'override clip'),
    );
    return E.isLeft(clip)
      ? clip
      : E.right({
          value: { track: track.right.value, bar: bar.right.value, clip: clip.right.value },
          next: clip.right.next,
        });
  });
  if (E.isLeft(overrides)) {
    return overrides;
  }
  const silencedCount = readCount(overrides.right.next, 'silenced tracks', TRACK_COUNT, 1);
  if (E.isLeft(silencedCount)) {
    return silencedCount;
  }
  const silenced = readMany(silencedCount.right.next, silencedCount.right.value, (next) =>
    readTrackIndex(next, 'silenced track'),
  );
  return E.isLeft(silenced)
    ? silenced
    : E.right({
        value: {
          id: id.right.value,
          section: section.right.value,
          name: name.right.value,
          overrides: overrides.right.value,
          silencedTracks: silenced.right.value,
        },
        next: silenced.right.next,
      });
};

/**
 * One placement at relative ticks. Its references, window, and overlap
 * are the project's rules, judged whole.
 */
const readPlacement = (cursor: Cursor): Read<Placement> => {
  const id = readIdentifier(cursor, 'placement id');
  if (E.isLeft(id)) {
    return id;
  }
  const track = readTrackIndex(id.right.next, 'placement track');
  if (E.isLeft(track)) {
    return track;
  }
  const clip = readIdentifier(track.right.next, 'placement clip');
  if (E.isLeft(clip)) {
    return clip;
  }
  const start = readParsed(clip.right.next, 'placement start', readU32, parseTick);
  if (E.isLeft(start)) {
    return start;
  }
  const offset = readParsed(start.right.next, 'placement offset', readU32, parseTick);
  if (E.isLeft(offset)) {
    return offset;
  }
  const length = readParsed(offset.right.next, 'placement length', readU32, parseDurationTicks);
  return E.isLeft(length)
    ? length
    : E.right({
        value: {
          id: id.right.value,
          track: track.right.value,
          clip: clip.right.value,
          start: start.right.value,
          offset: offset.right.value,
          length: length.right.value,
        },
        next: length.right.next,
      });
};

/**
 * One Loop mode scene.
 */
const readScene = (cursor: Cursor): Read<Scene> => {
  const name = readString(cursor, 'scene name');
  if (E.isLeft(name)) {
    return name;
  }
  const count = readCount(name.right.next, 'scene clips', TRACK_COUNT, 6);
  if (E.isLeft(count)) {
    return count;
  }
  const clips = readMany(count.right.next, count.right.value, (next) => {
    const track = readTrackIndex(next, 'scene track');
    if (E.isLeft(track)) {
      return track;
    }
    const clip = readIdentifier(track.right.next, 'scene clip');
    return E.isLeft(clip)
      ? clip
      : E.right({ value: { track: track.right.value, clip: clip.right.value }, next: clip.right.next });
  });
  return E.isLeft(clips)
    ? clips
    : E.right({
        value: { name: name.right.value, clips: clips.right.value },
        next: clips.right.next,
      });
};

/**
 * An envelope through the domain parser that owns its frames and loop.
 */
const readEnvelope = <Value, T>(
  cursor: Cursor,
  field: string,
  leastBytesEach: number,
  readValue: (cursor: Cursor) => Read<Value>,
  parse: (values: readonly Value[], loopStart: Option<number>) => Either<DomainError, T>,
): Read<T> => {
  const count = readCount(cursor, `${field} frames`, ENVELOPE_MAX_FRAMES, leastBytesEach);
  if (E.isLeft(count)) {
    return count;
  }
  const values = readMany(count.right.next, count.right.value, readValue);
  if (E.isLeft(values)) {
    return values;
  }
  const loop = readOption(values.right.next, `${field} loop start`, (next) =>
    readU32(next, `${field} loop start`),
  );
  if (E.isLeft(loop)) {
    return loop;
  }
  const parsed = parse(values.right.value, loop.right.value);
  return E.isLeft(parsed)
    ? E.left({
        kind: 'invalid-field',
        chunk: cursor.chunk,
        field,
        offset: cursor.offset,
        error: parsed.left,
      })
    : E.right({ value: parsed.right, next: loop.right.next });
};

/** Preset voice codes: pulse, triangle, or noise. */
const VOICE_KINDS: readonly ('pulse' | 'triangle' | 'noise')[] = ['pulse', 'triangle', 'noise'];

/**
 * A preset voice. Only a pulse states a duty or a duty envelope.
 */
const readVoice = (cursor: Cursor): Read<PresetVoice> => {
  const kind = readCode(cursor, 'preset voice', VOICE_KINDS, '0 for pulse, 1 for triangle, or 2 for noise');
  if (E.isLeft(kind)) {
    return kind;
  }
  if (kind.right.value !== 'pulse') {
    return E.right({ value: { kind: kind.right.value }, next: kind.right.next });
  }
  const duty = readCode(kind.right.next, 'duty cycle', DUTY_CYCLES_BY_CODE, 'a duty cycle code from 0 to 3');
  if (E.isLeft(duty)) {
    return duty;
  }
  const envelope = readOption(duty.right.next, 'duty envelope', (next) =>
    readEnvelope(
      next,
      'duty envelope',
      1,
      (frame) => readCode(frame, 'duty cycle', DUTY_CYCLES_BY_CODE, 'a duty cycle code from 0 to 3'),
      parseDutyEnvelope,
    ),
  );
  return E.isLeft(envelope)
    ? envelope
    : E.right({
        value: { kind: 'pulse', duty: duty.right.value, dutyEnvelope: envelope.right.value },
        next: envelope.right.next,
      });
};

/** Preset slot codes: empty, or occupied. */
const SLOT_KINDS: readonly ('empty' | 'occupied')[] = ['empty', 'occupied'];

/**
 * One preset slot, its envelopes, arpeggio, and vibrato each through
 * the domain parser that owns the bound.
 */
const readPresetSlot = (cursor: Cursor): Read<PresetSlotState> => {
  const kind = readCode(cursor, 'preset slot', SLOT_KINDS, '0 for an empty slot or 1 for an occupied one');
  if (E.isLeft(kind)) {
    return kind;
  }
  if (kind.right.value === 'empty') {
    return E.right({ value: { kind: 'empty' }, next: kind.right.next });
  }
  const name = readIdentifier(kind.right.next, 'preset name');
  if (E.isLeft(name)) {
    return name;
  }
  const voice = readVoice(name.right.next);
  if (E.isLeft(voice)) {
    return voice;
  }
  const volume = readOption(voice.right.next, 'volume envelope', (next) =>
    readEnvelope(next, 'volume envelope', 1, (frame) => readU8(frame, 'volume frame'), parseVolumeEnvelope),
  );
  if (E.isLeft(volume)) {
    return volume;
  }
  const pitch = readOption(volume.right.next, 'pitch envelope', (next) =>
    readEnvelope(next, 'pitch envelope', 2, (frame) => readI16(frame, 'pitch frame'), parsePitchEnvelope),
  );
  if (E.isLeft(pitch)) {
    return pitch;
  }
  const arpeggio = readOption(pitch.right.next, 'arpeggio', (next) => {
    const count = readCount(next, 'arpeggio semitones', 16, 1);
    if (E.isLeft(count)) {
      return count;
    }
    const semitones = readMany(count.right.next, count.right.value, (step) =>
      readI8(step, 'arpeggio semitone'),
    );
    if (E.isLeft(semitones)) {
      return semitones;
    }
    const frames = readU8(semitones.right.next, 'arpeggio frames per step');
    if (E.isLeft(frames)) {
      return frames;
    }
    const parsed = parseArpeggio(semitones.right.value, frames.right.value);
    return E.isLeft(parsed)
      ? E.left({
          kind: 'invalid-field' as const,
          chunk: next.chunk,
          field: 'arpeggio',
          offset: next.offset,
          error: parsed.left,
        })
      : E.right({ value: parsed.right, next: frames.right.next });
  });
  if (E.isLeft(arpeggio)) {
    return arpeggio;
  }
  const vibrato = readOption(arpeggio.right.next, 'vibrato', (next) => {
    const delay = readU16(next, 'vibrato delay');
    if (E.isLeft(delay)) {
      return delay;
    }
    const rate = readF64(delay.right.next, 'vibrato rate');
    if (E.isLeft(rate)) {
      return rate;
    }
    const depth = readU16(rate.right.next, 'vibrato depth');
    if (E.isLeft(depth)) {
      return depth;
    }
    const parsed = parseVibrato(delay.right.value, rate.right.value, depth.right.value);
    return E.isLeft(parsed)
      ? E.left({
          kind: 'invalid-field' as const,
          chunk: next.chunk,
          field: 'vibrato',
          offset: next.offset,
          error: parsed.left,
        })
      : E.right({ value: parsed.right, next: depth.right.next });
  });
  return E.isLeft(vibrato)
    ? vibrato
    : E.right({
        value: {
          kind: 'occupied',
          preset: {
            name: name.right.value,
            voice: voice.right.value,
            volumeEnvelope: volume.right.value,
            pitchEnvelope: pitch.right.value,
            arpeggio: arpeggio.right.value,
            vibrato: vibrato.right.value,
          },
        },
        next: vibrato.right.next,
      });
};

/**
 * A chunk stating a count and that many elements.
 */
const readList =
  <T>(field: string, max: number, leastBytesEach: number, readOne: (cursor: Cursor) => Read<T>) =>
  (cursor: Cursor): Read<readonly T[]> => {
    const count = readCount(cursor, field, max, leastBytesEach);
    return E.isLeft(count) ? count : readMany(count.right.next, count.right.value, readOne);
  };

/**
 * One known chunk's payload: its version, its fields, and nothing
 * past them. A payload version this build does not know is refused by
 * name, because a known chunk's fields are never guessed at.
 */
const readChunk = <T>(
  bytes: Uint8Array,
  chunks: readonly ScannedChunk[],
  type: string,
  read: (cursor: Cursor) => Read<T>,
): Either<BinaryError, T> => {
  const chunk = chunks.find((candidate) => candidate.type === type);
  if (chunk === undefined) {
    return E.left({ kind: 'missing-chunk', chunk: type });
  }
  const cursor: Cursor = { bytes, chunk: type, offset: chunk.payloadStart, end: chunk.payloadEnd };
  const version = readU8(cursor, 'payload version');
  if (E.isLeft(version)) {
    return version;
  }
  if (version.right.value !== CHUNK_PAYLOAD_VERSION) {
    return E.left({
      kind: 'unsupported-chunk-version',
      chunk: type,
      offset: chunk.offset,
      version: version.right.value,
      supported: CHUNK_PAYLOAD_VERSION,
    });
  }
  const fields = read(version.right.next);
  if (E.isLeft(fields)) {
    return fields;
  }
  return fields.right.next.offset === chunk.payloadEnd
    ? E.right(fields.right.value)
    : E.left({
        kind: 'chunk-trailing-bytes',
        chunk: type,
        offset: fields.right.next.offset,
        bytes: chunk.payloadEnd - fields.right.next.offset,
      });
};

/**
 * The structure a scan leaves to judge before any payload: every known
 * chunk present, and TAIL empty.
 */
const readStructure = (
  chunks: readonly ScannedChunk[],
): Either<BinaryError, readonly ScannedChunk[]> => {
  const missing = KNOWN_CHUNKS.find((type) => !chunks.some((chunk) => chunk.type === type));
  if (missing !== undefined) {
    return E.left({ kind: 'missing-chunk', chunk: missing });
  }
  const tail = chunks.find((chunk) => chunk.type === 'TAIL');
  return tail !== undefined && tail.payloadEnd > tail.payloadStart
    ? E.left({
        kind: 'chunk-trailing-bytes',
        chunk: 'TAIL',
        offset: tail.payloadStart,
        bytes: tail.payloadEnd - tail.payloadStart,
      })
    : E.right(chunks);
};

/**
 * The project a scanned file states, its chunks read in registry order
 * whatever order the file stated them in, then judged whole.
 */
const readProject = (
  bytes: Uint8Array,
  chunks: readonly ScannedChunk[],
): Either<BinaryError, Project> => {
  const song = readChunk(bytes, chunks, 'SONG', readSong);
  if (E.isLeft(song)) {
    return song;
  }
  const tracks = readChunk(bytes, chunks, 'TRKS', readList('tracks', TRACK_COUNT, 14, readTrack));
  if (E.isLeft(tracks)) {
    return tracks;
  }
  const clips = readChunk(bytes, chunks, 'CLPS', readList('clips', MAX_CLIPS, 11, readClip));
  if (E.isLeft(clips)) {
    return clips;
  }
  const sections = readChunk(
    bytes,
    chunks,
    'SECT',
    readList('sections', MAX_SECTIONS, 7, readSection),
  );
  if (E.isLeft(sections)) {
    return sections;
  }
  const sequence = readChunk(
    bytes,
    chunks,
    'SEQU',
    readList('sequence', MAX_SEQUENCE, 19, readInstance),
  );
  if (E.isLeft(sequence)) {
    return sequence;
  }
  const scenes = readChunk(bytes, chunks, 'SCEN', readList('scenes', MAX_SCENES, 9, readScene));
  if (E.isLeft(scenes)) {
    return scenes;
  }
  const presets = readChunk(
    bytes,
    chunks,
    'PRST',
    readList('preset slots', PRESET_SLOT_COUNT, 1, readPresetSlot),
  );
  if (E.isLeft(presets)) {
    return presets;
  }
  const project = createProject({
    ...song.right,
    tracks: tracks.right,
    clips: clips.right,
    sectionDefinitions: sections.right,
    sequence: sequence.right,
    scenes: scenes.right,
    presets: presets.right,
  });
  return E.isLeft(project)
    ? E.left({ kind: 'invalid-project', error: project.left })
    : project;
};

/**
 * A `.kvadrat` file as a project, or the one error that stops it.
 * Pure: bytes in, no file system. Anything accepted is a `Project`,
 * so its invariants hold by the same construction as every other
 * project in the program; anything else is data a shell renders with
 * `renderBinaryError`.
 */
export const decodeBinaryProject = (bytes: Uint8Array): Either<BinaryError, Project> => {
  const header = readHeader(bytes);
  if (E.isLeft(header)) {
    return header;
  }
  const scanned = scanChunks(bytes, HEADER_BYTES, 0, []);
  if (E.isLeft(scanned)) {
    return scanned;
  }
  const structure = readStructure(scanned.right);
  return E.isLeft(structure) ? structure : readProject(bytes, structure.right);
};
