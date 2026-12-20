import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';

import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import { describe, expect, it } from 'vitest';

import type { AcousticKitAsset, AcousticKitBytes } from '../src/acoustic-kit.ts';
import { ACOUSTIC_KIT_ASSETS, acousticKitFromBytes } from '../src/acoustic-kit.ts';
import { decodeWavPcm16 } from '../src/wav.ts';

/**
 * The committed acoustic samples themselves, read from their one home
 * in the repository. The synthetic suite beside this proves the
 * contract and every refusal; this is the asset-presence test owed
 * with the binaries, so a clean clone with a missing, corrupt, or
 * quietly replaced sample fails here rather than at a listener. It
 * establishes presence, the manifest's hashes, and the contract -
 * stereo 16-bit PCM at 48000 hertz, audible - and nothing about how
 * the kit sounds, which is listening still owed.
 */

/** Unwraps a fixture that must succeed, failing the test by name. */
const unwrap = <L, R>(either: Either<L, R>): R => {
  if (E.isLeft(either)) {
    throw new Error(JSON.stringify(either.left));
  }
  return either.right;
};

/** One committed sample, read as bytes. */
const assetBytes = (asset: AcousticKitAsset): Uint8Array =>
  readFileSync(new URL(`../assets/acoustic-kit/${asset.fileName}`, import.meta.url));

/**
 * The SHA-256 each sample's manifest entry states, by file name, read
 * from the provenance document beside the binaries: a sample changed
 * without its manifest entry changing in the same change is exactly
 * the drift this catches.
 */
const manifestHashes = (): ReadonlyMap<string, string> => {
  const text = readFileSync(new URL('../assets/acoustic-kit/README.md', import.meta.url), 'utf8');
  return text
    .split('\n')
    .reduce<{ readonly file: string; readonly hashes: ReadonlyMap<string, string> }>(
      (state, line) => {
        if (line.startsWith('### `') && line.endsWith('`')) {
          return { ...state, file: line.slice(5, -1) };
        }
        if (line.startsWith('- SHA-256: `') && line.endsWith('`') && state.file !== '') {
          return {
            ...state,
            hashes: new Map([...state.hashes, [state.file, line.slice(12, -1)]]),
          };
        }
        return state;
      },
      { file: '', hashes: new Map() },
    ).hashes;
};

describe('the committed acoustic samples', () => {
  it('holds exactly the twelve stated files beside their manifest', () => {
    const files = readdirSync(new URL('../assets/acoustic-kit/', import.meta.url)).sort();
    expect(files).toEqual(
      [...ACOUSTIC_KIT_ASSETS.map((asset) => asset.fileName), 'README.md'].sort(),
    );
    expect(ACOUSTIC_KIT_ASSETS).toHaveLength(12);
  });

  it('matches the SHA-256 its manifest states for every sample', () => {
    const stated = manifestHashes();
    expect([...stated.keys()].sort()).toEqual(
      ACOUSTIC_KIT_ASSETS.map((asset) => asset.fileName).sort(),
    );
    ACOUSTIC_KIT_ASSETS.forEach((asset) => {
      const hash = createHash('sha256').update(assetBytes(asset)).digest('hex');
      expect(hash, asset.fileName).toBe(stated.get(asset.fileName));
    });
  });

  it('assembles into the kit whole: stereo, 48 kHz, audible, by the one contract', () => {
    const bytes: AcousticKitBytes = Object.fromEntries(
      ACOUSTIC_KIT_ASSETS.map((asset) => [asset.sound, assetBytes(asset)]),
    );
    const kit = acousticKitFromBytes(bytes);
    expect(E.isRight(kit)).toBe(true);
  });

  it('decodes every sample to a sounding one-shot, neither silent nor clipped', () => {
    ACOUSTIC_KIT_ASSETS.forEach((asset) => {
      const decoded = unwrap(decodeWavPcm16(assetBytes(asset)));
      expect(decoded.sampleRate, asset.fileName).toBe(48000);
      expect(decoded.channels.kind, asset.fileName).toBe('stereo');
      if (decoded.channels.kind === 'stereo') {
        const { left, right } = decoded.channels;
        expect(left.length, asset.fileName).toBe(right.length);
        // A one-shot, not a stub: every sample rings past a tenth of
        // a second, peaks audibly, and no finished file clips.
        expect(left.length, asset.fileName).toBeGreaterThan(4800);
        const peak = [...left, ...right].reduce(
          (loudest, sample) => Math.max(loudest, Math.abs(sample)),
          0,
        );
        expect(peak, asset.fileName).toBeGreaterThan(0.1);
        expect(peak, asset.fileName).toBeLessThan(1);
      }
    });
  });
});
