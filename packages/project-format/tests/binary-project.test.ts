import { Buffer } from 'node:buffer';
import { readFileSync } from 'node:fs';

import type { DomainError } from '@kvadrat/domain/errors';
import { parsePitch, parseVelocity } from '@kvadrat/domain/primitives';
import { arrangementFromAbsolute, createEmptyProject } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import { decodeBinaryProject } from '../src/binary-decode.ts';
import { encodeBinaryProject } from '../src/binary-encode.ts';
import type { BinaryError } from '../src/binary-errors.ts';
import { renderBinaryEncodeError, renderBinaryError } from '../src/binary-errors.ts';
import { MAX_BINARY_BYTES, MAX_NOTES_PER_CLIP } from '../src/binary-format.ts';
import { parseJsonSongBytes } from '../src/json-song.ts';
import {
  barsCountOf,
  chunkBytes,
  chunksOf,
  durationOf,
  emptyData,
  fileOf,
  headerWith,
  idOf,
  payloadWith,
  projectOf,
  richProject,
  tickOf,
  withChunkInserted,
  withChunkReplaced,
} from './binary-fixtures.ts';
import { rightOf } from './notation-fixtures.ts';
import { fixtureBytes, TEST_CATALOG } from './song-fixtures.ts';

/**
 * The binary project format of `docs/binary-format.md`, by example:
 * exact round-trips, the byte layout, chunk discipline, versioning in
 * both directions, and every error variant as data with its message.
 * The generated space and hostile bytes are in
 * `binary-properties.test.ts`; what is here is the boundary a
 * generator would not state on purpose.
 */

/** The bytes of a project that must encode. */
const bytesOf = (project: Parameters<typeof encodeBinaryProject>[0]): Uint8Array =>
  rightOf(encodeBinaryProject(project));

/** The error of a file that must be refused. */
const errorOf = (bytes: Uint8Array): BinaryError => {
  const decoded = decodeBinaryProject(bytes);
  if (E.isRight(decoded)) {
    throw new Error('Expected a binary error, got a project');
  }
  return decoded.left;
};

/** One chunk payload of a file, by type. */
const payloadOf = (bytes: Uint8Array, type: string): Uint8Array => {
  const chunk = chunksOf(bytes).find((candidate) => candidate.type === type);
  if (chunk === undefined) {
    throw new Error(`No ${type} chunk`);
  }
  return chunk.payload;
};

/** A file with one chunk's payload replaced and its CRC rebuilt. */
const withPayload = (bytes: Uint8Array, type: string, payload: readonly number[]): Uint8Array =>
  withChunkReplaced(bytes, type, chunkBytes(type, 1, payload));

describe('exact round-trips', () => {
  it('carries a rich project identically, order and all', () => {
    const project = richProject();
    expect(rightOf(decodeBinaryProject(bytesOf(project)))).toEqual(project);
  });

  it('carries a fresh empty project, which JSON cannot state', () => {
    const project = rightOf(createEmptyProject('Untitled'));
    expect(rightOf(decodeBinaryProject(bytesOf(project)))).toEqual(project);
  });

  it('reads a view into a larger buffer, at its own offset', () => {
    const bytes = bytesOf(richProject());
    const padded = Uint8Array.from([9, 9, 9, ...bytes, 9]);
    expect(rightOf(decodeBinaryProject(padded.subarray(3, 3 + bytes.length)))).toEqual(
      richProject(),
    );
  });

  it('is deterministic: the same project is the same bytes', () => {
    expect(bytesOf(richProject())).toEqual(bytesOf(richProject()));
  });

  it('keeps strings exact: astral, unpaired, empty comment, and NUL', () => {
    const project = projectOf({
      ...emptyData(),
      title: 'A \u{1f600} title \ud800',
      author: O.some('e\u0301'),
      comment: O.some(''),
      ...arrangementFromAbsolute(emptyData().timeSignature, [{ name: 'A\u0000B', bars: barsCountOf(1), chords: O.none }], []),
    });
    expect(rightOf(decodeBinaryProject(bytesOf(project)))).toEqual(project);
  });

  it('keeps a vibrato rate bit-exact, as an f64', () => {
    const decoded = rightOf(decodeBinaryProject(bytesOf(richProject())));
    const slot = decoded.presets[255];
    expect(slot?.kind).toBe('occupied');
    expect(slot?.kind === 'occupied' ? slot.preset.vibrato : O.none).toEqual(
      O.some({ delayFrames: 240, rateHz: 5.371, depthCents: 200 }),
    );
  });

  it('carries a hand-written JSON song through binary identically', () => {
    const project = rightOf(
      parseJsonSongBytes(TEST_CATALOG, fixtureBytes('valid/neon-commute.json')),
    );
    expect(rightOf(decodeBinaryProject(bytesOf(project)))).toEqual(project);
  });

  it('refuses to encode a clip past the note limit, as data', () => {
    // The domain sets no note count; the format does, so encoding is
    // an Either rather than a file this reader would then refuse.
    const project = projectOf({
      ...emptyData(),
      clips: [
        {
          kind: 'note',
          id: idOf('dense'),
          bars: barsCountOf(1),
          notes: Array.from({ length: MAX_NOTES_PER_CLIP + 1 }, () => ({
            pitch: rightOf(parsePitch(60)),
            start: tickOf(0),
            duration: durationOf(1),
            velocity: rightOf(parseVelocity(100)),
          })),
        },
      ],
    });
    expect(encodeBinaryProject(project)).toEqual(
      E.left({
        kind: 'too-many-events',
        clip: 'dense',
        events: MAX_NOTES_PER_CLIP + 1,
        max: MAX_NOTES_PER_CLIP,
      }),
    );
  });
});

describe('the byte layout', () => {
  it('starts with the magic, version 0.1 as major and minor, and the semver flag', () => {
    const bytes = bytesOf(richProject());
    expect(Array.from(bytes.slice(0, 16))).toEqual([
      0x89, 0x4b, 0x56, 0x44, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 1, 0, 1, 0, 0, 0,
    ]);
  });

  it('writes the known chunks critical, in registry order, TAIL last and empty', () => {
    const chunks = chunksOf(bytesOf(richProject()));
    expect(chunks.map((chunk) => chunk.type)).toEqual([
      'SONG',
      'TRKS',
      'CLPS',
      'SECT',
      'SEQU',
      'SCEN',
      'PRST',
      'TAIL',
    ]);
    expect(chunks.every((chunk) => chunk.flags === 1)).toBe(true);
    expect(chunks.slice(0, 7).every((chunk) => chunk.payload[0] === 1)).toBe(true);
    expect(chunks[7]?.payload).toHaveLength(0);
  });

  it('reads known chunks in any order before TAIL', () => {
    const bytes = bytesOf(richProject());
    const chunks = chunksOf(bytes);
    const reordered = fileOf(bytes.slice(0, 20), [
      ...chunks
        .slice(0, 7)
        .toReversed()
        .map((chunk) => bytes.slice(chunk.offset, chunk.end)),
      bytes.slice(chunks[7]?.offset ?? 0),
    ]);
    expect(rightOf(decodeBinaryProject(reordered))).toEqual(richProject());
  });

  it('refuses the pre-semver golden file as legacy, naming its integer version', () => {
    // Binary fixtures are stored as base64 text, so every fixture
    // travels through text-only tooling and shows up in diffs. This
    // golden is the integer version 1 layout, kept as the legacy
    // evidence: since ADR 0049 the reader refuses it by name rather
    // than reading a shape whose compatibility is not guaranteed.
    const golden = Buffer.from(
      readFileSync(new URL('../fixtures/binary/v1-rich.kvadrat.b64', import.meta.url), 'utf8'),
      'base64',
    );
    expect(errorOf(Uint8Array.from(golden))).toEqual({ kind: 'version-legacy', found: 1 });
  });
});

describe('versioning and unknown chunks', () => {
  it('skips an unknown optional chunk by length, CRC checked', () => {
    const bytes = withChunkInserted(
      bytesOf(richProject()),
      chunkBytes('NOTE', 0, [1, 2, 3, 4, 5]),
    );
    expect(rightOf(decodeBinaryProject(bytes))).toEqual(richProject());
  });

  it('judges semver headers by the shared rule: incompatible and not guaranteed differ', () => {
    const base = bytesOf(richProject());
    /** The file restated at a semver version, header CRC rebuilt. */
    const atVersion = (major: number, minor: number): Uint8Array =>
      Uint8Array.from([...headerWith(base, major, minor, 1), ...base.slice(20)]);
    expect(rightOf(decodeBinaryProject(atVersion(0, 1)))).toEqual(richProject());
    expect(errorOf(atVersion(1, 0))).toEqual({
      kind: 'version-incompatible',
      found: '1.0',
      supported: '0.1',
    });
    expect(errorOf(atVersion(0, 2))).toEqual({
      kind: 'version-not-guaranteed',
      found: '0.2',
      supported: '0.1',
    });
  });

  it('refuses an unknown critical chunk rather than losing music', () => {
    const bytes = withChunkInserted(bytesOf(richProject()), chunkBytes('SMPL', 1, [1]));
    const error = errorOf(bytes);
    expect(error.kind).toBe('unknown-critical-chunk');
    expect(renderBinaryError(error)).toContain('cannot be read without losing music');
  });

  it('refuses version fields that are not versions', () => {
    const base = bytesOf(richProject());
    /** The file with stated version fields and a correct header CRC. */
    const withVersions = (format: number, required: number): Uint8Array =>
      Uint8Array.from([...headerWith(base, format, required), ...base.slice(20)]);
    expect(errorOf(withVersions(0, 0)).kind).toBe('invalid-version');
    expect(errorOf(withVersions(1, 0)).kind).toBe('invalid-version');
    expect(errorOf(withVersions(1, 2)).kind).toBe('invalid-version');
  });

  it('refuses a known chunk at a payload version it does not know', () => {
    const base = bytesOf(richProject());
    const bytes = withPayload(base, 'SONG', payloadWith(payloadOf(base, 'SONG'), 0, 2));
    const error = errorOf(bytes);
    expect(error).toMatchObject({ kind: 'unsupported-chunk-version', chunk: 'SONG', version: 2 });
  });
});

describe('corruption, truncation, and limits', () => {
  it('refuses a file that is not a Kvadrat project', () => {
    expect(errorOf(new TextEncoder().encode('{"format": "kvadrat"}')).kind).toBe('bad-magic');
    expect(errorOf(new Uint8Array(0)).kind).toBe('truncated');
    expect(errorOf(bytesOf(richProject()).slice(0, 12)).kind).toBe('truncated');
  });

  it('catches header and chunk corruption by CRC, distinctly', () => {
    const base = bytesOf(richProject());
    const headerFlip = Uint8Array.from(base);
    headerFlip[8] = (headerFlip[8] ?? 0) ^ 0xff;
    expect(errorOf(headerFlip).kind).toBe('header-crc-mismatch');
    const song = chunksOf(base)[0];
    const payloadFlip = Uint8Array.from(base);
    const at = (song?.offset ?? 20) + 14;
    payloadFlip[at] = (payloadFlip[at] ?? 0) ^ 0x01;
    expect(errorOf(payloadFlip)).toMatchObject({ kind: 'chunk-crc-mismatch', chunk: 'SONG' });
  });

  it('refuses nonzero header flags and unknown or missing chunk criticality', () => {
    const base = bytesOf(richProject());
    const flagged = Uint8Array.from([...headerWith(base, 0, 1, 5), ...base.slice(20)]);
    expect(errorOf(flagged)).toEqual({ kind: 'invalid-header-flags', flags: 5 });
    const unknownBit = withChunkInserted(base, chunkBytes('NOTE', 2, []));
    expect(errorOf(unknownBit).kind).toBe('invalid-chunk-flags');
    const optionalSong = withChunkReplaced(
      base,
      'SONG',
      chunkBytes('SONG', 0, Array.from(payloadOf(base, 'SONG'))),
    );
    expect(errorOf(optionalSong).kind).toBe('invalid-chunk-flags');
  });

  it('refuses a chunk type that is not four uppercase letters or digits', () => {
    const bytes = withChunkInserted(bytesOf(richProject()), chunkBytes('note', 0, []));
    expect(errorOf(bytes).kind).toBe('invalid-chunk-type');
  });

  it('refuses duplicate, missing, and trailing structure', () => {
    const base = bytesOf(richProject());
    const song = chunksOf(base)[0];
    const duplicated = withChunkInserted(base, base.slice(song?.offset ?? 20, song?.end ?? 20));
    expect(errorOf(duplicated)).toMatchObject({ kind: 'duplicate-chunk', chunk: 'SONG' });
    expect(errorOf(withChunkReplaced(base, 'SCEN', new Uint8Array(0)))).toEqual({
      kind: 'missing-chunk',
      chunk: 'SCEN',
    });
    expect(errorOf(withChunkReplaced(base, 'TAIL', new Uint8Array(0)))).toEqual({
      kind: 'missing-chunk',
      chunk: 'TAIL',
    });
    expect(errorOf(Uint8Array.from([...base, 0])).kind).toBe('trailing-bytes');
    const padded = withPayload(base, 'SONG', [...payloadOf(base, 'SONG'), 0]);
    expect(errorOf(padded)).toMatchObject({ kind: 'chunk-trailing-bytes', chunk: 'SONG' });
    const fatTail = withChunkReplaced(base, 'TAIL', chunkBytes('TAIL', 1, [0]));
    expect(errorOf(fatTail)).toMatchObject({ kind: 'chunk-trailing-bytes', chunk: 'TAIL' });
  });

  it('judges file, chunk, string, and count limits before allocation', () => {
    expect(errorOf(new Uint8Array(MAX_BINARY_BYTES + 1)).kind).toBe('file-too-large');
    const base = bytesOf(richProject());
    // A chunk header claiming more than a whole file, with no payload
    // behind it: the limit, not truncation, is the error.
    const huge = Uint8Array.from([
      ...base.slice(0, 20),
      ...Array.from('NOTE', (character) => character.charCodeAt(0)),
      0, 0, 0, 0,
      0xff, 0xff, 0xff, 0x7f,
    ]);
    expect(errorOf(huge)).toMatchObject({ kind: 'limit-exceeded', field: 'chunk payload bytes' });
    // Title length 8193 in SONG (version, then the u32 string length).
    const song = Array.from(payloadOf(base, 'SONG'));
    const longTitle = withPayload(base, 'SONG', [1, 0x01, 0x20, 0, 0, ...song.slice(5)]);
    expect(errorOf(longTitle)).toMatchObject({ kind: 'limit-exceeded', field: 'title' });
    // 257 clips claimed in CLPS (version, then the u32 count).
    const clips = Array.from(payloadOf(base, 'CLPS'));
    const manyClips = withPayload(base, 'CLPS', [1, 0x01, 0x01, 0, 0, ...clips.slice(5)]);
    expect(errorOf(manyClips)).toMatchObject({ kind: 'limit-exceeded', field: 'clips', max: 256 });
    // 256 clips is inside the limit and far past this chunk.
    const pastChunk = withPayload(base, 'CLPS', [1, 0x00, 0x01, 0, 0, ...clips.slice(5)]);
    expect(errorOf(pastChunk).kind).toBe('truncated');
    const crowded = Array.from({ length: 1017 }, () => chunkBytes('NOTE', 0, []));
    const many = withChunkInserted(
      base,
      Uint8Array.from(crowded.flatMap((chunk) => Array.from(chunk))),
    );
    expect(errorOf(many).kind).toBe('too-many-chunks');
  });

  it('refuses bad strings, codes, fields, and projects by name', () => {
    const base = bytesOf(rightOf(createEmptyProject('Test Song')));
    const song = payloadOf(base, 'SONG');
    // SONG of a fresh project: version, title, absent author and
    // comment, tempo at payload 16, meter at 18, absent key, swing,
    // drum kit code at 22.
    expect(errorOf(withPayload(base, 'SONG', payloadWith(song, 5, 0xff)))).toMatchObject({
      kind: 'invalid-string',
      field: 'title',
    });
    expect(errorOf(withPayload(base, 'SONG', payloadWith(song, 22, 9)))).toMatchObject({
      kind: 'invalid-code',
      field: 'drum kit',
      code: 9,
    });
    const fast = payloadWith(Uint8Array.from(payloadWith(song, 16, 0xf4)), 17, 0x01);
    expect(errorOf(withPayload(base, 'SONG', fast))).toMatchObject({
      kind: 'invalid-field',
      field: 'tempo',
    });
    const rich = bytesOf(richProject());
    // CLPS: version, count, kind, "lead-a", then bars at payload 16.
    const longClip = withPayload(rich, 'CLPS', payloadWith(payloadOf(rich, 'CLPS'), 16, 33));
    const error = errorOf(longClip);
    expect(error.kind).toBe('invalid-project');
    expect(renderBinaryError(error)).toContain('clip.bars');
  });
});

describe('messages', () => {
  it('renders every variant as a sentence a person can act on', () => {
    const errors: readonly (readonly [BinaryError, string])[] = [
      [
        { kind: 'file-too-large', bytes: 40, maxBytes: 32 },
        'the file is 40 bytes; a Kvadrat project is at most 32 bytes.',
      ],
      [
        { kind: 'bad-magic', found: [0x7b, 0x22] },
        'this is not a Kvadrat project file: its first bytes are 7b 22, not the Kvadrat magic (89 4b 56 44 0d 0a 1a 0a).',
      ],
      [
        { kind: 'truncated', what: 'the file header', offset: 0, neededBytes: 20, availableBytes: 3 },
        'the file ends in the file header at offset 0: 20 bytes are needed and 3 remain. The file is truncated.',
      ],
      [
        { kind: 'header-crc-mismatch', stored: 1, computed: 2 },
        'the file header is corrupt: its CRC is 0x00000001, and the header bytes give 0x00000002.',
      ],
      [
        { kind: 'chunk-crc-mismatch', chunk: 'SONG', offset: 20, stored: 1, computed: 2 },
        'chunk SONG at offset 20 is corrupt: its CRC is 0x00000001, and its bytes give 0x00000002.',
      ],
      [
        { kind: 'invalid-version', formatVersion: 1, requiredVersion: 2 },
        'format version 1 requiring reader version 2 is not a Kvadrat version; both are at least 1, and the required version is never newer than the format version.',
      ],
      [
        { kind: 'version-legacy', found: 1 },
        'this project states the integer format version 1 from before the binary format versioned itself; that shape is not read by this build, which reads 0.1. Re-export the project from a build that writes 0.1.',
      ],
      [
        { kind: 'version-incompatible', found: '1.0', supported: '0.1' },
        'this project states format version 1.0, which is not compatible with this build, which reads 0.1: a different major version is a different format. Update Kvadrat, or re-export the project from a build that writes 0.1.',
      ],
      [
        { kind: 'version-not-guaranteed', found: '0.2', supported: '0.1' },
        'this project states format version 0.2, which carries no compatibility guarantee with this build, which reads 0.1: before 1.0, compatibility between minors is not guaranteed. Re-export the project from a build that writes 0.1.',
      ],
      [
        { kind: 'invalid-header-flags', flags: 4 },
        'the file header states flags 4; the only header flag is the semver flag (1), and a file that needs another must state a version this reader refuses first.',
      ],
      [
        { kind: 'invalid-chunk-type', offset: 20, bytes: [0x6e, 0x6f, 0x74, 0x65] },
        'the chunk at offset 20 has type bytes 6e 6f 74 65; a chunk type is four uppercase letters or digits.',
      ],
      [
        { kind: 'invalid-chunk-flags', chunk: 'NOTE', offset: 20, flags: 2, reserved: [0, 0, 0] },
        'chunk NOTE at offset 20 states flags 2 and reserved bytes 00 00 00; the only flag is critical (1), known chunks are critical, and the reserved bytes are zero.',
      ],
      [
        { kind: 'too-many-chunks', maxChunks: 1024 },
        'the file holds more than 1024 chunks; a Kvadrat project holds at most 1024.',
      ],
      [
        { kind: 'limit-exceeded', chunk: 'CLPS', field: 'clips', value: 257, max: 256, offset: 33 },
        'chunk CLPS at offset 33 states 257 for clips; the limit is 256.',
      ],
      [
        { kind: 'duplicate-chunk', chunk: 'SONG', offset: 90 },
        'chunk SONG appears again at offset 90; a known chunk appears exactly once.',
      ],
      [
        { kind: 'missing-chunk', chunk: 'SCEN' },
        'the file has no SCEN chunk; every Kvadrat project states one.',
      ],
      [
        { kind: 'unknown-critical-chunk', chunk: 'SMPL', offset: 90 },
        'chunk SMPL at offset 90 is critical and this build does not know it, so the project cannot be read without losing music. Update Kvadrat to open it.',
      ],
      [
        { kind: 'unsupported-chunk-version', chunk: 'SONG', offset: 20, version: 2, supported: 1 },
        'chunk SONG at offset 20 is payload version 2; this build reads version 1 of it. Update Kvadrat to open it.',
      ],
      [
        { kind: 'trailing-bytes', offset: 900, bytes: 3 },
        '3 bytes follow the TAIL chunk at offset 900; TAIL ends the file.',
      ],
      [
        { kind: 'chunk-trailing-bytes', chunk: 'SONG', offset: 60, bytes: 1 },
        'chunk SONG holds 1 byte past its last field at offset 60; a chunk states its fields and nothing else.',
      ],
      [
        { kind: 'invalid-string', chunk: 'SONG', field: 'title', offset: 26 },
        'the title in chunk SONG at offset 26 is not WTF-8; strings are WTF-8, with no overlong forms.',
      ],
      [
        {
          kind: 'invalid-code',
          chunk: 'SONG',
          field: 'drum kit',
          offset: 54,
          code: 9,
          expected: 'a drum kit code from 0 to 1',
        },
        'the drum kit in chunk SONG at offset 54 is code 9; expected a drum kit code from 0 to 1.',
      ],
    ];
    errors.forEach(([error, message]) => {
      expect(renderBinaryError(error)).toBe(message);
    });
  });

  it('renders domain refusals in musical terms, not as a dump', () => {
    expect(
      renderBinaryError({
        kind: 'invalid-project',
        error: { kind: 'placements-overlap', track: 0, first: 'p-1', second: 'p-2' },
      }),
    ).toBe('the project in the file is not a valid project: placements "p-1" and "p-2" overlap on track 0.');
    expect(
      renderBinaryError({
        kind: 'invalid-field',
        chunk: 'SONG',
        field: 'tempo',
        offset: 48,
        error: { kind: 'out-of-range', field: 'tempo', value: 500, min: 40, max: 240 },
      }),
    ).toBe('the tempo in chunk SONG at offset 48 is invalid: tempo is 500, outside 40 to 240.');
  });

  it('renders every domain refusal a file can earn', () => {
    const refusals: readonly (readonly [DomainError, string])[] = [
      [{ kind: 'not-an-integer', field: 'tempo', value: 1.5 }, 'not a whole number'],
      [{ kind: 'invalid-identifier', value: 'Lead' }, '"Lead" is not an identifier'],
      [{ kind: 'invalid-time-signature', numerator: 33, denominator: 4 }, '33/4 is not a meter'],
      [{ kind: 'invalid-duty-cycle', value: 40 }, '40 is not a duty cycle'],
      [{ kind: 'empty', field: 'title' }, 'title is empty'],
      [{ kind: 'too-long', field: 'title', length: 121, max: 120 }, 'past the limit of 120'],
      [{ kind: 'duplicate', field: 'clip.id', value: 'lead' }, 'stated twice'],
      [{ kind: 'not-found', field: 'clip', value: 'gone' }, 'there is no clip "gone"'],
      [{ kind: 'wrong-clip-kind', track: 7, clip: 'lead' }, 'wrong kind for track 7'],
      [{ kind: 'track-count', count: 7 }, 'holds eight'],
      [{ kind: 'multiple-drum-tracks' }, 'more than one drum track'],
      [{ kind: 'preset-slot-count', count: 255 }, 'holds 256'],
      [{ kind: 'section-count', count: 0 }, 'outside 1 to 64'],
      [{ kind: 'song-too-long', bars: 513 }, 'past the limit of 512'],
      [{ kind: 'placement-count', count: 4097 }, 'past the limit of 4096'],
      [{ kind: 'placement-outside-song', placement: 'p-1' }, 'past the end of its section'],
      [
        { kind: 'placement-outside-clip', placement: 'p-1', clip: 'lead' },
        'past the end of clip "lead"',
      ],
      [{ kind: 'chord-chain-broken' }, 'no chord before it'],
      [{ kind: 'chord-slot-count', slots: 3 }, 'one slot or one per beat'],
      [{ kind: 'note-outside-clip', clip: 'lead' }, 'a note in clip "lead"'],
      [{ kind: 'hit-outside-clip', clip: 'drums' }, 'a drum hit in clip "drums"'],
      [{ kind: 'clip-count', count: 257 }, 'past the limit of 256'],
      [{ kind: 'scene-count', count: 33 }, 'past the limit of 32'],
      [
        { kind: 'envelope-loop-out-of-range', loopStart: 8, length: 8 },
        'loop starts at frame 8 of 8 frames',
      ],
      [{ kind: 'invalid-envelope', reason: 'a stated reason' }, 'a stated reason'],
      [{ kind: 'invalid-project', reason: 'another stated reason' }, 'another stated reason'],
    ];
    refusals.forEach(([error, phrase]) => {
      expect(renderBinaryError({ kind: 'invalid-project', error })).toContain(phrase);
    });
    expect(
      renderBinaryEncodeError({ kind: 'too-many-events', clip: 'dense', events: 8193, max: 8192 }),
    ).toBe(
      'clip "dense" holds 8193 notes or hits; a Kvadrat project file holds at most 8192 in one clip.',
    );
  });
});
