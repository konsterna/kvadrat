import * as O from 'fp-ts/lib/Option.js';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { crc32, decodeWtf8, encodeWtf8 } from '../src/binary-bytes.ts';

/**
 * The byte-level primitives of `docs/binary-format.md`: CRC-32 against
 * published check values, and WTF-8 against stated byte sequences.
 * The vectors here are written from the standards, not captured from
 * the implementation, so a table or shift error cannot agree with
 * itself.
 */

/** The ASCII bytes of a string a test states as text. */
const ascii = (text: string): Uint8Array => new TextEncoder().encode(text);

describe('crc32 (CRC-32/ISO-HDLC, the PNG and zlib CRC)', () => {
  it('matches the published check values', () => {
    expect(crc32(new Uint8Array(0))).toBe(0x00000000);
    expect(crc32(ascii('123456789'))).toBe(0xcbf43926);
    expect(crc32(ascii('abc'))).toBe(0x352441c2);
    expect(crc32(ascii('The quick brown fox jumps over the lazy dog'))).toBe(0x414fa339);
    expect(crc32(Uint8Array.from([0x00]))).toBe(0xd202ef8d);
    expect(crc32(Uint8Array.from([0xff]))).toBe(0xff000000);
  });

  it('detects every single-bit change in a stated message', () => {
    const message = ascii('kvadrat chunk bytes');
    const original = crc32(message);
    const changed = Array.from(message).flatMap((byte, index) =>
      Array.from({ length: 8 }, (_unused, bit) => {
        const copy = Uint8Array.from(message);
        copy[index] = byte ^ (1 << bit);
        return crc32(copy);
      }),
    );
    expect(changed.every((value) => value !== original)).toBe(true);
  });
});

describe('WTF-8 strings', () => {
  it('encodes well-formed Unicode as ordinary UTF-8', () => {
    expect(encodeWtf8('')).toEqual([]);
    expect(encodeWtf8('lead')).toEqual([0x6c, 0x65, 0x61, 0x64]);
    // U+00E9, U+20AC, and U+1F600: two, three, and four bytes.
    expect(encodeWtf8('\u00e9')).toEqual([0xc3, 0xa9]);
    expect(encodeWtf8('\u20ac')).toEqual([0xe2, 0x82, 0xac]);
    expect(encodeWtf8('\u{1f600}')).toEqual([0xf0, 0x9f, 0x98, 0x80]);
    expect(encodeWtf8('\u0000')).toEqual([0x00]);
  });

  it('encodes an unpaired surrogate in three bytes, which UTF-8 cannot', () => {
    // A JSON title can state "\ud800", so the domain can hold it and
    // the canonical file must carry it exactly rather than as U+FFFD.
    expect(encodeWtf8('\ud800')).toEqual([0xed, 0xa0, 0x80]);
    expect(encodeWtf8('\udfff')).toEqual([0xed, 0xbf, 0xbf]);
    expect(decodeWtf8(Uint8Array.from([0xed, 0xa0, 0x80]))).toEqual(O.some('\ud800'));
  });

  it('round-trips any string, unpaired surrogates included', async () => {
    await fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 0xffff }), { maxLength: 40 }),
        (codeUnits) => {
          const text = String.fromCharCode(...codeUnits);
          expect(decodeWtf8(Uint8Array.from(encodeWtf8(text)))).toEqual(O.some(text));
        },
      ),
      { seed: 20261220, numRuns: 300 },
    );
  }, 30_000);

  it('refuses overlong forms, stray continuations, and values past Unicode', () => {
    const refused: readonly (readonly number[])[] = [
      [0xc0, 0x80], // overlong U+0000
      [0xc1, 0xbf], // overlong U+007F
      [0xe0, 0x80, 0x80], // overlong, three bytes
      [0xe0, 0x9f, 0xbf], // U+07FF in three bytes
      [0xf0, 0x80, 0x80, 0x80], // overlong, four bytes
      [0xf0, 0x8f, 0xbf, 0xbf], // U+FFFF in four bytes
      [0xf4, 0x90, 0x80, 0x80], // U+110000, past Unicode
      [0xf5, 0x80, 0x80, 0x80], // a lead byte UTF-8 never uses
      [0xfe],
      [0xff],
      [0x80], // a continuation with no lead
      [0x61, 0x80],
      [0xc3], // truncated
      [0xe2, 0x82],
      [0xf0, 0x9f, 0x98],
      [0xc3, 0x28], // a lead followed by ASCII
      [0xe2, 0x28, 0xac],
    ];
    refused.forEach((bytes) => {
      expect(decodeWtf8(Uint8Array.from(bytes))).toEqual(O.none);
    });
  });

  it('refuses a surrogate pair spelled as two three-byte sequences', () => {
    // U+10000 is f0 90 80 80. The pair D800 DC00 spelled separately
    // would give one string two byte spellings, so it is not WTF-8.
    expect(decodeWtf8(Uint8Array.from([0xed, 0xa0, 0x80, 0xed, 0xb0, 0x80]))).toEqual(O.none);
    expect(decodeWtf8(Uint8Array.from([0xf0, 0x90, 0x80, 0x80]))).toEqual(O.some('\u{10000}'));
    // A low surrogate before a high one is two unpaired surrogates.
    expect(decodeWtf8(Uint8Array.from([0xed, 0xb0, 0x80, 0xed, 0xa0, 0x80]))).toEqual(
      O.some('\udc00\ud800'),
    );
  });

  it('never throws on arbitrary bytes, and what it accepts re-encodes identically', async () => {
    await fc.assert(
      fc.property(fc.uint8Array({ maxLength: 48 }), (bytes) => {
        const decoded = decodeWtf8(bytes);
        if (O.isSome(decoded)) {
          expect(encodeWtf8(decoded.value)).toEqual(Array.from(bytes));
        }
      }),
      { seed: 20261220, numRuns: 500 },
    );
  }, 30_000);
});
