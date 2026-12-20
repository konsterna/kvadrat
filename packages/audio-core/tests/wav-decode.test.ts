import * as fc from 'fast-check';
import * as E from 'fp-ts/lib/Either.js';
import { describe, expect, it } from 'vitest';

import type { WavDecodeError } from '../src/wav.ts';
import { decodeWavPcm16, encodeWavPcm16, renderWavDecodeError } from '../src/wav.ts';
import { rateOf, unwrap } from './audio-fixtures.ts';
import { fmtChunk, fmtDefaults, pcm16Data, riffFile, wavChunk, wavFile } from './wav-fixtures.ts';

/** The refusal a test states must happen, or a loud failure. */
const refusalOf = (bytes: Uint8Array): WavDecodeError => {
  const decoded = decodeWavPcm16(bytes);
  if (E.isRight(decoded)) {
    throw new Error('Expected a refusal, got decoded samples');
  }
  return decoded.left;
};

describe('WAV decoder', () => {
  it('decodes stereo 16-bit PCM, full scale and silence exact', () => {
    const decoded = unwrap(
      decodeWavPcm16(wavFile(fmtDefaults(), [-32768, 32767, 0, 16384, -16384, 8192])),
    );
    expect(decoded.sampleRate).toBe(48000);
    expect(decoded.channels.kind).toBe('stereo');
    if (decoded.channels.kind === 'stereo') {
      // Signed 16-bit over 32768: -1 is exact, the top step is one
      // step under 1, and silence is exactly zero.
      expect(Array.from(decoded.channels.left)).toEqual([-1, 0, -0.5]);
      expect(Array.from(decoded.channels.right)).toEqual([32767 / 32768, 0.5, 0.25]);
    }
  });

  it('decodes mono, an empty data chunk, and a rate that is not 48 kHz', () => {
    const mono = { ...fmtDefaults(), channels: 1, blockAlign: 2, sampleRate: 44100 };
    const decoded = unwrap(decodeWavPcm16(wavFile(mono, [16384, -32768])));
    expect(decoded.sampleRate).toBe(44100);
    expect(decoded.channels.kind).toBe('mono');
    if (decoded.channels.kind === 'mono') {
      expect(Array.from(decoded.channels.samples)).toEqual([0.5, -1]);
    }
    const empty = unwrap(decodeWavPcm16(wavFile(fmtDefaults(), [])));
    expect(empty.channels.kind === 'stereo' && empty.channels.left.length).toBe(0);
  });

  it('skips unknown chunks, odd sizes and their pad included, wherever they stand', () => {
    const bytes = riffFile([
      wavChunk('JUNK', new Uint8Array([1, 2, 3])),
      fmtChunk({ ...fmtDefaults(), extraBytes: 2 }),
      wavChunk('LIST', new Uint8Array(10)),
      wavChunk('data', pcm16Data([16384, -16384])),
      wavChunk('cue ', new Uint8Array(4)),
    ]);
    const decoded = unwrap(decodeWavPcm16(bytes));
    expect(decoded.channels.kind).toBe('stereo');
    if (decoded.channels.kind === 'stereo') {
      expect(Array.from(decoded.channels.left)).toEqual([0.5]);
      expect(Array.from(decoded.channels.right)).toEqual([-0.5]);
    }
  });

  it('decodes bytes standing at an offset in a larger buffer, as a file read gives', () => {
    const whole = wavFile(fmtDefaults(), [16384, -16384]);
    const padded = new Uint8Array(13 + whole.length);
    padded.set(whole, 13);
    const decoded = unwrap(decodeWavPcm16(padded.subarray(13)));
    expect(decoded.channels.kind).toBe('stereo');
    if (decoded.channels.kind === 'stereo') {
      expect(Array.from(decoded.channels.left)).toEqual([0.5]);
    }
  });

  it('refuses what is not a WAV, by name', () => {
    expect(refusalOf(new Uint8Array(0))).toEqual({ kind: 'too-short', bytes: 0 });
    expect(refusalOf(new Uint8Array(11))).toEqual({ kind: 'too-short', bytes: 11 });
    expect(refusalOf(riffFile([], { riffTag: 'RIFX' }))).toEqual({ kind: 'not-riff' });
    expect(refusalOf(riffFile([], { waveTag: 'AVI ' }))).toEqual({ kind: 'not-wave' });
    expect(refusalOf(riffFile([], { riffSize: 2 }))).toEqual({
      kind: 'invalid-riff-size',
      stated: 2,
    });
    const whole = wavFile(fmtDefaults(), [1, 2]);
    expect(refusalOf(riffFile([], { riffSize: 400 }))).toEqual({
      kind: 'truncated-riff',
      declaredBytes: 408,
      availableBytes: 12,
    });
    expect(whole.length).toBeGreaterThan(12);
  });

  it('refuses truncated and duplicated structure, with the counts', () => {
    // A data chunk stating more bytes than the RIFF holds.
    const lying = wavChunk('data', pcm16Data([1, 2]));
    new DataView(lying.buffer).setUint32(4, 1000, true);
    expect(refusalOf(riffFile([fmtChunk(fmtDefaults()), lying]))).toEqual({
      kind: 'truncated-chunk',
      chunk: 'data',
      declaredBytes: 1000,
      availableBytes: 4,
    });
    // Seven bytes where a chunk header needs eight.
    expect(refusalOf(riffFile([new Uint8Array(7)]))).toEqual({
      kind: 'truncated-chunk-header',
      remainingBytes: 7,
    });
    expect(refusalOf(riffFile([fmtChunk(fmtDefaults()), fmtChunk(fmtDefaults())]))).toEqual({
      kind: 'duplicate-chunk',
      chunk: 'fmt ',
    });
    const data = wavChunk('data', pcm16Data([1, 2]));
    expect(refusalOf(riffFile([fmtChunk(fmtDefaults()), data, data]))).toEqual({
      kind: 'duplicate-chunk',
      chunk: 'data',
    });
    expect(refusalOf(riffFile([]))).toEqual({ kind: 'missing-chunk', chunk: 'fmt ' });
    expect(refusalOf(riffFile([fmtChunk(fmtDefaults())]))).toEqual({
      kind: 'missing-chunk',
      chunk: 'data',
    });
    // Hostile chunk counts are refused, not walked forever.
    const many = riffFile(
      Array.from({ length: 300 }, () => wavChunk('JUNK', new Uint8Array(0))),
    );
    expect(refusalOf(many).kind).toBe('too-many-chunks');
  });

  it('refuses every format it does not decode, stating what was found', () => {
    const data = wavChunk('data', pcm16Data([1, 2]));
    expect(refusalOf(riffFile([wavChunk('fmt ', new Uint8Array(10)), data]))).toEqual({
      kind: 'fmt-too-short',
      bytes: 10,
    });
    expect(
      refusalOf(wavFile({ ...fmtDefaults(), formatCode: 3 }, [1, 2])),
    ).toEqual({ kind: 'unsupported-format', formatCode: 3 });
    expect(
      refusalOf(wavFile({ ...fmtDefaults(), formatCode: 0xfffe }, [1, 2])),
    ).toEqual({ kind: 'unsupported-format', formatCode: 0xfffe });
    expect(refusalOf(wavFile({ ...fmtDefaults(), channels: 6, blockAlign: 12 }, [1]))).toEqual({
      kind: 'unsupported-channels',
      channels: 6,
    });
    expect(refusalOf(wavFile({ ...fmtDefaults(), channels: 0, blockAlign: 0 }, []))).toEqual({
      kind: 'unsupported-channels',
      channels: 0,
    });
    expect(refusalOf(wavFile({ ...fmtDefaults(), sampleRate: 0 }, [1, 2]))).toEqual({
      kind: 'invalid-sample-rate',
      value: 0,
    });
    expect(refusalOf(wavFile({ ...fmtDefaults(), sampleRate: 384000 }, [1, 2]))).toEqual({
      kind: 'invalid-sample-rate',
      value: 384000,
    });
    expect(
      refusalOf(wavFile({ ...fmtDefaults(), bitsPerSample: 24, blockAlign: 6 }, [1, 2])),
    ).toEqual({ kind: 'unsupported-bit-depth', bits: 24 });
    expect(refusalOf(wavFile({ ...fmtDefaults(), blockAlign: 2 }, [1, 2]))).toEqual({
      kind: 'inconsistent-block-align',
      stated: 2,
      expected: 4,
    });
    // Three data bytes are not a whole stereo frame.
    expect(
      refusalOf(riffFile([fmtChunk(fmtDefaults()), wavChunk('data', new Uint8Array(3))])),
    ).toEqual({ kind: 'partial-frame', dataBytes: 3, blockAlign: 4 });
  });

  it('renders every refusal as a sentence a person can act on', () => {
    const errors: readonly WavDecodeError[] = [
      { kind: 'too-short', bytes: 3 },
      { kind: 'not-riff' },
      { kind: 'not-wave' },
      { kind: 'invalid-riff-size', stated: 2 },
      { kind: 'truncated-riff', declaredBytes: 408, availableBytes: 12 },
      { kind: 'truncated-chunk-header', remainingBytes: 7 },
      { kind: 'truncated-chunk', chunk: 'data', declaredBytes: 1000, availableBytes: 4 },
      { kind: 'too-many-chunks', limit: 256 },
      { kind: 'duplicate-chunk', chunk: 'data' },
      { kind: 'missing-chunk', chunk: 'fmt ' },
      { kind: 'fmt-too-short', bytes: 10 },
      { kind: 'unsupported-format', formatCode: 3 },
      { kind: 'unsupported-channels', channels: 6 },
      { kind: 'invalid-sample-rate', value: 0 },
      { kind: 'unsupported-bit-depth', bits: 24 },
      { kind: 'inconsistent-block-align', stated: 2, expected: 4 },
      { kind: 'partial-frame', dataBytes: 3, blockAlign: 4 },
    ];
    errors.forEach((error) => {
      expect(renderWavDecodeError(error).length, error.kind).toBeGreaterThan(10);
    });
    expect(renderWavDecodeError({ kind: 'unsupported-bit-depth', bits: 24 })).toContain('24');
    expect(renderWavDecodeError({ kind: 'unsupported-bit-depth', bits: 24 })).toContain(
      '16-bit',
    );
  });

  it('never throws on arbitrary bytes, and anything it accepts is bounded', async () => {
    await fc.assert(
      fc.property(
        fc.oneof(
          fc.uint8Array({ maxLength: 512 }),
          // Near-miss files: a true header over arbitrary chunks, which
          // is where bounds bugs live; pure noise almost never gets
          // past the tags.
          fc.uint8Array({ maxLength: 256 }).map((rest) => riffFile([rest])),
          fc
            .uint8Array({ maxLength: 128 })
            .map((rest) => riffFile([fmtChunk(fmtDefaults()), rest])),
        ),
        (bytes) => {
          const decoded = decodeWavPcm16(bytes);
          if (E.isRight(decoded)) {
            const channels =
              decoded.right.channels.kind === 'mono'
                ? [decoded.right.channels.samples]
                : [decoded.right.channels.left, decoded.right.channels.right];
            channels.forEach((samples) => {
              samples.forEach((sample) => {
                expect(Number.isFinite(sample)).toBe(true);
                expect(Math.abs(sample)).toBeLessThanOrEqual(1);
              });
            });
            if (decoded.right.channels.kind === 'stereo') {
              expect(decoded.right.channels.left.length).toBe(
                decoded.right.channels.right.length,
              );
            }
          }
        },
      ),
      { seed: 20261220, numRuns: 500 },
    );
  }, 30_000);

  it('round-trips the encoder within one 16-bit step, at stated rates', async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom(22050, 44100, 48000),
        fc.array(
          fc.tuple(
            fc.double({ min: -1, max: 1, noNaN: true }),
            fc.double({ min: -1, max: 1, noNaN: true }),
          ),
          { maxLength: 200 },
        ),
        (hertz, frames) => {
          const encoded = unwrap(
            encodeWavPcm16({
              sampleRate: rateOf(hertz),
              left: Float32Array.from(frames.map(([left]) => left)),
              right: Float32Array.from(frames.map(([, right]) => right)),
            }),
          );
          const decoded = unwrap(decodeWavPcm16(encoded));
          expect(decoded.sampleRate).toBe(hertz);
          expect(decoded.channels.kind).toBe('stereo');
          if (decoded.channels.kind === 'stereo') {
            const channels = decoded.channels;
            expect(channels.left.length).toBe(frames.length);
            frames.forEach(([left, right], index) => {
              // The encoder quantizes over 32767, the decoder divides
              // by 32768, and the samples pass through Float32: one
              // 16-bit step and the scale difference together.
              expect(Math.abs((channels.left[index] ?? 2) - left)).toBeLessThanOrEqual(
                2 / 32768,
              );
              expect(Math.abs((channels.right[index] ?? 2) - right)).toBeLessThanOrEqual(
                2 / 32768,
              );
            });
          }
        },
      ),
      { seed: 20261220, numRuns: 200 },
    );
  }, 30_000);
});
