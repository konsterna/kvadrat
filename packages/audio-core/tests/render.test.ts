import { DRUM_SOUNDS } from '@kvadrat/domain/music';
import type { DrumSound } from '@kvadrat/domain/music';
import {
  parsePan,
  parsePercent,
  parsePitch,
  parseSwing,
  parseTempo,
  parseVelocity,
} from '@kvadrat/domain/primitives';
import type { ProjectData } from '@kvadrat/domain/project';
import * as fc from 'fast-check';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import { DEFAULT_DSP_CHARACTER, DEFAULT_SEED } from '../src/dsp-options.js';
import type { DrumKitDefinition, DrumSoundSource } from '../src/drums.js';
import { drumKitFrom, electronicKit, renderDrumHit, renderElectronicDrum } from '../src/drums.js';
import type { RenderOptions } from '../src/render.js';
import { defaultRenderOptions, renderChipNote, renderProject } from '../src/render.js';
import { delaySeconds, swungStartTick, tickToSample } from '../src/timing.js';
import { encodeWavPcm16 } from '../src/wav.js';
import {
  firstNonzero,
  fixtureDefaults,
  peak,
  rateOf,
  risingCrossings,
  rms,
  songOf,
  squarePreset,
  unwrap,
} from './audio-fixtures.js';

/** Render options at a rate, with a stated tail in seconds. */
const optionsAt = (hertz: number, tailSeconds = 0.5): RenderOptions => ({
  ...defaultRenderOptions(rateOf(hertz)),
  tail: { kind: 'seconds', seconds: tailSeconds },
});

/** Edits track 0's mixer in a fixture song. */
const mixerOf =
  (mixer: Partial<ProjectData['tracks'][number]['mixer']>) =>
  (data: ProjectData): ProjectData => ({
    ...data,
    tracks: data.tracks.map((track, index) =>
      index === 0 ? { ...track, mixer: { ...track.mixer, ...mixer } } : track,
    ),
  });

describe('timing', () => {
  it('converts absolute ticks to samples once, with no drift at awkward tempos', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 40, max: 240 }),
        fc.constantFrom(22050, 44100, 48000, 96000),
        fc.integer({ min: 0, max: 512 * 1920 }),
        (tempo, hertz, tick) => {
          // Oracle from the specification: a quarter is 480 ticks and
          // 60/tempo seconds, computed from the absolute tick in one
          // rational step, so the error can never exceed half a sample
          // however long the song.
          const exact = (tick * 60 * hertz) / (tempo * 480);
          expect(Math.abs(tickToSample(tick, unwrap(parseTempo(tempo)), rateOf(hertz)) - exact)).toBeLessThanOrEqual(
            0.5,
          );
        },
      ),
      { seed: 20261220, numRuns: 300 },
    );
  }, 30_000);

  it('delays only exact odd sixteenths, by the domain swing rule', () => {
    expect(swungStartTick(0, unwrap(parseSwing(100)))).toBe(0);
    expect(swungStartTick(120, unwrap(parseSwing(100)))).toBe(160);
    expect(swungStartTick(120, unwrap(parseSwing(50)))).toBe(140);
    expect(swungStartTick(240, unwrap(parseSwing(100)))).toBe(240);
    expect(swungStartTick(360, unwrap(parseSwing(100)))).toBe(400);
    expect(swungStartTick(121, unwrap(parseSwing(100)))).toBe(121); // off the grid: untouched
    expect(swungStartTick(160, unwrap(parseSwing(100)))).toBe(160); // a triplet stays a triplet
  });

  it('states delay divisions in seconds at the song tempo', () => {
    expect(delaySeconds('4n', unwrap(parseTempo(120)))).toBe(0.5);
    expect(delaySeconds('8n.', unwrap(parseTempo(120)))).toBe(0.375);
    expect(delaySeconds('16n', unwrap(parseTempo(120)))).toBe(0.125);
    expect(delaySeconds('8t', unwrap(parseTempo(120)))).toBeCloseTo(1 / 6, 10);
  });
});

describe('chip voice', () => {
  it('sounds A4 at 440 hertz, bounded, and ends without a click step', () => {
    const samples = renderChipNote({
      preset: squarePreset(),
      pitch: unwrap(parsePitch(69)),
      velocity: unwrap(parseVelocity(127)),
      durationSamples: 48000,
      sampleRate: rateOf(48000),
      character: DEFAULT_DSP_CHARACTER,
      seed: DEFAULT_SEED,
    });
    expect(samples.length).toBe(48000);
    expect(peak(samples)).toBeLessThanOrEqual(1);
    expect(peak(samples)).toBeGreaterThan(0.5);
    // Half a second of steady tone holds 220 periods.
    expect(risingCrossings(samples, 12000, 36000)).toBeGreaterThanOrEqual(218);
    expect(risingCrossings(samples, 12000, 36000)).toBeLessThanOrEqual(222);
    expect(Math.abs(samples[samples.length - 1] ?? 1)).toBeLessThan(0.05);
  });

  it('renders noise deterministically from the seed, differently per seed', () => {
    const noise = { ...squarePreset(), voice: { kind: 'noise' as const } };
    /** One noise note from a seed. */
    const render = (seed: typeof DEFAULT_SEED) =>
      renderChipNote({
        preset: noise,
        pitch: unwrap(parsePitch(84)),
        velocity: unwrap(parseVelocity(127)),
        durationSamples: 4800,
        sampleRate: rateOf(48000),
        character: DEFAULT_DSP_CHARACTER,
        seed,
      });
    expect(render(DEFAULT_SEED)).toEqual(render(DEFAULT_SEED));
    expect(peak(render(DEFAULT_SEED))).toBeGreaterThan(0.1);
    expect(render(DEFAULT_SEED)).not.toEqual(
      renderChipNote({
        preset: noise,
        pitch: unwrap(parsePitch(84)),
        velocity: unwrap(parseVelocity(127)),
        durationSamples: 4800,
        sampleRate: rateOf(48000),
        character: { ...DEFAULT_DSP_CHARACTER, noiseMode: 'short' },
        seed: DEFAULT_SEED,
      }),
    );
  });
});

describe('electronic drums', () => {
  it('sounds all twelve, bounded and deterministic, in kit layout', () => {
    const kit = electronicKit();
    DRUM_SOUNDS.forEach((sound) => {
      const hit = renderDrumHit({
        kit,
        sound,
        velocity: unwrap(parseVelocity(127)),
        sampleRate: rateOf(48000),
        seed: DEFAULT_SEED,
      });
      expect(hit.kind).toBe('mono');
      const samples = hit.kind === 'mono' ? hit.samples : hit.left;
      expect(samples.length).toBeGreaterThan(1000);
      expect(peak(samples)).toBeGreaterThan(0.1);
      expect(peak(samples)).toBeLessThanOrEqual(1);
      expect(samples.every((s) => Number.isFinite(s))).toBe(true);
      const again = renderDrumHit({
        kit,
        sound,
        velocity: unwrap(parseVelocity(127)),
        sampleRate: rateOf(48000),
        seed: DEFAULT_SEED,
      });
      expect(again).toEqual(hit);
    });
  });

  it('keeps the kick low, the hat bright, and the open hat longer', () => {
    const kit = electronicKit();
    /** One electronic hit as mono samples. */
    const mono = (sound: DrumSound): Float32Array => {
      const hit = renderDrumHit({
        kit,
        sound,
        velocity: unwrap(parseVelocity(127)),
        sampleRate: rateOf(48000),
        seed: DEFAULT_SEED,
      });
      return hit.kind === 'mono' ? hit.samples : hit.left;
    };
    expect(risingCrossings(mono('kick'), 0, 4800)).toBeLessThan(30);
    expect(risingCrossings(mono('hat'), 0, 4800)).toBeGreaterThan(200);
    expect(mono('open-hat').length).toBeGreaterThan(mono('hat').length);
    expect(mono('crash').length).toBeGreaterThan(mono('snare').length);
    expect(peak(mono('kick'))).toBeGreaterThan(peak(mono('shaker')));
    // The showcase path is the song path, sample for sample.
    expect(
      renderElectronicDrum('clap', unwrap(parseVelocity(127)), rateOf(48000), DEFAULT_SEED),
    ).toEqual(mono('clap'));
  });
});

describe('offline render', () => {
  it('renders silence in as silence out, at the exact song plus tail length', () => {
    const audio = unwrap(renderProject(songOf(fixtureDefaults()), optionsAt(48000, 1)));
    // One bar at 120 BPM is 2 seconds; the tail is 1.
    expect(audio.songSamples).toBe(96000);
    expect(audio.tailSamples).toBe(48000);
    expect(audio.left.length).toBe(144000);
    expect(peak(audio.left)).toBe(0);
    expect(peak(audio.right)).toBe(0);
  });

  it('sounds notes and drums, deterministically, inside the limiter', () => {
    const song = songOf({
      ...fixtureDefaults(),
      notes: [
        { start: 0, duration: 480, pitch: 69, velocity: 127 },
        { start: 480, duration: 480, pitch: 76, velocity: 100 },
      ],
      hits: [
        ['kick', 0, 127],
        ['snare', 480, 127],
        ['hat', 240, 100],
      ],
    });
    const first = unwrap(renderProject(song, optionsAt(48000)));
    const second = unwrap(renderProject(song, optionsAt(48000)));
    expect(second.left).toEqual(first.left);
    expect(second.right).toEqual(first.right);
    expect(peak(first.left)).toBeGreaterThan(0.1);
    expect(peak(first.left)).toBeLessThanOrEqual(1);
    expect(first.left.every((s) => Number.isFinite(s))).toBe(true);
  });

  it('applies mute, solo, pan, and volume', () => {
    const notes = [{ start: 0, duration: 480, pitch: 69, velocity: 127 }];
    const muted = unwrap(
      renderProject(
        songOf({ ...fixtureDefaults(), notes, edit: mixerOf({ state: 'muted' }) }),
        optionsAt(48000, 0),
      ),
    );
    expect(peak(muted.left)).toBe(0);
    // Another track solo means track 0 is silent even though it is on.
    const soloedElsewhere = unwrap(
      renderProject(
        songOf({
          ...fixtureDefaults(),
          notes,
          edit: (data) => ({
            ...data,
            tracks: data.tracks.map((track, index) =>
              index === 1 ? { ...track, mixer: { ...track.mixer, state: 'solo' as const } } : track,
            ),
          }),
        }),
        optionsAt(48000, 0),
      ),
    );
    expect(peak(soloedElsewhere.left)).toBe(0);
    const left = unwrap(
      renderProject(
        songOf({ ...fixtureDefaults(), notes, edit: mixerOf({ pan: unwrap(parsePan(-100)) }) }),
        optionsAt(48000, 0),
      ),
    );
    expect(peak(left.left)).toBeGreaterThan(0.05);
    expect(peak(left.right)).toBeLessThan(0.001);
    const quiet = unwrap(
      renderProject(
        songOf({
          ...fixtureDefaults(),
          notes,
          edit: mixerOf({ volume: unwrap(parsePercent(10)) }),
        }),
        optionsAt(48000, 0),
      ),
    );
    const loud = unwrap(
      renderProject(
        songOf({
          ...fixtureDefaults(),
          notes,
          edit: mixerOf({ volume: unwrap(parsePercent(100)) }),
        }),
        optionsAt(48000, 0),
      ),
    );
    expect(rms(quiet.left)).toBeLessThan(rms(loud.left) / 3);
  });

  it('swings an odd sixteenth by exactly the swung ticks', () => {
    const notes = [{ start: 120, duration: 120, pitch: 69, velocity: 127 }];
    const straight = unwrap(
      renderProject(songOf({ ...fixtureDefaults(), notes }), optionsAt(48000, 0)),
    );
    const swung = unwrap(
      renderProject(songOf({ ...fixtureDefaults(), notes, swing: 100 }), optionsAt(48000, 0)),
    );
    // 50 samples per tick at 120 BPM and 48 kHz; swing 100 adds 40 ticks.
    expect(firstNonzero(swung.left) - firstNonzero(straight.left)).toBe(2000);
  });

  it('feeds send delay and reverb into the tail, dry staying dry', () => {
    const notes = [{ start: 0, duration: 120, pitch: 69, velocity: 127 }];
    /** The render with one mixer edit. */
    const rendered = (mixer: Partial<ProjectData['tracks'][number]['mixer']>) =>
      unwrap(
        renderProject(
          songOf({ ...fixtureDefaults(), notes, edit: mixerOf(mixer) }),
          optionsAt(48000, 1),
        ),
      );
    const dry = rendered({});
    const delayed = rendered({ delaySend: unwrap(parsePercent(100)) });
    const reverbed = rendered({ reverbSend: unwrap(parsePercent(100)) });
    // The note is over by sample 6000; well past it only effects remain.
    expect(peak(dry.left.subarray(20000))).toBe(0);
    expect(peak(delayed.left.subarray(20000))).toBeGreaterThan(0.001);
    expect(peak(reverbed.left.subarray(20000))).toBeGreaterThan(0.0001);
    expect(peak(delayed.left)).toBeLessThanOrEqual(1);
    expect(peak(reverbed.left)).toBeLessThanOrEqual(1);
  });

  it('refuses a drum kit nobody supplied, and slots samples in when given', () => {
    const song = songOf({
      ...fixtureDefaults(),
      kit: 'acoustic',
      hits: [['kick', 0, 127]],
    });
    expect(renderProject(song, optionsAt(48000))).toEqual({
      _tag: 'Left',
      left: { kind: 'drum-kit-not-supplied', kit: 'acoustic' },
    });
    const thump: DrumSoundSource = {
      kind: 'sample',
      sampleRate: rateOf(24000),
      channels: { kind: 'mono', samples: Float32Array.from({ length: 2400 }, () => 0.5) },
    };
    const sampled: DrumKitDefinition = drumKitFrom(() => thump);
    const options = optionsAt(48000);
    const audio = unwrap(
      renderProject(song, {
        ...options,
        kits: { ...options.kits, acoustic: O.some(sampled) },
      }),
    );
    expect(peak(audio.left)).toBeGreaterThan(0.05);
    // 2400 samples at 24 kHz is a tenth of a second at any render rate.
    expect(peak(audio.left.subarray(6000))).toBe(0);
  });

  it('bounds any generated song at more than one sample rate', async () => {
    await fc.assert(
      fc.property(
        fc.record({
          hertz: fc.constantFrom(22050, 44100, 48000),
          tempo: fc.integer({ min: 90, max: 200 }),
          voice: fc.constantFrom('pulse', 'triangle', 'noise'),
          duty: fc.constantFrom(12.5, 25, 50, 75),
          pitches: fc.array(fc.integer({ min: 24, max: 108 }), { minLength: 1, maxLength: 8 }),
          velocity: fc.integer({ min: 1, max: 127 }),
          volume: fc.integer({ min: 0, max: 100 }),
          pan: fc.integer({ min: -100, max: 100 }),
          send: fc.integer({ min: 0, max: 100 }),
          sound: fc.constantFrom(...DRUM_SOUNDS),
        }),
        (generated) => {
          const preset = {
            ...squarePreset(),
            voice:
              generated.voice === 'pulse'
                ? { kind: 'pulse' as const, duty: generated.duty, dutyEnvelope: O.none }
                : { kind: generated.voice },
          };
          const song = songOf({
            ...fixtureDefaults(),
            preset,
            tempo: generated.tempo,
            notes: generated.pitches.map((pitch, index) => ({
              start: (index % 4) * 480,
              duration: 480,
              pitch,
              velocity: generated.velocity,
            })),
            hits: [[generated.sound, 0, 127]],
            edit: mixerOf({
              volume: unwrap(parsePercent(generated.volume)),
              pan: unwrap(parsePan(generated.pan)),
              delaySend: unwrap(parsePercent(generated.send)),
              reverbSend: unwrap(parsePercent(generated.send)),
            }),
          });
          const audio = unwrap(renderProject(song, optionsAt(generated.hertz, 0.5)));
          const again = unwrap(renderProject(song, optionsAt(generated.hertz, 0.5)));
          expect(again.left).toEqual(audio.left);
          expect(audio.left.every((s) => Number.isFinite(s) && Math.abs(s) <= 1)).toBe(true);
          expect(audio.right.every((s) => Number.isFinite(s) && Math.abs(s) <= 1)).toBe(true);
        },
      ),
      { seed: 20261220, numRuns: 40 },
    );
  }, 30_000);
});

describe('WAV encoder', () => {
  it('writes an exact 16-bit PCM header and the render samples', () => {
    const song = songOf({
      ...fixtureDefaults(),
      notes: [{ start: 0, duration: 480, pitch: 69, velocity: 127 }],
      hits: [['kick', 0, 127]],
    });
    const audio = unwrap(renderProject(song, optionsAt(44100, 0.25)));
    const bytes = unwrap(encodeWavPcm16(audio));
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    /** Four ASCII bytes at an offset. */
    const tag = (offset: number): string =>
      String.fromCharCode(...bytes.subarray(offset, offset + 4));
    expect(tag(0)).toBe('RIFF');
    expect(tag(8)).toBe('WAVE');
    expect(tag(12)).toBe('fmt ');
    expect(view.getUint16(20, true)).toBe(1); // PCM
    expect(view.getUint16(22, true)).toBe(2); // stereo
    expect(view.getUint32(24, true)).toBe(44100);
    expect(view.getUint16(34, true)).toBe(16);
    expect(tag(36)).toBe('data');
    expect(view.getUint32(40, true)).toBe(audio.left.length * 4);
    expect(bytes.length).toBe(44 + audio.left.length * 4);
    expect(view.getUint32(4, true)).toBe(bytes.length - 8);
    // Every frame is the offline render, quantized symmetrically.
    const frames = [0, 1, 100, 5000, audio.left.length - 1];
    frames.forEach((frame) => {
      expect(view.getInt16(44 + frame * 4, true)).toBe(
        Math.round(Math.min(1, Math.max(-1, audio.left[frame] ?? 0)) * 32767),
      );
      expect(view.getInt16(44 + frame * 4 + 2, true)).toBe(
        Math.round(Math.min(1, Math.max(-1, audio.right[frame] ?? 0)) * 32767),
      );
    });
  });

  it('refuses channels of different lengths as data', () => {
    expect(
      encodeWavPcm16({
        sampleRate: rateOf(48000),
        left: new Float32Array(3),
        right: new Float32Array(2),
      }),
    ).toEqual({
      _tag: 'Left',
      left: { kind: 'channel-length-mismatch', left: 3, right: 2 },
    });
  });
});
