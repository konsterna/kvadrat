import {
  parseArpeggio,
  parseDutyEnvelope,
  parsePitchEnvelope,
  parseVibrato,
  parseVolumeEnvelope,
} from '@kvadrat/domain/preset';
import { parsePitch, parseVelocity } from '@kvadrat/domain/primitives';
import * as fc from 'fast-check';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import { DEFAULT_DSP_CHARACTER, parseSampleRate, parseSeed } from '../src/dsp-options.js';
import {
  envelopeValueAt,
  midiToFrequency,
  nextLfsrState,
  pulseSample,
  quantizeVolume,
  triangleSample,
  voiceFrameParameters,
} from '../src/oscillator.js';
import { squarePreset, unwrap } from './audio-fixtures.js';

describe('DSP options', () => {
  it('parses sample rates and seeds, rejecting what cannot render', () => {
    expect(parseSampleRate(48000)).toEqual({ _tag: 'Right', right: 48000 });
    expect(parseSampleRate(0)).toEqual({
      _tag: 'Left',
      left: { kind: 'invalid-sample-rate', value: 0 },
    });
    expect(parseSampleRate(44100.5)._tag).toBe('Left');
    expect(parseSeed(7)).toEqual({ _tag: 'Right', right: 7 });
    expect(parseSeed(-1)).toEqual({ _tag: 'Left', left: { kind: 'invalid-seed', value: -1 } });
  });

  it('defaults to the middle character: authentic, aliasing suppressed', () => {
    expect(DEFAULT_DSP_CHARACTER.pulseEdges).toBe('band-limited');
    expect(DEFAULT_DSP_CHARACTER.triangleShape).toBe('stepped-4-bit');
    expect(DEFAULT_DSP_CHARACTER.volumeQuantization).toBe('four-bit');
    expect(DEFAULT_DSP_CHARACTER.noiseMode).toBe('long');
    expect(DEFAULT_DSP_CHARACTER.highNoteDamping).toBe('gentle');
  });
});

describe('oscillator primitives', () => {
  it('maps MIDI pitches to hertz with A4 at 440', () => {
    expect(midiToFrequency(69)).toBe(440);
    expect(midiToFrequency(81)).toBe(880);
    expect(midiToFrequency(60)).toBeCloseTo(261.6256, 3);
  });

  it('holds the last envelope value, or loops from the loop start', () => {
    const held = unwrap(parseVolumeEnvelope([15, 10, 5], O.none));
    expect([0, 1, 2, 3, 99].map((f) => envelopeValueAt(held, f))).toEqual([15, 10, 5, 5, 5]);
    const looped = unwrap(parseVolumeEnvelope([15, 10, 5, 8], O.some(2)));
    expect([0, 1, 2, 3, 4, 5, 6].map((f) => envelopeValueAt(looped, f))).toEqual([
      15, 10, 5, 8, 5, 8, 5,
    ]);
  });

  it('quantizes volume to 4 bits including velocity, or stays smooth', () => {
    expect(quantizeVolume(15, 127, 'four-bit')).toBe(1);
    expect(quantizeVolume(8, 127, 'four-bit')).toBe(8 / 15);
    expect(quantizeVolume(15, 64, 'four-bit')).toBe(8 / 15);
    expect(quantizeVolume(0, 127, 'four-bit')).toBe(0);
    expect(quantizeVolume(15, 64, 'smooth')).toBe(64 / 127);
  });

  it('sounds the four duties, centered so no DC rides the mix', () => {
    expect(pulseSample(0.25, 50, 0.01, 'naive')).toBe(1);
    expect(pulseSample(0.75, 50, 0.01, 'naive')).toBe(-1);
    const phases = Array.from({ length: 4000 }, (_, i) => i / 4000);
    ([12.5, 25, 50, 75] as const).forEach((duty) => {
      const mean =
        phases.reduce((total, p) => total + pulseSample(p, duty, 0.002, 'naive'), 0) /
        phases.length;
      expect(Math.abs(mean)).toBeLessThan(0.01);
    });
  });

  it('band-limits the pulse edge instead of stepping through it', () => {
    // At the rising edge itself a band-limited pulse passes through the
    // midpoint; the naive pulse has already jumped. That midpoint is
    // what keeps a high note from folding its edge back as harsh aliasing.
    expect(Math.abs(pulseSample(0, 50, 0.05, 'band-limited'))).toBeLessThan(0.001);
    expect(pulseSample(0, 50, 0.05, 'naive')).toBe(1);
  });

  it('steps the triangle through 16 levels, or runs it smooth', () => {
    const phases = Array.from({ length: 3200 }, (_, i) => i / 3200);
    const levels = new Set(phases.map((p) => triangleSample(p, 'stepped-4-bit')));
    expect(levels.size).toBe(16);
    expect(new Set(phases.map((p) => triangleSample(p, 'smooth'))).size).toBeGreaterThan(100);
  });

  it('keeps every oscillator sample inside -1..1 at any phase or rate', async () => {
    await fc.assert(
      fc.property(
        fc.double({ min: 0, max: 0.999999, noNaN: true }),
        fc.constantFrom(12.5, 25, 50, 75),
        fc.double({ min: 0.0001, max: 0.45, noNaN: true }),
        (phase, duty, increment) => {
          (['band-limited', 'naive'] as const).forEach((edges) => {
            const pulse = pulseSample(phase, duty, increment, edges);
            expect(Number.isFinite(pulse)).toBe(true);
            expect(Math.abs(pulse)).toBeLessThanOrEqual(1.0001);
          });
          expect(Math.abs(triangleSample(phase, 'stepped-4-bit'))).toBeLessThanOrEqual(1);
          expect(Math.abs(triangleSample(phase, 'smooth'))).toBeLessThanOrEqual(1);
        },
      ),
      { seed: 20261220, numRuns: 500 },
    );
  }, 30_000);

  it('runs a seeded 15-bit LFSR: never zero, short mode its own sequence', () => {
    /** The first states of a mode from a stated seed. */
    const sequence = (mode: 'long' | 'short', count: number): readonly number[] =>
      Array.from({ length: count }).reduce<readonly number[]>(
        (states) => [...states, nextLfsrState(states[states.length - 1] ?? 1, mode)],
        [1],
      );
    const long = sequence('long', 2000);
    const short = sequence('short', 2000);
    expect(long.every((s) => s >= 1 && s <= 0x7fff)).toBe(true);
    expect(short.every((s) => s >= 1 && s <= 0x7fff)).toBe(true);
    expect(long).not.toEqual(short);
    // Short mode is the metallic one: it cycles far sooner than long.
    expect(new Set(short).size).toBeLessThan(new Set(long).size);
    expect(sequence('long', 50)).toEqual(sequence('long', 50));
  });
});

describe('voice frame parameters', () => {
  it('applies volume, pitch, and duty envelopes frame by frame', () => {
    const preset = {
      ...squarePreset(),
      voice: {
        kind: 'pulse' as const,
        duty: 50 as const,
        dutyEnvelope: O.some(unwrap(parseDutyEnvelope([12.5, 25, 50], O.none))),
      },
      volumeEnvelope: O.some(unwrap(parseVolumeEnvelope([15, 7], O.none))),
      pitchEnvelope: O.some(unwrap(parsePitchEnvelope([1200, 0], O.none))),
    };
    /** Frame parameters at a frame. */
    const at = (frame: number) =>
      voiceFrameParameters(
        preset,
        unwrap(parsePitch(69)),
        unwrap(parseVelocity(127)),
        frame,
        DEFAULT_DSP_CHARACTER,
      );
    expect(at(0).frequencyHz).toBe(880);
    expect(at(0).volume).toBe(1);
    expect(at(0).duty).toEqual(O.some(12.5));
    expect(at(1).frequencyHz).toBe(440);
    expect(at(1).volume).toBe(7 / 15);
    expect(at(9).duty).toEqual(O.some(50));
  });

  it('cycles the arpeggio and starts vibrato only after its delay', () => {
    const arped = {
      ...squarePreset(),
      arpeggio: O.some(unwrap(parseArpeggio([0, 12, 7], 2))),
    };
    /** Frame frequency in hertz. */
    const freq = (preset: typeof arped, frame: number) =>
      voiceFrameParameters(
        preset,
        unwrap(parsePitch(69)),
        unwrap(parseVelocity(127)),
        frame,
        DEFAULT_DSP_CHARACTER,
      ).frequencyHz;
    expect(freq(arped, 0)).toBe(440);
    expect(freq(arped, 1)).toBe(440);
    expect(freq(arped, 2)).toBe(880);
    expect(freq(arped, 6)).toBe(440);

    const vibrato = {
      ...squarePreset(),
      vibrato: O.some(unwrap(parseVibrato(12, 6, 100))),
      arpeggio: O.none,
    };
    expect(freq(vibrato, 11)).toBe(440);
    expect(freq(vibrato, 12)).toBe(440); // sine phase zero: no jump
    // A quarter cycle at 6 Hz is 2.5 frames; frame 14 or 15 is near peak.
    expect(Math.max(freq(vibrato, 14), freq(vibrato, 15))).toBeGreaterThan(455);
  });
});
