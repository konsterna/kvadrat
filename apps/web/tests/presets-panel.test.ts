import { parseArpeggio, parseVibrato } from '@kvadrat/domain/preset';
import * as fc from 'fast-check';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import {
  arpeggioSemitoneAtPixels,
  envelopeGridLines,
  envelopeValueLabel,
  frameTicks,
  frameTickUnit,
  framesSecondsLabel,
  PANEL_RANGES,
  pianoKeys,
  pitchLabel,
  pixelsForSemitone,
  rateLabel,
  signedLabel,
  sliderFillPercent,
  vibratoPoints,
  waveformPoints,
} from '../src/presets/panel';

/**
 * The synth panel's pure readings (ADR 0033): the waveform a duty
 * actually draws, the axes an envelope stands against, the vibrato
 * curve the oscillator states, the audition keyboard's layout, and
 * slider bounds that are the domain's own, proven through the domain
 * parsers rather than copied on trust.
 */

describe('panel slider ranges', () => {
  it('stands every vibrato bound inside the domain parser, and one step past it outside', () => {
    const { vibratoDelay, vibratoRate, vibratoDepth } = PANEL_RANGES;
    expect(E.isRight(parseVibrato(vibratoDelay.min, vibratoRate.min, vibratoDepth.min))).toBe(true);
    expect(E.isRight(parseVibrato(vibratoDelay.max, vibratoRate.max, vibratoDepth.max))).toBe(true);
    expect(E.isLeft(parseVibrato(vibratoDelay.max + 1, 5.5, 40))).toBe(true);
    expect(E.isLeft(parseVibrato(0, vibratoRate.max + 0.1, 40))).toBe(true);
    expect(E.isLeft(parseVibrato(0, 5.5, vibratoDepth.max + 1))).toBe(true);
    expect(E.isLeft(parseVibrato(0, 5.5, vibratoDepth.min - 1))).toBe(true);
  });

  it('stands the arpeggio bounds inside the domain parser, and one step past them outside', () => {
    const { arpeggioSemitone, arpeggioFrames } = PANEL_RANGES;
    expect(
      E.isRight(parseArpeggio([arpeggioSemitone.min, arpeggioSemitone.max], arpeggioFrames.min)),
    ).toBe(true);
    expect(E.isRight(parseArpeggio([0, 12], arpeggioFrames.max))).toBe(true);
    expect(E.isLeft(parseArpeggio([0, arpeggioSemitone.max + 1], 2))).toBe(true);
    expect(E.isLeft(parseArpeggio([0, 12], arpeggioFrames.max + 1))).toBe(true);
  });

  it('fills a slider track by where the value stands, held at the edges', () => {
    expect(sliderFillPercent(0, 0, 15)).toBe(0);
    expect(sliderFillPercent(15, 0, 15)).toBe(100);
    expect(sliderFillPercent(0, -24, 24)).toBe(50);
    expect(sliderFillPercent(99, 0, 15)).toBe(100);
    expect(sliderFillPercent(-3, 0, 15)).toBe(0);
    expect(sliderFillPercent(5, 5, 5)).toBe(0);
  });
});

describe('waveform reading', () => {
  it('draws a pulse whose high share is the duty, two cycles wide', () => {
    const points = waveformPoints(
      { kind: 'pulse', duty: 25, dutyEnvelope: O.none },
      200,
      40,
    );
    // Two cycles of 100: high from 0 to 25, low to 100, and again.
    expect(points[0]).toEqual({ x: 0, y: 0 });
    expect(points).toContainEqual({ x: 25, y: 0 });
    expect(points).toContainEqual({ x: 25, y: 40 });
    expect(points).toContainEqual({ x: 125, y: 40 });
    expect(points[points.length - 1]).toEqual({ x: 200, y: 40 });
  });

  it('draws a square at half and a triangle through its peaks', () => {
    const square = waveformPoints({ kind: 'pulse', duty: 50, dutyEnvelope: O.none }, 200, 40);
    expect(square).toContainEqual({ x: 50, y: 0 });
    const triangle = waveformPoints({ kind: 'triangle' }, 200, 40);
    expect(triangle[0]).toEqual({ x: 0, y: 40 });
    expect(triangle).toContainEqual({ x: 50, y: 0 });
    expect(triangle).toContainEqual({ x: 100, y: 40 });
    expect(triangle).toContainEqual({ x: 150, y: 0 });
  });

  it('draws noise as held steps inside the frame, the same every time', () => {
    const once = waveformPoints({ kind: 'noise' }, 200, 40);
    expect(waveformPoints({ kind: 'noise' }, 200, 40)).toEqual(once);
    expect(once.every((point) => point.x >= 0 && point.x <= 200)).toBe(true);
    expect(once.every((point) => point.y >= 0 && point.y <= 40)).toBe(true);
    expect(new Set(once.map((point) => point.y)).size).toBeGreaterThan(4);
  });
});

describe('envelope axes', () => {
  it('states the volume levels a hand reads against', () => {
    expect(envelopeGridLines('volume').map((line) => line.value)).toEqual([0, 5, 10, 15]);
    expect(envelopeGridLines('volume').find((line) => line.value === 0)?.standing).toBe('axis');
  });

  it('states pitch in octaves of cents, zero the axis', () => {
    const lines = envelopeGridLines('pitch');
    expect(lines.map((line) => line.value)).toEqual([-2400, -1200, 0, 1200, 2400]);
    expect(lines.find((line) => line.value === 0)?.standing).toBe('axis');
    expect(lines.find((line) => line.value === 1200)?.label).toBe('+1200');
  });

  it('states only the four real duty cycles', () => {
    expect(envelopeGridLines('duty').map((line) => line.value)).toEqual([12.5, 25, 50, 75]);
    expect(envelopeGridLines('duty').map((line) => line.label)).toEqual([
      '12.5%',
      '25%',
      '50%',
      '75%',
    ]);
  });

  it('ticks time sparsely whatever the frame count, in seconds', () => {
    expect(frameTicks(4).map((tick) => tick.frame)).toEqual([0, 2]);
    expect(frameTicks(9).map((tick) => tick.label)).toEqual(['0', '2', '4', '6', '8']);
    expect(frameTickUnit(32)).toBe('frames');
    expect(frameTickUnit(33)).toBe('s');
    expect(frameTicks(61).map((tick) => tick.frame)).toEqual([0, 15, 30, 45, 60]);
    expect(frameTicks(61).map((tick) => tick.label)).toEqual(['0', '0.25', '0.5', '0.75', '1s']);
    expect(frameTicks(1)).toEqual([{ frame: 0, label: '0' }]);
    void fc.assert(
      fc.property(fc.integer({ min: 1, max: 128 }), (count) => {
        const ticks = frameTicks(count);
        return (
          ticks.length >= 1 &&
          ticks.length <= 9 &&
          ticks.every((tick) => tick.frame >= 0 && tick.frame < count)
        );
      }),
      { seed: 20261221, numRuns: 128 },
    );
  }, 30000);

  it('words values in their own units, signs stated', () => {
    expect(envelopeValueLabel('volume', 10)).toBe('10');
    expect(envelopeValueLabel('pitch', 300)).toBe('+300 cents');
    expect(envelopeValueLabel('pitch', 0)).toBe('0 cents');
    expect(envelopeValueLabel('pitch', -1200)).toBe('-1200 cents');
    expect(envelopeValueLabel('duty', 12.5)).toBe('12.5%');
    expect(signedLabel(7)).toBe('+7');
    expect(signedLabel(0)).toBe('0');
    expect(framesSecondsLabel(30)).toBe('0.50 s');
    expect(framesSecondsLabel(128)).toBe('2.13 s');
    expect(rateLabel(5.5)).toBe('5.5 Hz');
    expect(rateLabel(6)).toBe('6 Hz');
    expect(rateLabel(5.55)).toBe('5.55 Hz');
  });
});

describe('arpeggio surface', () => {
  it('reads a pointer height as whole semitones, zero in the middle', () => {
    expect(arpeggioSemitoneAtPixels(0, 96)).toBe(24);
    expect(arpeggioSemitoneAtPixels(48, 96)).toBe(0);
    expect(arpeggioSemitoneAtPixels(96, 96)).toBe(-24);
    expect(arpeggioSemitoneAtPixels(-20, 96)).toBe(24);
    expect(arpeggioSemitoneAtPixels(200, 96)).toBe(-24);
  });

  it('round-trips every semitone through its pixel height', () => {
    void fc.assert(
      fc.property(fc.integer({ min: -24, max: 24 }), (semitones) =>
        arpeggioSemitoneAtPixels(pixelsForSemitone(semitones, 96), 96) === semitones,
      ),
      { seed: 20261221, numRuns: 49 },
    );
  }, 30000);
});

describe('vibrato reading', () => {
  it('stands flat through the delay, then moves from phase zero', () => {
    const points = vibratoPoints({ delayFrames: 60, rateHz: 5, depthCents: 200 }, 200, 40, 2);
    // One second of delay in a two-second window: the first half is
    // the axis itself, as the oscillator states it.
    expect(points.filter((point) => point.x < 100).every((point) => point.y === 20)).toBe(true);
    expect(points.some((point) => point.y < 4)).toBe(true);
    expect(points.some((point) => point.y > 36)).toBe(true);
  });

  it('scales the swing by depth and stays inside the frame', () => {
    const shallow = vibratoPoints({ delayFrames: 0, rateHz: 5, depthCents: 20 }, 200, 40, 2);
    expect(shallow.every((point) => point.y >= 17 && point.y <= 23)).toBe(true);
    void fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 240 }),
        fc.double({ min: 0.5, max: 12, noNaN: true }),
        fc.integer({ min: 1, max: 200 }),
        (delayFrames, rateHz, depthCents) =>
          vibratoPoints({ delayFrames, rateHz, depthCents }, 200, 40, 2).every(
            (point) => point.y >= 0 && point.y <= 40 && Number.isFinite(point.y),
          ),
      ),
      { seed: 20261221, numRuns: 64 },
    );
  }, 30000);
});

describe('audition keyboard', () => {
  it('names pitches with sharps, middle C C4', () => {
    expect(pitchLabel(60)).toBe('C4');
    expect(pitchLabel(61)).toBe('C#4');
    expect(pitchLabel(48)).toBe('C3');
    expect(pitchLabel(59)).toBe('B3');
    expect(pitchLabel(12)).toBe('C0');
    expect(pitchLabel(119)).toBe('B8');
  });

  it('lays out two octaves and the C over them, blacks between whites', () => {
    const keys = pianoKeys(48, 2);
    expect(keys.filter((key) => key.color === 'white')).toHaveLength(15);
    expect(keys.filter((key) => key.color === 'black')).toHaveLength(10);
    expect(keys[0]).toMatchObject({ pitch: 48, label: 'C3', color: 'white', position: 0 });
    expect(keys.find((key) => key.pitch === 61)).toMatchObject({ color: 'black', position: 8 });
    expect(keys[keys.length - 1]).toMatchObject({ pitch: 72, label: 'C5', position: 14 });
    // No black key where the keyboard has none: E-F and B-C.
    expect(keys.some((key) => key.color === 'black' && [53, 60, 65, 72].includes(key.pitch))).toBe(
      false,
    );
  });

  it('drops keys past the domain range rather than stating pitches that do not stand', () => {
    const keys = pianoKeys(108, 2);
    expect(keys.every((key) => key.pitch >= 12 && key.pitch <= 119)).toBe(true);
    expect(keys[keys.length - 1]?.pitch).toBe(119);
  });
});
