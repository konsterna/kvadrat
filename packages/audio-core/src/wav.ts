import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';

import type { SampleRate } from './dsp-options.js';
import { pcm16WavBytes } from './kernel.js';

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
