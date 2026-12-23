import { DRUM_SOUNDS } from '@kvadrat/domain/music';
import type { DrumSound } from '@kvadrat/domain/music';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';

import type { SampleRate } from './dsp-options.ts';
import { parseSampleRate } from './dsp-options.ts';
import type { DrumKitDefinition, DrumSoundSource } from './drums.ts';
import { drumKitFrom } from './drums.ts';
import type { WavDecodeError } from './wav.ts';
import { decodeWavPcm16, renderWavDecodeError } from './wav.ts';

/**
 * The sampled acoustic kit as data and a pure assembly: which files a
 * shell must supply, and what the bytes must be to become the kit the
 * renderer takes.
 *
 * The split is the architecture's usual one. Reading files is shell
 * work - a directory on disk for the CLI, fetched assets for the page,
 * whatever a desktop build states later - and no shell restates the
 * kit's rules. The names, the rate, the channel count, and every
 * refusal live here, once, so every surface supplies the same kit or
 * refuses it in the same words.
 *
 * The contract is strict on purpose: twelve stereo 16-bit PCM WAV
 * files at 48 kHz, each holding audible samples. The renderer could
 * resample a mono 44.1 kHz file, and for a user sample in a later
 * version it may; a bundled asset at the wrong rate is a preparation
 * mistake, and refusing it by name at load is how it is caught before
 * anyone hears a kit that is quietly not the kit that was auditioned.
 */

/** One bundled acoustic sample: the sound it plays and the file a shell reads. */
export type AcousticKitAsset = {
  readonly sound: DrumSound;
  readonly fileName: string;
};

/**
 * The twelve asset files, in the shared kit layout order, each named
 * for its sound. They stand in `packages/audio-core/assets/acoustic-kit`
 * in a checkout; the binaries are committed by the maintainer as
 * binary assets, with provenance recorded per asset, and a checkout
 * without them is a named refusal at render time, never a different
 * kit quietly. A shell states where its copy stands and reads exactly
 * these names.
 */
export const ACOUSTIC_KIT_ASSETS: readonly AcousticKitAsset[] = DRUM_SOUNDS.map((sound) => ({
  sound,
  fileName: `${sound}.wav`,
}));

/**
 * The rate the bundled samples are recorded at, in hertz: the render
 * rate of a WAV export, so an export plays them unresampled, and any
 * other render rate resamples from a stated original.
 */
export const ACOUSTIC_KIT_SAMPLE_RATE: SampleRate = (() => {
  const rate = parseSampleRate(48000);
  if (E.isLeft(rate)) {
    throw new Error('48000 was refused as a sample rate');
  }
  return rate.right;
})();

/**
 * The whole kit's level, in decibels, applied to every sample at
 * assembly: the assembled kit sounds this much louder than the files
 * state. The files carry one gain per sound for the kit's internal
 * balance (the manifest beside them lists those); this is the kit's
 * level against the electronic kit, and it is a separate number
 * because the two kits are balanced against each other, not inside
 * either.
 *
 * The number is measured, not guessed (issue #68): renders of the
 * same drums-only patterns through the CLI put the acoustic kit
 * 3.8 to 5.6 decibels below the electronic kit in RMS, and the
 * decision was +4 decibels, which closes most of the gap while the
 * loudest pattern peak (the acoustic kit at -5.0 dBFS before) stays
 * under the master limiter's ceiling. Assembled samples may exceed
 * 1.0 in float - the snare file peaks at -2.80 dBFS, so it assembles
 * near 1.15 - and that is stated rather than clipped away: what
 * bounds a finished render is the master limiter, as for any hot
 * track, and per-hit velocity only ever turns a hit down.
 */
export const ACOUSTIC_KIT_GAIN_DB = 4;

/** The kit gain as a linear multiplier: 10 raised to (ACOUSTIC_KIT_GAIN_DB / 20). */
export const ACOUSTIC_KIT_GAIN: number = 10 ** (ACOUSTIC_KIT_GAIN_DB / 20);

/** One decoded channel at the kit's stated level. */
const atKitLevel = (samples: Float32Array): Float32Array =>
  samples.map((sample) => sample * ACOUSTIC_KIT_GAIN);

/**
 * The bytes a shell supplied, by sound. Partial at the boundary,
 * because a missing file is a fact to name, not a shape to pretend
 * away; the assembled kit's record type is where a missing sound
 * becomes unrepresentable.
 */
export type AcousticKitBytes = Readonly<Partial<Record<DrumSound, Uint8Array>>>;

/**
 * Why one acoustic sample was refused, by sound and file name, so the
 * message names the file to fix. Assembly lists every refusal at
 * once: a checkout missing three samples hears about three, not one
 * per run.
 */
export type AcousticKitError =
  | { readonly kind: 'missing-sample'; readonly sound: DrumSound; readonly fileName: string }
  | {
      readonly kind: 'undecodable-sample';
      readonly sound: DrumSound;
      readonly fileName: string;
      readonly error: WavDecodeError;
    }
  | {
      readonly kind: 'wrong-sample-rate';
      readonly sound: DrumSound;
      readonly fileName: string;
      readonly stated: number;
      readonly expected: number;
    }
  | { readonly kind: 'not-stereo'; readonly sound: DrumSound; readonly fileName: string }
  | { readonly kind: 'empty-sample'; readonly sound: DrumSound; readonly fileName: string }
  | { readonly kind: 'silent-sample'; readonly sound: DrumSound; readonly fileName: string };

/** Whether a buffer holds any audible sample at all. */
const audible = (samples: Float32Array): boolean => samples.some((sample) => sample !== 0);

/** One supplied file as a kit sound, or the refusal it states. */
const sourceOf = (
  asset: AcousticKitAsset,
  bytes: Uint8Array | undefined,
): Either<AcousticKitError, DrumSoundSource> => {
  const { sound, fileName } = asset;
  if (bytes === undefined) {
    return E.left({ kind: 'missing-sample', sound, fileName });
  }
  const decoded = decodeWavPcm16(bytes);
  if (E.isLeft(decoded)) {
    return E.left({ kind: 'undecodable-sample', sound, fileName, error: decoded.left });
  }
  if (decoded.right.sampleRate !== ACOUSTIC_KIT_SAMPLE_RATE) {
    return E.left({
      kind: 'wrong-sample-rate',
      sound,
      fileName,
      stated: decoded.right.sampleRate,
      expected: ACOUSTIC_KIT_SAMPLE_RATE,
    });
  }
  if (decoded.right.channels.kind !== 'stereo') {
    return E.left({ kind: 'not-stereo', sound, fileName });
  }
  if (decoded.right.channels.left.length === 0) {
    return E.left({ kind: 'empty-sample', sound, fileName });
  }
  if (!audible(decoded.right.channels.left) && !audible(decoded.right.channels.right)) {
    return E.left({ kind: 'silent-sample', sound, fileName });
  }
  return E.right({
    kind: 'sample',
    sampleRate: decoded.right.sampleRate,
    channels: {
      kind: 'stereo',
      left: atKitLevel(decoded.right.channels.left),
      right: atKitLevel(decoded.right.channels.right),
    },
  });
};

/**
 * The acoustic kit from the bytes a shell read: all twelve stereo
 * 48 kHz samples behind the one kit type, or every refusal at once.
 * Pure, so the CLI, the page, and a test with synthetic bytes judge
 * the kit identically, and no surface needs the real assets to prove
 * its wiring.
 */
export const acousticKitFromBytes = (
  bytes: AcousticKitBytes,
): Either<readonly AcousticKitError[], DrumKitDefinition> => {
  const judged = ACOUSTIC_KIT_ASSETS.map((asset) => ({
    sound: asset.sound,
    source: sourceOf(asset, bytes[asset.sound]),
  }));
  const errors = judged.flatMap((entry) => (E.isLeft(entry.source) ? [entry.source.left] : []));
  if (errors.length > 0) {
    return E.left(errors);
  }
  return E.right(
    drumKitFrom((sound) => {
      const entry = judged.find((candidate) => candidate.sound === sound);
      if (entry === undefined || E.isLeft(entry.source)) {
        throw new Error(`A proven kit lost its ${sound}`);
      }
      return entry.source.right;
    }),
  );
};

/** One kit refusal as the sentence a shell prints, naming the file to fix. */
export const renderAcousticKitError = (error: AcousticKitError): string => {
  switch (error.kind) {
    case 'missing-sample':
      return `${error.fileName}: missing, so the acoustic kit has no ${error.sound}`;
    case 'undecodable-sample':
      return `${error.fileName}: ${renderWavDecodeError(error.error)}`;
    case 'wrong-sample-rate':
      return `${error.fileName}: recorded at ${String(error.stated)} hertz, and the bundled kit is ${String(error.expected)} - re-prepare the sample rather than resampling it quietly`;
    case 'not-stereo':
      return `${error.fileName}: mono, and the bundled kit is stereo`;
    case 'empty-sample':
      return `${error.fileName}: no frames at all`;
    case 'silent-sample':
      return `${error.fileName}: every sample is silence`;
  }
};
