import type { ChordSlot, Key } from '@kvadrat/domain/music';
import type {
  Effects,
  Envelope,
  MixerSettings,
  Preset,
  PresetSlotState,
  PresetVoice,
} from '@kvadrat/domain/preset';
import type {
  Clip,
  Placement,
  Project,
  Scene,
  SectionDefinition,
  SectionInstance,
  Track,
} from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';

import {
  crc32,
  f64Bytes,
  i8Bytes,
  i16Bytes,
  optionBytes,
  stringBytes,
  u8Bytes,
  u16Bytes,
  u32Bytes,
} from './binary-bytes.ts';
import type { BinaryEncodeError } from './binary-errors.ts';
import {
  BINARY_MAGIC,
  CHIP_ROLE_CODES,
  CHORD_QUALITY_CODES,
  CHUNK_PAYLOAD_VERSION,
  CRITICAL_FLAG,
  DELAY_DIVISION_CODES,
  DRUM_KIT_CODES,
  DRUM_SOUND_CODES,
  DUTY_CYCLE_CODES,
  HEADER_FLAG_SEMVER,
  KEY_MODE_CODES,
  MAX_HITS_PER_CLIP,
  MAX_NOTES_PER_CLIP,
  MIXER_STATE_CODES,
} from './binary-format.ts';
import { BINARY_FORMAT_VERSION } from './format-version.ts';

/**
 * Writing a project as a `.kvadrat` file, specified byte for byte in
 * `docs/binary-format.md`. The binary is canonical and exact: every
 * field the domain holds is stated, in the order the project holds it,
 * with part placements at relative ticks and no section base clips or
 * overrides anywhere, because those are JSON's authoring shorthand and
 * exist nowhere else (ADR 0028).
 *
 * Writing is deterministic by construction. There is no clock, no
 * random identifier, no map iteration, and no sorting: sorting would
 * be a change to the project, whose tracks, clips, notes, and
 * placements have an order the file keeps. The same project is the
 * same bytes, which is what makes a golden file and a diff of two
 * saves mean anything.
 *
 * The one refusal is a clip past the format's note or hit limit. Every
 * other count in a project is bounded by the domain inside the
 * format's limits, and a valid project's ticks are far inside a u32,
 * so nothing else about a `Project` can fail to be stated.
 */

/**
 * A chunk: its type, the critical flag, three reserved zero bytes, the
 * payload length, the payload, and a CRC over everything before the
 * CRC. Every chunk a version 1 writer states is critical.
 */
const chunkOf = (type: string, payload: readonly number[]): readonly number[] => {
  const body = [
    ...Array.from(type, (character) => character.charCodeAt(0)),
    CRITICAL_FLAG,
    0,
    0,
    0,
    ...u32Bytes(payload.length),
    ...payload,
  ];
  return [...body, ...u32Bytes(crc32(Uint8Array.from(body)))];
};

/**
 * A known chunk's payload: its payload version, then its fields. TAIL
 * alone states no version, because it states nothing at all.
 */
const payloadOf = (fields: readonly number[]): readonly number[] => [
  CHUNK_PAYLOAD_VERSION,
  ...fields,
];

/**
 * A stated key: root pitch class and mode code.
 */
const keyBytes = (key: Key): readonly number[] => [
  ...u8Bytes(key.root),
  ...u8Bytes(KEY_MODE_CODES[key.mode]),
];

/**
 * The send effects: delay division, feedback and level, reverb size
 * and level, percents as bytes. The master limiter is always on and
 * has no field.
 */
const effectsBytes = (effects: Effects): readonly number[] => [
  ...u8Bytes(DELAY_DIVISION_CODES[effects.delay.division]),
  ...u8Bytes(effects.delay.feedback),
  ...u8Bytes(effects.delay.level),
  ...u8Bytes(effects.reverb.size),
  ...u8Bytes(effects.reverb.level),
];

/**
 * SONG: metadata, tempo, meter, key, swing, drum kit, and effects.
 * Tempo is a u16 although 240 fits a byte, because a tempo bound is a
 * musical decision that may move; a preset slot is a byte because 256
 * slots are structure.
 */
const songChunk = (project: Project): readonly number[] =>
  chunkOf(
    'SONG',
    payloadOf([
      ...stringBytes(project.title),
      ...optionBytes(project.author, stringBytes),
      ...optionBytes(project.comment, stringBytes),
      ...u16Bytes(project.tempo),
      ...u8Bytes(project.timeSignature.numerator),
      ...u8Bytes(project.timeSignature.denominator),
      ...optionBytes(project.key, keyBytes),
      ...u8Bytes(project.swing),
      ...u8Bytes(DRUM_KIT_CODES[project.drumKit]),
      ...effectsBytes(project.effects),
    ]),
  );

/**
 * One track in the mixer: volume, pan, state, and the two sends.
 */
const mixerBytes = (mixer: MixerSettings): readonly number[] => [
  ...u8Bytes(mixer.volume),
  ...i16Bytes(mixer.pan),
  ...u8Bytes(MIXER_STATE_CODES[mixer.state]),
  ...u8Bytes(mixer.delaySend),
  ...u8Bytes(mixer.reverbSend),
];

/**
 * One track. A chip track states its role and preset slot; the drum
 * track has neither field to state, as in the domain.
 */
const trackBytes = (track: Track): readonly number[] => {
  const head = [
    ...u8Bytes(track.index),
    ...stringBytes(track.id),
    ...optionBytes(track.name, stringBytes),
  ];
  switch (track.kind) {
    case 'chip':
      return [
        0,
        ...head,
        ...u8Bytes(CHIP_ROLE_CODES[track.role]),
        ...u8Bytes(track.preset),
        ...mixerBytes(track.mixer),
      ];
    case 'drums':
      return [1, ...head, ...mixerBytes(track.mixer)];
  }
};

/**
 * One clip: its kind, id, bars, and its events at clip-relative ticks,
 * in the order the clip holds them. A note is ten bytes and a hit six,
 * which is most of a large file and the reason the format is binary.
 */
const clipBytes = (clip: Clip): readonly number[] => {
  const head = [...stringBytes(clip.id), ...u8Bytes(clip.bars)];
  switch (clip.kind) {
    case 'note':
      return [
        0,
        ...head,
        ...u32Bytes(clip.notes.length),
        ...clip.notes.flatMap((note) => [
          ...u32Bytes(note.start),
          ...u32Bytes(note.duration),
          ...u8Bytes(note.pitch),
          ...u8Bytes(note.velocity),
        ]),
      ];
    case 'drum':
      return [
        1,
        ...head,
        ...u32Bytes(clip.hits.length),
        ...clip.hits.flatMap((hit) => [
          ...u32Bytes(hit.start),
          ...u8Bytes(DRUM_SOUND_CODES[hit.sound]),
          ...u8Bytes(hit.velocity),
        ]),
      ];
  }
};

/**
 * One chord slot: a chord with its optional slash bass, a continuation,
 * or no chord.
 */
const chordSlotBytes = (slot: ChordSlot): readonly number[] => {
  switch (slot.kind) {
    case 'chord':
      return [
        0,
        ...u8Bytes(slot.chord.root),
        ...u8Bytes(CHORD_QUALITY_CODES[slot.chord.quality]),
        ...optionBytes(slot.chord.bass, u8Bytes),
      ];
    case 'continuation':
      return [1];
    case 'no-chord':
      return [2];
  }
};

/**
 * One section marker: name, bars, and its chord lane where one is
 * stated, one bar of slots per section bar.
 */
const sectionBytes = (section: SectionDefinition): readonly number[] => [
  ...stringBytes(section.id),
  ...stringBytes(section.name),
  ...u8Bytes(section.bars),
  ...optionBytes(section.chords, (bars) => [
    ...u32Bytes(bars.length),
    ...bars.flatMap((bar) => [...u32Bytes(bar.length), ...bar.flatMap(chordSlotBytes)]),
  ]),
  ...u32Bytes(section.placements.length),
  ...section.placements.flatMap(placementBytes),
];

/**
 * One sequence instance: id, section, optional label, overrides, and
 * silenced tracks.
 */
const instanceBytes = (instance: SectionInstance): readonly number[] => [
  ...stringBytes(instance.id),
  ...stringBytes(instance.section),
  ...optionBytes(instance.name, stringBytes),
  ...u32Bytes(instance.overrides.length),
  ...instance.overrides.flatMap((override) => [
    ...u8Bytes(override.track),
    ...u8Bytes(override.bar),
    ...optionBytes(override.clip, stringBytes),
  ]),
  ...u32Bytes(instance.silencedTracks.length),
  ...instance.silencedTracks.flatMap((track) => u8Bytes(track)),
];

/**
 * One placement, exactly as the domain holds it: id, track, clip,
 * relative tick start, offset into the clip, and played length.
 */
const placementBytes = (placement: Placement): readonly number[] => [
  ...stringBytes(placement.id),
  ...u8Bytes(placement.track),
  ...stringBytes(placement.clip),
  ...u32Bytes(placement.start),
  ...u32Bytes(placement.offset),
  ...u32Bytes(placement.length),
];

/**
 * One Loop mode scene: its name and a clip per stated track.
 */
const sceneBytes = (scene: Scene): readonly number[] => [
  ...stringBytes(scene.name),
  ...u32Bytes(scene.clips.length),
  ...scene.clips.flatMap((assignment) => [
    ...u8Bytes(assignment.track),
    ...stringBytes(assignment.clip),
  ]),
];

/**
 * An envelope: its frames, then its optional loop start index.
 */
const envelopeBytes = <T>(
  envelope: Envelope<T>,
  write: (value: T) => readonly number[],
): readonly number[] => [
  ...u32Bytes(envelope.values.length),
  ...envelope.values.flatMap(write),
  ...optionBytes(envelope.loopStart, u32Bytes),
];

/**
 * A preset voice. Duty and its envelope exist on the pulse variant
 * alone, so there is nowhere in the file to put one on triangle or
 * noise, as in the domain.
 */
const voiceBytes = (voice: PresetVoice): readonly number[] => {
  switch (voice.kind) {
    case 'pulse':
      return [
        0,
        ...u8Bytes(DUTY_CYCLE_CODES[voice.duty]),
        ...optionBytes(voice.dutyEnvelope, (envelope) =>
          envelopeBytes(envelope, (duty) => u8Bytes(DUTY_CYCLE_CODES[duty])),
        ),
      ];
    case 'triangle':
      return [1];
    case 'noise':
      return [2];
  }
};

/**
 * One preset: name, voice, and the expression a held note carries,
 * each absent or present. The vibrato rate is an f64, bit-exact.
 */
const presetBytes = (preset: Preset): readonly number[] => [
  ...stringBytes(preset.name),
  ...voiceBytes(preset.voice),
  ...optionBytes(preset.volumeEnvelope, (envelope) => envelopeBytes(envelope, u8Bytes)),
  ...optionBytes(preset.pitchEnvelope, (envelope) => envelopeBytes(envelope, i16Bytes)),
  ...optionBytes(preset.arpeggio, (arpeggio) => [
    ...u32Bytes(arpeggio.semitones.length),
    ...arpeggio.semitones.flatMap(i8Bytes),
    ...u8Bytes(arpeggio.framesPerStep),
  ]),
  ...optionBytes(preset.vibrato, (vibrato) => [
    ...u16Bytes(vibrato.delayFrames),
    ...f64Bytes(vibrato.rateHz),
    ...u16Bytes(vibrato.depthCents),
  ]),
];

/**
 * One preset slot: empty, or occupied and the preset.
 */
const presetSlotBytes = (slot: PresetSlotState): readonly number[] => {
  switch (slot.kind) {
    case 'empty':
      return [0];
    case 'occupied':
      return [1, ...presetBytes(slot.preset)];
  }
};

/**
 * A chunk stating a count and that many elements, in order.
 */
const listChunk = <T>(
  type: string,
  values: readonly T[],
  write: (value: T) => readonly number[],
): readonly number[] =>
  chunkOf(type, payloadOf([...u32Bytes(values.length), ...values.flatMap(write)]));

/**
 * The file header: the magic, the format version this build writes
 * as Semantic Versioning major and minor (ADR 0049), the semver
 * header flag, and a CRC over the sixteen bytes before it. There is
 * no separate required-reader field any more: the shared
 * compatibility rule is what a stated version is judged by.
 */
const headerBytes = (): readonly number[] => {
  const head = [
    ...BINARY_MAGIC,
    ...u16Bytes(BINARY_FORMAT_VERSION.major),
    ...u16Bytes(BINARY_FORMAT_VERSION.minor),
    ...u32Bytes(HEADER_FLAG_SEMVER),
  ];
  return [...head, ...u32Bytes(crc32(Uint8Array.from(head)))];
};

/**
 * The clip past the format's event limit, if the project holds one.
 */
const denseClip = (project: Project): Either<BinaryEncodeError, Project> => {
  const dense = project.clips.find(
    (clip) =>
      clip.kind === 'note'
        ? clip.notes.length > MAX_NOTES_PER_CLIP
        : clip.hits.length > MAX_HITS_PER_CLIP,
  );
  return dense === undefined
    ? E.right(project)
    : E.left({
        kind: 'too-many-events',
        clip: dense.id,
        events: dense.kind === 'note' ? dense.notes.length : dense.hits.length,
        max: dense.kind === 'note' ? MAX_NOTES_PER_CLIP : MAX_HITS_PER_CLIP,
      });
};

/**
 * A project as `.kvadrat` bytes: the header, SONG, TRKS, CLPS, SECT,
 * SEQU, SCEN, and PRST in registry order, and an empty TAIL. Pure:
 * bytes out, no file system, no clock. The shells own saving.
 *
 * Exact, with one stated normalization: integer fields are mathematical
 * integers, so a negative zero a caller managed to state in a pan or a
 * swing is written as zero. Everything else, including array order,
 * unpaired surrogates in text, and the vibrato rate's bits, reads back
 * as it was written.
 */
export const encodeBinaryProject = (
  project: Project,
): Either<BinaryEncodeError, Uint8Array> => {
  const checked = denseClip(project);
  if (E.isLeft(checked)) {
    return checked;
  }
  return E.right(
    Uint8Array.from([
      ...headerBytes(),
      ...songChunk(project),
      ...listChunk('TRKS', project.tracks, trackBytes),
      ...listChunk('CLPS', project.clips, clipBytes),
      ...listChunk('SECT', project.sectionDefinitions, sectionBytes),
      ...listChunk('SEQU', project.sequence, instanceBytes),
      ...listChunk('SCEN', project.scenes, sceneBytes),
      ...listChunk('PRST', project.presets, presetSlotBytes),
      ...chunkOf('TAIL', []),
    ]),
  );
};
