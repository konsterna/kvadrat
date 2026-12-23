import { DRUM_SOUNDS } from '@kvadrat/domain/music';
import type { DrumSound } from '@kvadrat/domain/music';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import type { AcousticKitBytes } from '../src/acoustic-kit.ts';
import {
  ACOUSTIC_KIT_ASSETS,
  ACOUSTIC_KIT_GAIN,
  ACOUSTIC_KIT_GAIN_DB,
  ACOUSTIC_KIT_SAMPLE_RATE,
  acousticKitFromBytes,
  renderAcousticKitError,
} from '../src/acoustic-kit.ts';
import { defaultRenderOptions, renderProject } from '../src/render.ts';
import { fixtureDefaults, peak, rateOf, songOf, unwrap } from './audio-fixtures.ts';
import { fmtDefaults, wavFile } from './wav-fixtures.ts';

/**
 * One synthetic kit sample: a short decaying burst, louder on the left,
 * so stereo is stated rather than two copies of one channel. The real
 * assets are never read here.
 */
const burst = (frames: number): Uint8Array =>
  wavFile(
    fmtDefaults(),
    Array.from({ length: frames }, (_, index) => {
      const level = Math.round(24000 * Math.exp(-index / 400));
      return [index % 2 === 0 ? level : -level, Math.round(level / 2)];
    }).flat(),
  );

/** All twelve sounds as synthetic bytes, each a different length. */
const wholeKit = (): AcousticKitBytes =>
  Object.fromEntries(
    DRUM_SOUNDS.map((sound, index) => [sound, burst(2400 + index * 480)]),
  );

describe('acoustic kit assets as data', () => {
  it('names exactly the twelve sounds, one .wav file each, in layout order', () => {
    expect(ACOUSTIC_KIT_ASSETS.map((asset) => asset.sound)).toEqual([...DRUM_SOUNDS]);
    expect(ACOUSTIC_KIT_ASSETS.map((asset) => asset.fileName)).toEqual([
      'kick.wav',
      'snare.wav',
      'clap.wav',
      'rim.wav',
      'hat.wav',
      'open-hat.wav',
      'tom-high.wav',
      'tom-mid.wav',
      'tom-low.wav',
      'crash.wav',
      'ride.wav',
      'shaker.wav',
    ]);
    expect(ACOUSTIC_KIT_SAMPLE_RATE).toBe(48000);
  });
});

describe('acoustic kit assembly', () => {
  it('assembles twelve stereo samples into the kit the renderer takes', () => {
    const kit = unwrap(acousticKitFromBytes(wholeKit()));
    DRUM_SOUNDS.forEach((sound, index) => {
      const source = kit.sounds[sound];
      expect(source.kind, sound).toBe('sample');
      if (source.kind === 'sample') {
        expect(source.sampleRate).toBe(48000);
        expect(source.channels.kind).toBe('stereo');
        if (source.channels.kind === 'stereo') {
          expect(source.channels.left.length).toBe(2400 + index * 480);
          // The fixture burst peaks at 24000/32768 in the file; the
          // assembled kit states it at the kit gain, exactly. This pin
          // moved when the kit level was decided (issue #68).
          expect(peak(source.channels.left)).toBeCloseTo((24000 / 32768) * ACOUSTIC_KIT_GAIN, 6);
        }
      }
    });
  });

  it('states the whole kit 4 decibels louder than the files, and nothing else about them', () => {
    expect(ACOUSTIC_KIT_GAIN_DB).toBe(4);
    expect(ACOUSTIC_KIT_GAIN).toBeCloseTo(1.5848931924611136, 12);
    const kit = unwrap(acousticKitFromBytes(wholeKit()));
    const kick = kit.sounds.kick;
    expect(kick.kind).toBe('sample');
    if (kick.kind === 'sample' && kick.channels.kind === 'stereo') {
      // The file's first frame is 24000 on the left and 12000 on the
      // right; the assembled kit holds both, scaled by the kit gain.
      expect(kick.channels.left[0]).toBeCloseTo((24000 / 32768) * ACOUSTIC_KIT_GAIN, 6);
      expect(kick.channels.right[0]).toBeCloseTo((12000 / 32768) * ACOUSTIC_KIT_GAIN, 6);
      expect(kick.sampleRate).toBe(48000);
    }
  });

  it('renders a song that sounds the acoustic kit, bounded and deterministic', () => {
    const kit = unwrap(acousticKitFromBytes(wholeKit()));
    const song = songOf({
      ...fixtureDefaults(),
      kit: 'acoustic',
      hits: [
        ['kick', 0, 127],
        ['snare', 480, 110],
        ['crash', 960, 127],
        ['shaker', 1440, 70],
      ],
    });
    const options = {
      ...defaultRenderOptions(rateOf(48000)),
      kits: { acoustic: O.some(kit), electronic: defaultRenderOptions(rateOf(48000)).kits.electronic },
    };
    const rendered = unwrap(renderProject(song, options));
    const again = unwrap(renderProject(song, options));
    expect(peak(rendered.left)).toBeGreaterThan(0.05);
    expect(peak(rendered.left)).toBeLessThanOrEqual(1);
    expect(peak(rendered.right)).toBeLessThanOrEqual(1);
    expect(Array.from(rendered.left)).toEqual(Array.from(again.left));
    // The same song at another rate still sounds: samples resample.
    const slower = unwrap(
      renderProject(song, { ...options, sampleRate: rateOf(44100) }),
    );
    expect(peak(slower.left)).toBeGreaterThan(0.05);
    // And without the kit supplied it is still refused by name.
    expect(renderProject(song, defaultRenderOptions(rateOf(48000)))).toEqual(
      E.left({ kind: 'drum-kit-not-supplied', kit: 'acoustic' }),
    );
  });

  it('lists every missing sound at once, by sound and file name', () => {
    const partial: AcousticKitBytes = { kick: burst(480) };
    const assembled = acousticKitFromBytes(partial);
    expect(E.isLeft(assembled)).toBe(true);
    if (E.isLeft(assembled)) {
      expect(assembled.left).toHaveLength(11);
      expect(assembled.left[0]).toEqual({
        kind: 'missing-sample',
        sound: 'snare',
        fileName: 'snare.wav',
      });
      expect(assembled.left.map((error) => error.sound)).not.toContain('kick');
    }
  });

  it('refuses a wrong rate, mono, empty, silent, and undecodable sample, each by name', () => {
    /** The whole kit with one sound replaced. */
    const withSound = (sound: DrumSound, bytes: Uint8Array): AcousticKitBytes => ({
      ...wholeKit(),
      [sound]: bytes,
    });
    /** The one refusal a replaced sound states. */
    const onlyError = (bytes: AcousticKitBytes) => {
      const assembled = acousticKitFromBytes(bytes);
      if (E.isRight(assembled) || assembled.left.length !== 1) {
        throw new Error(`Expected one refusal, got ${JSON.stringify(assembled)}`);
      }
      return assembled.left[0];
    };
    expect(
      onlyError(
        withSound('kick', wavFile({ ...fmtDefaults(), sampleRate: 44100 }, [1000, 1000])),
      ),
    ).toEqual({
      kind: 'wrong-sample-rate',
      sound: 'kick',
      fileName: 'kick.wav',
      stated: 44100,
      expected: 48000,
    });
    expect(
      onlyError(
        withSound(
          'hat',
          wavFile({ ...fmtDefaults(), channels: 1, blockAlign: 2 }, [1000, -1000]),
        ),
      ),
    ).toEqual({ kind: 'not-stereo', sound: 'hat', fileName: 'hat.wav' });
    expect(onlyError(withSound('rim', wavFile(fmtDefaults(), [])))).toEqual({
      kind: 'empty-sample',
      sound: 'rim',
      fileName: 'rim.wav',
    });
    expect(onlyError(withSound('ride', wavFile(fmtDefaults(), [0, 0, 0, 0])))).toEqual({
      kind: 'silent-sample',
      sound: 'ride',
      fileName: 'ride.wav',
    });
    expect(onlyError(withSound('crash', new Uint8Array([1, 2, 3])))).toEqual({
      kind: 'undecodable-sample',
      sound: 'crash',
      fileName: 'crash.wav',
      error: { kind: 'too-short', bytes: 3 },
    });
  });

  it('renders every refusal with the file to fix', () => {
    const lines = [
      renderAcousticKitError({ kind: 'missing-sample', sound: 'kick', fileName: 'kick.wav' }),
      renderAcousticKitError({
        kind: 'wrong-sample-rate',
        sound: 'kick',
        fileName: 'kick.wav',
        stated: 44100,
        expected: 48000,
      }),
      renderAcousticKitError({ kind: 'not-stereo', sound: 'hat', fileName: 'hat.wav' }),
      renderAcousticKitError({ kind: 'empty-sample', sound: 'rim', fileName: 'rim.wav' }),
      renderAcousticKitError({ kind: 'silent-sample', sound: 'ride', fileName: 'ride.wav' }),
      renderAcousticKitError({
        kind: 'undecodable-sample',
        sound: 'crash',
        fileName: 'crash.wav',
        error: { kind: 'not-riff' },
      }),
    ];
    expect(lines[0]).toContain('kick.wav');
    expect(lines[1]).toContain('44100');
    expect(lines[1]).toContain('48000');
    lines.forEach((line) => {
      expect(line).toContain('.wav');
    });
  });
});
