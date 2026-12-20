import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';

import type { SampleRate } from './dsp-options.ts';
import { parseSampleRate } from './dsp-options.ts';
import { pcm16Channel, pcm16WavBytes } from './kernel.ts';

/**
 * Stereo samples to encode: a rate and two channels of one length,
 * which is what a render states. A `RenderedAudio` satisfies this
 * as it stands.
 */
export type WavInput = {
  readonly sampleRate: SampleRate;
  readonly left: Float32Array;
  readonly right: Float32Array;
};

/**
 * Why a WAV was refused: channels of different lengths are not a
 * stereo signal, and truncating one quietly would hide the bug that
 * made them.
 */
export type WavError = {
  readonly kind: 'channel-length-mismatch';
  readonly left: number;
  readonly right: number;
};

/**
 * Encodes stereo samples as a 16-bit PCM WAV file: the canonical
 * 44-byte header, interleaved little-endian samples, clamped and
 * quantized symmetrically so the file's samples are the render's
 * samples at 16 bits and silence is exactly zero. Pure bytes out;
 * writing or downloading them is a shell's work. The limiter and the
 * tail were the render's decisions, already in the samples.
 */
export const encodeWavPcm16 = (input: WavInput): Either<WavError, Uint8Array> =>
  input.left.length === input.right.length
    ? E.right(pcm16WavBytes(input.left, input.right, input.sampleRate))
    : E.left({
        kind: 'channel-length-mismatch',
        left: input.left.length,
        right: input.right.length,
      });

/**
 * Decoded WAV channels, mono or stereo, samples from -1 to 1. The
 * same shape a drum kit sound states, so a decoded sample slots into
 * a kit without conversion, and no other channel count is
 * representable because nothing in Kvadrat plays one.
 */
export type WavChannels =
  | { readonly kind: 'mono'; readonly samples: Float32Array }
  | { readonly kind: 'stereo'; readonly left: Float32Array; readonly right: Float32Array };

/** A decoded WAV: the rate it was recorded at, in hertz, and its channels. */
export type DecodedWav = {
  readonly sampleRate: SampleRate;
  readonly channels: WavChannels;
};

/**
 * Why WAV bytes were refused, as data, every count stated. The decoder
 * takes untrusted bytes - a bundled asset today, a user sample in a
 * later version - so hostile structure is a named refusal here, never
 * a throw, a hang, or samples read past the end. What it decodes is
 * stated plainly: RIFF/WAVE, PCM format code 1, 16 bits, one or two
 * channels, a legal sample rate. Float, 24-bit, extensible, and
 * surround files are refused by name rather than decoded wrong; a
 * shell that wants them converts before the core, or a later slice
 * widens this parser with its own propositions.
 */
export type WavDecodeError =
  | { readonly kind: 'too-short'; readonly bytes: number }
  | { readonly kind: 'not-riff' }
  | { readonly kind: 'not-wave' }
  | { readonly kind: 'invalid-riff-size'; readonly stated: number }
  | {
      readonly kind: 'truncated-riff';
      readonly declaredBytes: number;
      readonly availableBytes: number;
    }
  | { readonly kind: 'truncated-chunk-header'; readonly remainingBytes: number }
  | {
      readonly kind: 'truncated-chunk';
      readonly chunk: string;
      readonly declaredBytes: number;
      readonly availableBytes: number;
    }
  | { readonly kind: 'too-many-chunks'; readonly limit: number }
  | { readonly kind: 'duplicate-chunk'; readonly chunk: 'fmt ' | 'data' }
  | { readonly kind: 'missing-chunk'; readonly chunk: 'fmt ' | 'data' }
  | { readonly kind: 'fmt-too-short'; readonly bytes: number }
  | { readonly kind: 'unsupported-format'; readonly formatCode: number }
  | { readonly kind: 'unsupported-channels'; readonly channels: number }
  | { readonly kind: 'invalid-sample-rate'; readonly value: number }
  | { readonly kind: 'unsupported-bit-depth'; readonly bits: number }
  | {
      readonly kind: 'inconsistent-block-align';
      readonly stated: number;
      readonly expected: number;
    }
  | { readonly kind: 'partial-frame'; readonly dataBytes: number; readonly blockAlign: number };

/**
 * The most chunks a WAV may state. Real writers state a handful; the
 * limit is what keeps a hostile file of millions of empty chunks a
 * named refusal instead of a long walk, and it bounds the recursion.
 */
export const MAX_WAV_CHUNKS = 256;

/** One chunk found in the RIFF: its tag, and where its body stands. */
type FoundChunk = {
  readonly tag: string;
  readonly offset: number;
  readonly bytes: number;
};

/**
 * A four-byte tag as text, bytes outside printable ASCII stated as
 * `?`, so an error message never carries whatever a hostile file
 * wrote where a tag belongs.
 */
const tagAt = (bytes: Uint8Array, offset: number): string =>
  Array.from({ length: 4 }, (_, index) => bytes[offset + index] ?? 0)
    .map((byte) => (byte >= 0x20 && byte <= 0x7e ? String.fromCharCode(byte) : '?'))
    .join('');

/**
 * The chunks inside a proven RIFF, walked by their stated sizes with
 * the odd-size pad, every bound judged before it is trusted. A chunk
 * whose body ends exactly at the RIFF end needs no pad, as some
 * writers state it; anything past the end is truncated, by name.
 */
const chunksOf = (
  bytes: Uint8Array,
  view: DataView,
  riffEnd: number,
  offset: number,
  found: readonly FoundChunk[],
): Either<WavDecodeError, readonly FoundChunk[]> => {
  if (offset === riffEnd) {
    return E.right(found);
  }
  if (riffEnd - offset < 8) {
    return E.left({ kind: 'truncated-chunk-header', remainingBytes: riffEnd - offset });
  }
  if (found.length >= MAX_WAV_CHUNKS) {
    return E.left({ kind: 'too-many-chunks', limit: MAX_WAV_CHUNKS });
  }
  const tag = tagAt(bytes, offset);
  const size = view.getUint32(offset + 4, true);
  const body = offset + 8;
  if (size > riffEnd - body) {
    return E.left({
      kind: 'truncated-chunk',
      chunk: tag,
      declaredBytes: size,
      availableBytes: riffEnd - body,
    });
  }
  const end = body + size;
  const next = Math.min(riffEnd, end + (size % 2));
  return chunksOf(bytes, view, riffEnd, next, [...found, { tag, offset: body, bytes: size }]);
};

/** The one chunk of a tag the decoder needs: present once, or refused by name. */
const onlyChunk = (
  chunks: readonly FoundChunk[],
  tag: 'fmt ' | 'data',
): Either<WavDecodeError, FoundChunk> => {
  const stated = chunks.filter((chunk) => chunk.tag === tag);
  const first = stated[0];
  if (first === undefined) {
    return E.left({ kind: 'missing-chunk', chunk: tag });
  }
  return stated.length === 1 ? E.right(first) : E.left({ kind: 'duplicate-chunk', chunk: tag });
};

/** What a proven `fmt ` chunk states, in the core's own types. */
type WavFormat = {
  readonly channels: 1 | 2;
  readonly sampleRate: SampleRate;
  readonly blockAlign: number;
};

/**
 * A `fmt ` body as a format this decoder plays, or the first thing
 * about it that it does not. Extra bytes past the sixteen are a
 * writer's business and skipped; the byte rate is not consulted,
 * because the rate and the block align already state everything and
 * a wrong byte rate changes no sample.
 */
const formatOf = (view: DataView, chunk: FoundChunk): Either<WavDecodeError, WavFormat> => {
  if (chunk.bytes < 16) {
    return E.left({ kind: 'fmt-too-short', bytes: chunk.bytes });
  }
  const formatCode = view.getUint16(chunk.offset, true);
  if (formatCode !== 1) {
    return E.left({ kind: 'unsupported-format', formatCode });
  }
  const channels = view.getUint16(chunk.offset + 2, true);
  if (channels !== 1 && channels !== 2) {
    return E.left({ kind: 'unsupported-channels', channels });
  }
  const statedRate = view.getUint32(chunk.offset + 4, true);
  const sampleRate = parseSampleRate(statedRate);
  if (E.isLeft(sampleRate)) {
    return E.left({ kind: 'invalid-sample-rate', value: statedRate });
  }
  const bits = view.getUint16(chunk.offset + 14, true);
  if (bits !== 16) {
    return E.left({ kind: 'unsupported-bit-depth', bits });
  }
  const blockAlign = view.getUint16(chunk.offset + 12, true);
  if (blockAlign !== channels * 2) {
    return E.left({
      kind: 'inconsistent-block-align',
      stated: blockAlign,
      expected: channels * 2,
    });
  }
  return E.right({ channels, sampleRate: sampleRate.right, blockAlign });
};

/**
 * Decodes 16-bit PCM WAV bytes to samples, pure: bytes in, samples or
 * a named refusal out, no file system and no throw on any input. The
 * shell reads the file; this is the parse at the boundary, beside the
 * encoder so the two halves of the format cannot drift. Unknown
 * chunks are skipped by length wherever they stand, `fmt ` and `data`
 * must each stand once, trailing bytes past the stated RIFF are not
 * this file's business, and the sample allocation is proportional to
 * bytes already in memory, so no stated size can ask for more than
 * the file holds. Silence is exactly zero and -32768 is exactly -1.
 */
export const decodeWavPcm16 = (bytes: Uint8Array): Either<WavDecodeError, DecodedWav> => {
  if (bytes.length < 12) {
    return E.left({ kind: 'too-short', bytes: bytes.length });
  }
  if (tagAt(bytes, 0) !== 'RIFF') {
    return E.left({ kind: 'not-riff' });
  }
  if (tagAt(bytes, 8) !== 'WAVE') {
    return E.left({ kind: 'not-wave' });
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const riffSize = view.getUint32(4, true);
  if (riffSize < 4) {
    return E.left({ kind: 'invalid-riff-size', stated: riffSize });
  }
  if (8 + riffSize > bytes.length) {
    return E.left({
      kind: 'truncated-riff',
      declaredBytes: 8 + riffSize,
      availableBytes: bytes.length,
    });
  }
  const chunks = chunksOf(bytes, view, 8 + riffSize, 12, []);
  if (E.isLeft(chunks)) {
    return chunks;
  }
  const fmt = onlyChunk(chunks.right, 'fmt ');
  if (E.isLeft(fmt)) {
    return fmt;
  }
  const data = onlyChunk(chunks.right, 'data');
  if (E.isLeft(data)) {
    return data;
  }
  const format = formatOf(view, fmt.right);
  if (E.isLeft(format)) {
    return format;
  }
  if (data.right.bytes % format.right.blockAlign !== 0) {
    return E.left({
      kind: 'partial-frame',
      dataBytes: data.right.bytes,
      blockAlign: format.right.blockAlign,
    });
  }
  const frames = data.right.bytes / format.right.blockAlign;
  /** One proven channel of the data chunk. */
  const channel = (which: number): Float32Array =>
    pcm16Channel(bytes, data.right.offset, frames, format.right.channels, which);
  return E.right({
    sampleRate: format.right.sampleRate,
    channels:
      format.right.channels === 1
        ? { kind: 'mono', samples: channel(0) }
        : { kind: 'stereo', left: channel(0), right: channel(1) },
  });
};

/**
 * One decoder refusal as the sentence a shell prints: what was found,
 * and what this decoder plays, so the fix (convert the file) is in
 * the message rather than in a search.
 */
export const renderWavDecodeError = (error: WavDecodeError): string => {
  switch (error.kind) {
    case 'too-short':
      return `only ${String(error.bytes)} bytes, too short to be a WAV file`;
    case 'not-riff':
      return 'not a RIFF file';
    case 'not-wave':
      return 'a RIFF file, but not WAVE audio';
    case 'invalid-riff-size':
      return `the RIFF size states ${String(error.stated)} bytes, less than the WAVE tag itself`;
    case 'truncated-riff':
      return `truncated: the RIFF states ${String(error.declaredBytes)} bytes and the file holds ${String(error.availableBytes)}`;
    case 'truncated-chunk-header':
      return `truncated: ${String(error.remainingBytes)} bytes stand where a chunk header needs 8`;
    case 'truncated-chunk':
      return `truncated: chunk "${error.chunk}" states ${String(error.declaredBytes)} bytes and ${String(error.availableBytes)} stand`;
    case 'too-many-chunks':
      return `more than ${String(error.limit)} chunks, which no WAV writer states`;
    case 'duplicate-chunk':
      return `chunk "${error.chunk}" stands twice`;
    case 'missing-chunk':
      return `no "${error.chunk}" chunk`;
    case 'fmt-too-short':
      return `the "fmt " chunk holds ${String(error.bytes)} bytes, less than the 16 a format needs`;
    case 'unsupported-format':
      return `WAV format code ${String(error.formatCode)}; Kvadrat decodes PCM (code 1) - convert the file to 16-bit PCM`;
    case 'unsupported-channels':
      return `${String(error.channels)} channels; Kvadrat decodes mono or stereo`;
    case 'invalid-sample-rate':
      return `a sample rate of ${String(error.value)} hertz, outside 8000 to 192000`;
    case 'unsupported-bit-depth':
      return `${String(error.bits)}-bit samples; Kvadrat decodes 16-bit PCM - convert the file`;
    case 'inconsistent-block-align':
      return `a block align of ${String(error.stated)} bytes where the format states ${String(error.expected)}`;
    case 'partial-frame':
      return `${String(error.dataBytes)} data bytes, not a whole number of ${String(error.blockAlign)}-byte frames`;
  }
};
