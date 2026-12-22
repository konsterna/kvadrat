import type {
  ChipRole,
  ChordQuality,
  DrumKit,
  DrumSound,
  KeyMode,
} from '@kvadrat/domain/music';
import type { DelayDivision, DutyCycle, MixerState } from '@kvadrat/domain/preset';

/**
 * The constants of the `.kvadrat` binary format, version 0.1 in the
 * format's own Semantic Versioning (ADR 0049; its version is
 * independent of the JSON format's), specified
 * in `docs/binary-format.md`: the magic, the chunk registry, the
 * limits a reader judges before allocating, and the numeric code of
 * every domain variant the file states as a byte.
 *
 * Codes are format, not domain. A code, once released, is never reused
 * or renumbered, and the tables here are stated in full rather than
 * derived from a domain list's order, so reordering a list in the
 * domain cannot silently rewrite every file. The encoding record for a
 * variant type is total, so adding a domain variant is a compile error
 * here until the format gives it a code or refuses it on purpose.
 */

/**
 * The eight bytes every project file starts with: 0x89, `KVD`, CR LF,
 * 0x1A, LF. The shape is PNG's, for PNG's reasons: the high bit catches
 * a channel that strips it, CR LF and LF catch text-mode newline
 * translation in both directions, and 0x1A stops a DOS-era text reader.
 */
export const BINARY_MAGIC: readonly number[] = [0x89, 0x4b, 0x56, 0x44, 0x0d, 0x0a, 0x1a, 0x0a];

/** The fixed file header: magic, the format version (major u16, minor u16), flags, and a CRC. */
export const HEADER_BYTES = 20;

/**
 * The header flag stating the version fields are Semantic
 * Versioning major and minor (ADR 0049). A pre-semver file — the
 * integer version 1 layout — leaves every flag unset, which is how
 * a reader tells the legacy shape apart from a semver file before
 * believing either version field. No other header flag is defined.
 */
export const HEADER_FLAG_SEMVER = 1;

/** A chunk header: type, flags, three reserved bytes, payload length. */
export const CHUNK_HEADER_BYTES = 12;

/** The CRC that ends the header and every chunk. */
export const CRC_BYTES = 4;

/** The only chunk flag: the project cannot be read correctly without it. */
export const CRITICAL_FLAG = 1;

/**
 * The payload version every known chunk but TAIL states. Payload
 * versioning is per chunk and integer, unchanged by the header's
 * move to Semantic Versioning.
 */
export const CHUNK_PAYLOAD_VERSION = 1;

/**
 * The chunks this version knows, in the order a writer states them. A
 * reader accepts them in any order before TAIL, exactly once each,
 * all critical, so that a future writer may interleave new chunks
 * without a version increase where the new data is safely ignorable.
 */
export const KNOWN_CHUNKS = ['SONG', 'TRKS', 'CLPS', 'SECT', 'SEQU', 'SCEN', 'PRST', 'TAIL'] as const;

/**
 * One of the chunks this version knows.
 */
export type KnownChunk = (typeof KNOWN_CHUNKS)[number];

/**
 * The most bytes a project file holds, 32 MiB, judged on the
 * file's length alone before anything is read. The bound is coherent
 * with the count limits rather than a round number near them: 256 clips
 * of 8192 notes at ten bytes a note is a little over 20 MiB, and every
 * other chunk at its limit together is well under another, so no
 * project inside the count limits encodes past the file limit. A
 * version that embeds user samples raises this limit with its version,
 * which is one reason a sample-carrying file states what reader it
 * requires.
 */
export const MAX_BINARY_BYTES = 32 * 1024 * 1024;

/**
 * The most chunks a file holds, known, unknown, and TAIL together. A
 * writer states eight; the room is for additive chunks, and the bound
 * is so a file of empty chunk headers ends in an error, not a long scan.
 */
export const MAX_CHUNKS = 1024;

/**
 * The most bytes one string holds. The longest text the domain allows
 * is a 2000-code-point comment, at most 8000 WTF-8 bytes, so this
 * refuses no valid project and bounds every string before it is decoded.
 */
export const MAX_STRING_BYTES = 8192;

/**
 * The most notes one clip holds in a file. The domain sets no note
 * count, so the format must: 8192 notes in a 32-bar clip is 256 notes a
 * bar, far past a chip track's polyphony in any meter, and encoding a
 * denser clip is an error as data rather than a file no reader accepts.
 */
export const MAX_NOTES_PER_CLIP = 8192;

/**
 * The most drum hits one clip holds in a file, for the same reason and
 * at the same bound as {@link MAX_NOTES_PER_CLIP}.
 */
export const MAX_HITS_PER_CLIP = 8192;

/**
 * Whether a chunk type is one this version knows.
 */
export const isKnownChunk = (type: string): type is KnownChunk =>
  KNOWN_CHUNKS.some((known) => known === type);

/** Chip role codes, in code order. */
export const CHIP_ROLES_BY_CODE: readonly ChipRole[] = [
  'lead',
  'harmony',
  'arp',
  'bass',
  'pad',
  'noise',
  'other',
];

/** The code of each chip role. */
export const CHIP_ROLE_CODES: Readonly<Record<ChipRole, number>> = {
  lead: 0,
  harmony: 1,
  arp: 2,
  bass: 3,
  pad: 4,
  noise: 5,
  other: 6,
};

/** Drum kit codes, in code order. */
export const DRUM_KITS_BY_CODE: readonly DrumKit[] = ['acoustic', 'electronic'];

/** The code of each drum kit. */
export const DRUM_KIT_CODES: Readonly<Record<DrumKit, number>> = { acoustic: 0, electronic: 1 };

/** Key mode codes, in code order. */
export const KEY_MODES_BY_CODE: readonly KeyMode[] = ['major', 'minor'];

/** The code of each key mode. */
export const KEY_MODE_CODES: Readonly<Record<KeyMode, number>> = { major: 0, minor: 1 };

/** Chord quality codes, in code order: the qualities of the first format, frozen. */
export const CHORD_QUALITIES_BY_CODE: readonly ChordQuality[] = [
  'major',
  'm',
  'maj7',
  'm7',
  '7',
  'm7b5',
  'dim',
  'dim7',
  'aug',
  'sus2',
  'sus4',
  '6',
  'm6',
  '9',
  'm9',
  'maj9',
  'add9',
  '5',
  'mMaj7',
];

/** The code of each chord quality. */
export const CHORD_QUALITY_CODES: Readonly<Record<ChordQuality, number>> = {
  major: 0,
  m: 1,
  maj7: 2,
  m7: 3,
  '7': 4,
  m7b5: 5,
  dim: 6,
  dim7: 7,
  aug: 8,
  sus2: 9,
  sus4: 10,
  '6': 11,
  m6: 12,
  '9': 13,
  m9: 14,
  maj9: 15,
  add9: 16,
  '5': 17,
  mMaj7: 18,
};

/**
 * Drum sound codes, in code order: the kit layout order, stated here in
 * full so the file does not depend on the domain list staying put.
 */
export const DRUM_SOUNDS_BY_CODE: readonly DrumSound[] = [
  'kick',
  'snare',
  'clap',
  'rim',
  'hat',
  'open-hat',
  'tom-high',
  'tom-mid',
  'tom-low',
  'crash',
  'ride',
  'shaker',
];

/** The code of each drum sound. */
export const DRUM_SOUND_CODES: Readonly<Record<DrumSound, number>> = {
  kick: 0,
  snare: 1,
  clap: 2,
  rim: 3,
  hat: 4,
  'open-hat': 5,
  'tom-high': 6,
  'tom-mid': 7,
  'tom-low': 8,
  crash: 9,
  ride: 10,
  shaker: 11,
};

/** Duty cycle codes, narrowest first. A duty is a code, never a percent. */
export const DUTY_CYCLES_BY_CODE: readonly DutyCycle[] = [12.5, 25, 50, 75];

/** The code of each duty cycle. */
export const DUTY_CYCLE_CODES: Readonly<Record<DutyCycle, number>> = {
  12.5: 0,
  25: 1,
  50: 2,
  75: 3,
};

/** Delay division codes, in code order. */
export const DELAY_DIVISIONS_BY_CODE: readonly DelayDivision[] = ['4n', '8n', '8n.', '16n', '8t'];

/** The code of each delay division. */
export const DELAY_DIVISION_CODES: Readonly<Record<DelayDivision, number>> = {
  '4n': 0,
  '8n': 1,
  '8n.': 2,
  '16n': 3,
  '8t': 4,
};

/** Mixer state codes, in code order. */
export const MIXER_STATES_BY_CODE: readonly MixerState[] = ['on', 'muted', 'solo'];

/** The code of each mixer state. */
export const MIXER_STATE_CODES: Readonly<Record<MixerState, number>> = {
  on: 0,
  muted: 1,
  solo: 2,
};
