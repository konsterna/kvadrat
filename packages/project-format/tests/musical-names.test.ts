import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import { notationError } from '../src/json-errors.ts';
import {
  NOTATION_DURATIONS,
  parseChordSymbol,
  parseKeyName,
  parsePitchName,
  parseTimeSignatureString,
} from '../src/musical-names.ts';
import { rightOf } from './notation-fixtures.ts';

describe('parseTimeSignatureString', () => {
  it('accepts every meter the formula allows, extremes included', () => {
    expect(rightOf(parseTimeSignatureString('timeSignature', '4/4'))).toEqual({
      numerator: 4,
      denominator: 4,
    });
    expect(rightOf(parseTimeSignatureString('timeSignature', '13/8'))).toEqual({
      numerator: 13,
      denominator: 8,
    });
    expect(rightOf(parseTimeSignatureString('timeSignature', '32/2'))).toEqual({
      numerator: 32,
      denominator: 2,
    });
    expect(rightOf(parseTimeSignatureString('timeSignature', '1/8'))).toEqual({
      numerator: 1,
      denominator: 8,
    });
  });

  it('rejects what the schema pattern rejects, as one structural error', () => {
    const bad = ['4/3', '0/4', '33/4', '04/4', '4 /4', '4/4 ', 'four', '', '4/16', '-4/4'];
    bad.forEach((text) => {
      expect(parseTimeSignatureString('timeSignature', text)).toEqual(
        E.left([notationError('timeSignature', { kind: 'invalid-time-signature', text })]),
      );
    });
  });
});

describe('parsePitchName', () => {
  it('reads scientific pitch notation, sharps and flats alike', () => {
    expect(rightOf(parsePitchName('clips.a', 'C4'))).toBe(60);
    expect(rightOf(parsePitchName('clips.a', 'F#4'))).toBe(66);
    expect(rightOf(parsePitchName('clips.a', 'Gb4'))).toBe(66);
    expect(rightOf(parsePitchName('clips.a', 'C0'))).toBe(12);
    expect(rightOf(parsePitchName('clips.a', 'B8'))).toBe(119);
    expect(rightOf(parsePitchName('clips.a', 'B#3'))).toBe(60);
    expect(rightOf(parsePitchName('clips.a', 'Cb4'))).toBe(59);
  });

  it('separates a name that is not a pitch from one that sounds out of range', () => {
    expect(parsePitchName('clips.a', 'H4')).toEqual(
      E.left([notationError('clips.a', { kind: 'invalid-pitch-name', text: 'H4' })]),
    );
    expect(parsePitchName('clips.a', 'C9')).toEqual(
      E.left([notationError('clips.a', { kind: 'invalid-pitch-name', text: 'C9' })]),
    );
    expect(parsePitchName('clips.a', 'Cb0')).toEqual(
      E.left([
        notationError('clips.a', { kind: 'pitch-out-of-range', token: 'Cb0', name: 'Cb0' }),
      ]),
    );
    expect(parsePitchName('clips.a', 'B#8')).toEqual(
      E.left([
        notationError('clips.a', { kind: 'pitch-out-of-range', token: 'B#8', name: 'B#8' }),
      ]),
    );
  });
});

describe('parseKeyName', () => {
  it('reads a root and a mode, accidentals wrapping to a pitch class', () => {
    expect(rightOf(parseKeyName('key', 'A minor'))).toEqual({ root: 9, mode: 'minor' });
    expect(rightOf(parseKeyName('key', 'F# major'))).toEqual({ root: 6, mode: 'major' });
    expect(rightOf(parseKeyName('key', 'Bb minor'))).toEqual({ root: 10, mode: 'minor' });
    expect(rightOf(parseKeyName('key', 'Cb major'))).toEqual({ root: 11, mode: 'major' });
    expect(parseKeyName('key', 'A dorian')).toEqual(
      E.left([notationError('key', { kind: 'invalid-key-name', text: 'A dorian' })]),
    );
  });
});

describe('parseChordSymbol', () => {
  it('reads root, quality, and slash bass; no suffix is the plain triad', () => {
    expect(rightOf(parseChordSymbol('chords[0]', 'Am7'))).toEqual({
      root: 9,
      quality: 'm7',
      bass: O.none,
    });
    expect(rightOf(parseChordSymbol('chords[0]', 'C'))).toEqual({
      root: 0,
      quality: 'major',
      bass: O.none,
    });
    expect(rightOf(parseChordSymbol('chords[0]', 'F#m7b5'))).toEqual({
      root: 6,
      quality: 'm7b5',
      bass: O.none,
    });
    expect(rightOf(parseChordSymbol('chords[0]', 'Bbmaj7'))).toEqual({
      root: 10,
      quality: 'maj7',
      bass: O.none,
    });
    expect(rightOf(parseChordSymbol('chords[0]', 'C/E'))).toEqual({
      root: 0,
      quality: 'major',
      bass: O.some(4),
    });
    expect(rightOf(parseChordSymbol('chords[0]', 'Am/Gb'))).toEqual({
      root: 9,
      quality: 'm',
      bass: O.some(6),
    });
  });

  it('rejects a quality outside the version 1 list and garbage alike', () => {
    const bad = ['Cxyz', 'Cmaj', 'Hm', 'C/', 'C/E/G', 'N.C.', '.', 'cm', 'C13'];
    bad.forEach((text) => {
      expect(parseChordSymbol('chords[0]', text)).toEqual(
        E.left([notationError('chords[0]', { kind: 'invalid-chord-symbol', text })]),
      );
    });
  });
});

describe('NOTATION_DURATIONS', () => {
  it('states every legal duration in whole ticks at PPQ 480', () => {
    expect(NOTATION_DURATIONS.map((duration) => [duration.spelling, duration.ticks])).toEqual([
      ['1n', 1920],
      ['1n.', 2880],
      ['2n', 960],
      ['2n.', 1440],
      ['4n', 480],
      ['4n.', 720],
      ['8n', 240],
      ['8n.', 360],
      ['16n', 120],
      ['16n.', 180],
      ['32n', 60],
      ['32n.', 90],
      ['2t', 640],
      ['4t', 320],
      ['8t', 160],
      ['16t', 80],
    ]);
  });
});
