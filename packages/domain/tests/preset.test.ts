import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import type { Preset, PresetSlotState } from '../src/preset.js';
import {
  defaultEffects,
  defaultMixer,
  ENVELOPE_MAX_FRAMES,
  parseArpeggio,
  parseDutyCycle,
  parseDutyEnvelope,
  parsePitchEnvelope,
  parseVibrato,
  parseVolumeEnvelope,
} from '../src/preset.js';
import { parseIdentifier } from '../src/primitives.js';

describe('parseDutyCycle', () => {
  it('accepts only the four pulse duty cycles', () => {
    expect(parseDutyCycle(12.5)).toEqual(E.right(12.5));
    expect(parseDutyCycle(25)).toEqual(E.right(25));
    expect(parseDutyCycle(50)).toEqual(E.right(50));
    expect(parseDutyCycle(75)).toEqual(E.right(75));
    expect(parseDutyCycle(30)).toEqual(E.left({ kind: 'invalid-duty-cycle', value: 30 }));
    expect(parseDutyCycle(0)).toEqual(E.left({ kind: 'invalid-duty-cycle', value: 0 }));
  });
});

describe('envelopes', () => {
  it('parses a 4-bit volume envelope with and without a loop', () => {
    expect(parseVolumeEnvelope([15, 12, 8, 8], O.none)).toEqual(
      E.right({ values: [15, 12, 8, 8], loopStart: O.none }),
    );
    expect(parseVolumeEnvelope([15, 12, 8, 8], O.some(2))).toEqual(
      E.right({ values: [15, 12, 8, 8], loopStart: O.some(2) }),
    );
    expect(parseVolumeEnvelope([0], O.some(0))).toEqual(
      E.right({ values: [0], loopStart: O.some(0) }),
    );
    expect(
      E.isRight(parseVolumeEnvelope(Array.from({ length: ENVELOPE_MAX_FRAMES }, () => 15), O.none)),
    ).toBe(true);
  });

  it('rejects empty, over-long, and out-of-range volume envelopes exactly', () => {
    expect(parseVolumeEnvelope([], O.none)).toEqual(
      E.left({ kind: 'empty', field: 'volumeEnvelope.values' }),
    );
    expect(parseVolumeEnvelope(Array.from({ length: 129 }, () => 15), O.none)).toEqual(
      E.left({ kind: 'too-long', field: 'volumeEnvelope.values', length: 129, max: 128 }),
    );
    expect(parseVolumeEnvelope([15, 16], O.none)).toEqual(
      E.left({
        kind: 'out-of-range',
        field: 'volumeEnvelope.values',
        value: 16,
        min: 0,
        max: 15,
      }),
    );
    expect(parseVolumeEnvelope([-1], O.none)).toEqual(
      E.left({
        kind: 'out-of-range',
        field: 'volumeEnvelope.values',
        value: -1,
        min: 0,
        max: 15,
      }),
    );
    expect(parseVolumeEnvelope([7.5], O.none)).toEqual(
      E.left({ kind: 'not-an-integer', field: 'volumeEnvelope.values', value: 7.5 }),
    );
  });

  it('rejects a loop start at, past, or before the values', () => {
    expect(parseVolumeEnvelope([15, 8], O.some(2))).toEqual(
      E.left({ kind: 'envelope-loop-out-of-range', loopStart: 2, length: 2 }),
    );
    expect(parseVolumeEnvelope([15, 8], O.some(-1))).toEqual(
      E.left({ kind: 'envelope-loop-out-of-range', loopStart: -1, length: 2 }),
    );
    expect(parseVolumeEnvelope([15, 8], O.some(0.5))).toEqual(
      E.left({ kind: 'envelope-loop-out-of-range', loopStart: 0.5, length: 2 }),
    );
  });

  it('parses pitch envelopes in cents, -2400 to 2400', () => {
    expect(parsePitchEnvelope([-2400, 0, 2400], O.none)).toEqual(
      E.right({ values: [-2400, 0, 2400], loopStart: O.none }),
    );
    expect(parsePitchEnvelope([2401], O.none)).toEqual(
      E.left({
        kind: 'out-of-range',
        field: 'pitchEnvelope.values',
        value: 2401,
        min: -2400,
        max: 2400,
      }),
    );
    expect(parsePitchEnvelope([], O.none)).toEqual(
      E.left({ kind: 'empty', field: 'pitchEnvelope.values' }),
    );
  });

  it('parses duty envelopes from the four duty cycles only', () => {
    expect(parseDutyEnvelope([12.5, 25, 50, 75], O.some(1))).toEqual(
      E.right({ values: [12.5, 25, 50, 75], loopStart: O.some(1) }),
    );
    expect(parseDutyEnvelope([50, 30], O.none)).toEqual(
      E.left({ kind: 'invalid-duty-cycle', value: 30 }),
    );
    expect(parseDutyEnvelope([], O.none)).toEqual(
      E.left({ kind: 'empty', field: 'dutyEnvelope.values' }),
    );
    expect(parseDutyEnvelope(Array.from({ length: 129 }, () => 50), O.none)).toEqual(
      E.left({ kind: 'too-long', field: 'dutyEnvelope.values', length: 129, max: 128 }),
    );
    expect(parseDutyEnvelope([50], O.some(1))).toEqual(
      E.left({ kind: 'envelope-loop-out-of-range', loopStart: 1, length: 1 }),
    );
  });

  it('copies envelope values so later caller mutation cannot reach in', () => {
    const input = [15, 8];
    const parsed = parseVolumeEnvelope(input, O.none);
    input.push(0);
    expect(parsed).toEqual(E.right({ values: [15, 8], loopStart: O.none }));
  });
});

describe('arpeggio and vibrato', () => {
  it('parses an arpeggio of 2 to 16 semitone offsets', () => {
    expect(parseArpeggio([0, 4, 7, 12], 2)).toEqual(
      E.right({ semitones: [0, 4, 7, 12], framesPerStep: 2 }),
    );
    expect(parseArpeggio([-24, 24], 1)).toEqual(
      E.right({ semitones: [-24, 24], framesPerStep: 1 }),
    );
    expect(E.isRight(parseArpeggio(Array.from({ length: 16 }, () => 0), 30))).toBe(true);
  });

  it('rejects arpeggios outside every bound exactly', () => {
    expect(parseArpeggio([0], 2)).toEqual(
      E.left({
        kind: 'out-of-range',
        field: 'arpeggio.semitones.length',
        value: 1,
        min: 2,
        max: 16,
      }),
    );
    expect(parseArpeggio(Array.from({ length: 17 }, () => 0), 2)).toEqual(
      E.left({
        kind: 'out-of-range',
        field: 'arpeggio.semitones.length',
        value: 17,
        min: 2,
        max: 16,
      }),
    );
    expect(parseArpeggio([0, 25], 2)).toEqual(
      E.left({
        kind: 'out-of-range',
        field: 'arpeggio.semitones',
        value: 25,
        min: -24,
        max: 24,
      }),
    );
    expect(parseArpeggio([0, 4.5], 2)).toEqual(
      E.left({ kind: 'not-an-integer', field: 'arpeggio.semitones', value: 4.5 }),
    );
    expect(parseArpeggio([0, 7], 0)).toEqual(
      E.left({ kind: 'out-of-range', field: 'arpeggio.framesPerStep', value: 0, min: 1, max: 30 }),
    );
    expect(parseArpeggio([0, 7], 31)).toEqual(
      E.left({
        kind: 'out-of-range',
        field: 'arpeggio.framesPerStep',
        value: 31,
        min: 1,
        max: 30,
      }),
    );
  });

  it('parses vibrato and rejects each bound exactly', () => {
    expect(parseVibrato(12, 5.5, 35)).toEqual(
      E.right({ delayFrames: 12, rateHz: 5.5, depthCents: 35 }),
    );
    expect(parseVibrato(0, 0.5, 1)).toEqual(E.right({ delayFrames: 0, rateHz: 0.5, depthCents: 1 }));
    expect(parseVibrato(240, 12, 200)).toEqual(
      E.right({ delayFrames: 240, rateHz: 12, depthCents: 200 }),
    );
    expect(parseVibrato(241, 5.5, 35)).toEqual(
      E.left({ kind: 'out-of-range', field: 'vibrato.delayFrames', value: 241, min: 0, max: 240 }),
    );
    expect(parseVibrato(12, 12.1, 35)).toEqual(
      E.left({ kind: 'out-of-range', field: 'vibrato.rateHz', value: 12.1, min: 0.5, max: 12 }),
    );
    expect(parseVibrato(12, Number.NaN, 35)).toEqual(
      E.left({ kind: 'out-of-range', field: 'vibrato.rateHz', value: Number.NaN, min: 0.5, max: 12 }),
    );
    expect(parseVibrato(12, 5.5, 0)).toEqual(
      E.left({ kind: 'out-of-range', field: 'vibrato.depthCents', value: 0, min: 1, max: 200 }),
    );
    expect(parseVibrato(1.5, 5.5, 35)).toEqual(
      E.left({ kind: 'not-an-integer', field: 'vibrato.delayFrames', value: 1.5 }),
    );
  });
});

describe('presets, effects, and mixer defaults', () => {
  it('a pulse preset carries its duty; triangle and noise cannot', () => {
    const name = parseIdentifier('square-lead');
    if (E.isLeft(name)) {
      throw new Error('square-lead must be a valid identifier');
    }
    const preset: Preset = {
      name: name.right,
      voice: { kind: 'pulse', duty: 50, dutyEnvelope: O.none },
      volumeEnvelope: O.none,
      pitchEnvelope: O.none,
      arpeggio: O.none,
      vibrato: O.none,
    };
    const slots: readonly PresetSlotState[] = [{ kind: 'occupied', preset }, { kind: 'empty' }];
    expect(slots.map((slot) => slot.kind)).toEqual(['occupied', 'empty']);
    expect(preset.voice).toEqual({ kind: 'pulse', duty: 50, dutyEnvelope: O.none });
  });

  it('defaults match the documented JSON defaults', () => {
    expect(defaultEffects()).toEqual({
      delay: { division: '8n.', feedback: 35, level: 50 },
      reverb: { size: 50, level: 50 },
    });
    expect(defaultMixer()).toEqual({
      volume: 80,
      pan: 0,
      state: 'on',
      delaySend: 0,
      reverbSend: 0,
    });
  });
});
