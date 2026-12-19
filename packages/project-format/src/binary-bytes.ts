import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import { pipe } from 'fp-ts/lib/function.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { BinaryError } from './binary-errors.js';
import { MAX_STRING_BYTES } from './binary-format.js';

/**
 * The byte layer of `docs/binary-format.md`: CRC-32, WTF-8 strings,
 * little-endian writers, and a cursor reader that bounds every read by
 * the chunk it is inside. Nothing here knows what a track or a clip
 * is; the encoder and decoder state the fields, and this module keeps
 * a hostile length from ever becoming an allocation or a read past
 * the end.
 *
 * A cursor is immutable data. Reading returns the value and the next
 * cursor, or the error, so there is no position to get out of step and
 * no read that can be repeated by accident.
 */

/**
 * The CRC-32/ISO-HDLC table: polynomial 0x04C11DB7 reflected, as PNG
 * and zlib state it. Built once from the polynomial, never transcribed.
 */
const CRC_TABLE: readonly number[] = Array.from({ length: 256 }, (_unused, index) =>
  Array.from({ length: 8 }).reduce<number>(
    (crc) => (crc & 1) !== 0 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1,
    index,
  ),
);

/**
 * CRC-32/ISO-HDLC of some bytes: reflected polynomial 0xEDB88320,
 * initial value and final xor both all ones. The check value for the
 * ASCII string `123456789` is 0xCBF43926. A CRC detects corruption;
 * it is not a signature, and the format never treats a correct CRC as
 * evidence about who wrote a file or whether its fields are valid.
 */
export const crc32 = (bytes: Uint8Array): number =>
  (bytes.reduce<number>(
    (crc, byte) => (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8),
    0xffffffff,
  ) ^
    0xffffffff) >>>
  0;

/**
 * One code point as WTF-8 bytes. The ranges are UTF-8's; an unpaired
 * surrogate falls in the three-byte range, which is the whole of the
 * difference.
 */
const wtf8OfCodePoint = (codePoint: number): readonly number[] =>
  codePoint < 0x80
    ? [codePoint]
    : codePoint < 0x800
      ? [0xc0 | (codePoint >>> 6), 0x80 | (codePoint & 0x3f)]
      : codePoint < 0x10000
        ? [
            0xe0 | (codePoint >>> 12),
            0x80 | ((codePoint >>> 6) & 0x3f),
            0x80 | (codePoint & 0x3f),
          ]
        : [
            0xf0 | (codePoint >>> 18),
            0x80 | ((codePoint >>> 12) & 0x3f),
            0x80 | ((codePoint >>> 6) & 0x3f),
            0x80 | (codePoint & 0x3f),
          ];

/**
 * A string as WTF-8: UTF-8, plus a three-byte spelling for an unpaired
 * surrogate. Well-formed Unicode encodes byte for byte as UTF-8, so
 * ordinary tools read ordinary titles. The extension exists because a
 * JSON title can state an unpaired surrogate escape, the domain can
 * therefore hold one, and the canonical file must carry it exactly
 * rather than as a replacement character. A surrogate pair is one
 * code point here and encodes in four bytes, never as two sequences.
 */
export const encodeWtf8 = (text: string): readonly number[] =>
  Array.from(text).flatMap((character) => wtf8OfCodePoint(character.codePointAt(0) ?? 0));

/**
 * One WTF-8 sequence at an offset: its code point and byte length, or
 * nothing when the bytes there are not one strict sequence. Overlong
 * forms, stray or missing continuations, lead bytes UTF-8 never uses,
 * and values past U+10FFFF are all nothing, so one string has exactly
 * one byte spelling.
 */
const wtf8Sequence = (
  bytes: Uint8Array,
  offset: number,
): Option<{ readonly codePoint: number; readonly length: number }> => {
  const lead = bytes[offset] ?? 0;
  const length = lead < 0x80 ? 1 : lead >= 0xc2 && lead <= 0xdf ? 2 : lead >= 0xe0 && lead <= 0xef ? 3 : lead >= 0xf0 && lead <= 0xf4 ? 4 : 0;
  if (length === 0 || offset + length > bytes.length) {
    return O.none;
  }
  const continuations = Array.from(bytes.slice(offset + 1, offset + length));
  if (continuations.some((byte) => byte < 0x80 || byte > 0xbf)) {
    return O.none;
  }
  const codePoint = continuations.reduce(
    (value, byte) => (value << 6) | (byte & 0x3f),
    lead & (length === 1 ? 0x7f : length === 2 ? 0x1f : length === 3 ? 0x0f : 0x07),
  );
  const least = length === 1 ? 0 : length === 2 ? 0x80 : length === 3 ? 0x800 : 0x10000;
  return codePoint >= least && codePoint <= 0x10ffff
    ? O.some({ codePoint, length })
    : O.none;
};

/**
 * What a WTF-8 decode has read so far: the text, the offset of the next
 * sequence, whether the last sequence was an unpaired high surrogate,
 * and the failure, after which nothing else is read.
 */
type Wtf8State = {
  readonly text: string;
  readonly next: number;
  readonly previousHigh: Option<'high'>;
  readonly failed: Option<'failed'>;
};

/**
 * WTF-8 bytes as a string, or nothing when they are not strict WTF-8.
 * A high surrogate sequence followed at once by a low one is refused:
 * that pair is one code point with a four-byte spelling, and accepting
 * both would give one string two files.
 */
export const decodeWtf8 = (bytes: Uint8Array): Option<string> => {
  const state = Array.from(bytes).reduce<Wtf8State>(
    (read, _byte, offset) => {
      if (O.isSome(read.failed) || offset < read.next) {
        return read;
      }
      const sequence = wtf8Sequence(bytes, offset);
      if (O.isNone(sequence)) {
        return { ...read, failed: O.some('failed') };
      }
      const { codePoint, length } = sequence.value;
      const low = codePoint >= 0xdc00 && codePoint <= 0xdfff;
      if (low && O.isSome(read.previousHigh)) {
        return { ...read, failed: O.some('failed') };
      }
      return {
        text: read.text + String.fromCodePoint(codePoint),
        next: offset + length,
        previousHigh: codePoint >= 0xd800 && codePoint <= 0xdbff ? O.some('high') : O.none,
        failed: O.none,
      };
    },
    { text: '', next: 0, previousHigh: O.none, failed: O.none },
  );
  return O.isSome(state.failed) ? O.none : O.some(state.text);
};

/**
 * One unsigned byte. Callers state values the domain or a code table
 * has already bounded; the writers here lay bytes out, they do not
 * judge music.
 */
export const u8Bytes = (value: number): readonly number[] => [value & 0xff];

/** An unsigned 16-bit integer, little-endian. */
export const u16Bytes = (value: number): readonly number[] => [
  value & 0xff,
  (value >>> 8) & 0xff,
];

/** A signed 8-bit integer, two's complement. */
export const i8Bytes = (value: number): readonly number[] => [value & 0xff];

/** A signed 16-bit integer, little-endian two's complement. */
export const i16Bytes = (value: number): readonly number[] => u16Bytes(value & 0xffff);

/**
 * An unsigned 32-bit integer, little-endian: every count, length, and
 * tick in the format. The longest song the domain allows, 512 bars of
 * 32/2, ends at tick 15728640, so a tick in a valid project is never
 * near this bound.
 */
export const u32Bytes = (value: number): readonly number[] => [
  value & 0xff,
  (value >>> 8) & 0xff,
  (value >>> 16) & 0xff,
  (value >>> 24) & 0xff,
];

/**
 * An IEEE 754 binary64, little-endian, bit-exact: the vibrato rate, the
 * one fractional value in a project.
 */
export const f64Bytes = (value: number): readonly number[] => {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, value, true);
  return Array.from(new Uint8Array(view.buffer));
};

/**
 * A string as the format states one: a u32 byte length, then WTF-8.
 * No terminator, so a NUL in a name is a character like any other.
 */
export const stringBytes = (text: string): readonly number[] => {
  const bytes = encodeWtf8(text);
  return [...u32Bytes(bytes.length), ...bytes];
};

/**
 * An optional value: 0 for absent, 1 and the value for present. Absence
 * is a tag, never a sentinel value a real field could also state.
 */
export const optionBytes = <T>(
  option: Option<T>,
  write: (value: T) => readonly number[],
): readonly number[] =>
  pipe(
    option,
    O.match(
      (): readonly number[] => [0],
      (value) => [1, ...write(value)],
    ),
  );

/**
 * Where a read stands: the whole file, the chunk being read, the next
 * absolute offset, and the absolute end of that chunk's payload. Reads
 * are bounded by the chunk, so a field can never run into the next
 * chunk and spell a value out of its header.
 */
export type Cursor = {
  readonly bytes: Uint8Array;
  readonly chunk: string;
  readonly offset: number;
  readonly end: number;
};

/**
 * One read: the value and the cursor after it, or the error.
 */
export type Read<T> = Either<BinaryError, { readonly value: T; readonly next: Cursor }>;

/**
 * The bytes of one field, bounded by the chunk, with truncation naming
 * the field and both counts.
 */
const readRaw = (cursor: Cursor, field: string, count: number): Read<Uint8Array> =>
  cursor.offset + count <= cursor.end
    ? E.right({
        value: cursor.bytes.slice(cursor.offset, cursor.offset + count),
        next: { ...cursor, offset: cursor.offset + count },
      })
    : E.left({
        kind: 'truncated',
        what: `the ${field} in chunk ${cursor.chunk}`,
        offset: cursor.offset,
        neededBytes: count,
        availableBytes: cursor.end - cursor.offset,
      });

/**
 * A fixed-width number, read little-endian from its bytes.
 */
const readNumber = (
  cursor: Cursor,
  field: string,
  count: number,
  ofView: (view: DataView) => number,
): Read<number> => {
  const raw = readRaw(cursor, field, count);
  return E.isLeft(raw)
    ? raw
    : E.right({
        value: ofView(new DataView(raw.right.value.buffer, raw.right.value.byteOffset, count)),
        next: raw.right.next,
      });
};

/** One unsigned byte. */
export const readU8 = (cursor: Cursor, field: string): Read<number> =>
  readNumber(cursor, field, 1, (view) => view.getUint8(0));

/** An unsigned 16-bit integer, little-endian. */
export const readU16 = (cursor: Cursor, field: string): Read<number> =>
  readNumber(cursor, field, 2, (view) => view.getUint16(0, true));

/** A signed 8-bit integer. */
export const readI8 = (cursor: Cursor, field: string): Read<number> =>
  readNumber(cursor, field, 1, (view) => view.getInt8(0));

/** A signed 16-bit integer, little-endian. */
export const readI16 = (cursor: Cursor, field: string): Read<number> =>
  readNumber(cursor, field, 2, (view) => view.getInt16(0, true));

/** An unsigned 32-bit integer, little-endian. */
export const readU32 = (cursor: Cursor, field: string): Read<number> =>
  readNumber(cursor, field, 4, (view) => view.getUint32(0, true));

/**
 * An IEEE 754 binary64, little-endian. A NaN or an infinity reads as
 * itself and is refused by the domain parser for the field, not hidden
 * here.
 */
export const readF64 = (cursor: Cursor, field: string): Read<number> =>
  readNumber(cursor, field, 8, (view) => view.getFloat64(0, true));

/**
 * A string: its byte length judged against the string limit before its
 * bytes are touched, then strict WTF-8.
 */
export const readString = (cursor: Cursor, field: string): Read<string> => {
  const length = readU32(cursor, `${field} length`);
  if (E.isLeft(length)) {
    return length;
  }
  if (length.right.value > MAX_STRING_BYTES) {
    return E.left({
      kind: 'limit-exceeded',
      chunk: cursor.chunk,
      field,
      value: length.right.value,
      max: MAX_STRING_BYTES,
      offset: cursor.offset,
    });
  }
  const raw = readRaw(length.right.next, field, length.right.value);
  if (E.isLeft(raw)) {
    return raw;
  }
  const text = decodeWtf8(raw.right.value);
  return O.isNone(text)
    ? E.left({
        kind: 'invalid-string',
        chunk: cursor.chunk,
        field,
        offset: length.right.next.offset,
      })
    : E.right({ value: text.value, next: raw.right.next });
};

/**
 * A list count, judged twice before anything is built for it: against
 * the stated limit, and against the bytes left in the chunk at the
 * smallest a stated element can be. A count of 4096 placements in a
 * chunk of ten bytes is truncation on its face, and no list is
 * allocated to discover it.
 */
export const readCount = (
  cursor: Cursor,
  field: string,
  max: number,
  leastBytesEach: number,
): Read<number> => {
  const count = readU32(cursor, `${field} count`);
  if (E.isLeft(count)) {
    return count;
  }
  if (count.right.value > max) {
    return E.left({
      kind: 'limit-exceeded',
      chunk: cursor.chunk,
      field,
      value: count.right.value,
      max,
      offset: cursor.offset,
    });
  }
  const needed = count.right.value * leastBytesEach;
  const available = cursor.end - count.right.next.offset;
  return needed <= available
    ? count
    : E.left({
        kind: 'truncated',
        what: `the ${field} in chunk ${cursor.chunk}`,
        offset: count.right.next.offset,
        neededBytes: needed,
        availableBytes: available,
      });
};

/**
 * A list built in chunks, so appending to a long one copies a chunk and
 * not the whole list: a clip of 8192 notes is read in linear time.
 */
type Chunked<T> = {
  readonly chunks: readonly (readonly T[])[];
  readonly current: readonly T[];
};

/**
 * A chunked list with one more value.
 */
const appendChunked = <T>(list: Chunked<T>, value: T): Chunked<T> =>
  list.current.length >= 64
    ? { chunks: [...list.chunks, list.current], current: [value] }
    : { chunks: list.chunks, current: [...list.current, value] };

/**
 * A stated count of elements, in order, stopping at the first error.
 * The count has already been judged by {@link readCount}; this builds
 * exactly that many and never looks past the chunk for one of them.
 */
export const readMany = <T>(
  cursor: Cursor,
  count: number,
  readOne: (cursor: Cursor, index: number) => Read<T>,
): Read<readonly T[]> => {
  const read = Array.from({ length: count }).reduce<
    Either<BinaryError, { readonly values: Chunked<T>; readonly next: Cursor }>
  >(
    (state, _unused, index) => {
      if (E.isLeft(state)) {
        return state;
      }
      const one = readOne(state.right.next, index);
      return E.isLeft(one)
        ? one
        : E.right({
            values: appendChunked(state.right.values, one.right.value),
            next: one.right.next,
          });
    },
    E.right({ values: { chunks: [], current: [] }, next: cursor }),
  );
  return E.isLeft(read)
    ? read
    : E.right({
        value: [...read.right.values.chunks.flat(), ...read.right.values.current],
        next: read.right.next,
      });
};

/**
 * One coded variant: a byte, looked up in the format's table for the
 * field. A code the table does not hold is an error naming the code
 * and the vocabulary, never a default variant.
 */
export const readCode = <T>(
  cursor: Cursor,
  field: string,
  byCode: readonly T[],
  expected: string,
): Read<T> => {
  const code = readU8(cursor, field);
  if (E.isLeft(code)) {
    return code;
  }
  const value = byCode[code.right.value];
  return value === undefined
    ? E.left({
        kind: 'invalid-code',
        chunk: cursor.chunk,
        field,
        offset: cursor.offset,
        code: code.right.value,
        expected,
      })
    : E.right({ value, next: code.right.next });
};

/**
 * An optional value: 0 for absent, 1 for present, anything else an
 * error naming the tag.
 */
export const readOption = <T>(
  cursor: Cursor,
  field: string,
  readValue: (cursor: Cursor) => Read<T>,
): Read<Option<T>> => {
  const tag = readU8(cursor, field);
  if (E.isLeft(tag)) {
    return tag;
  }
  if (tag.right.value === 0) {
    return E.right({ value: O.none, next: tag.right.next });
  }
  if (tag.right.value !== 1) {
    return E.left({
      kind: 'invalid-code',
      chunk: cursor.chunk,
      field,
      offset: cursor.offset,
      code: tag.right.value,
      expected: '0 for absent or 1 for present',
    });
  }
  const value = readValue(tag.right.next);
  return E.isLeft(value)
    ? value
    : E.right({ value: O.some(value.right.value), next: value.right.next });
};
