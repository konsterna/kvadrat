import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import type { Preset, PresetSlotState } from '../src/preset.ts';
import type { ProjectData } from '../src/project.ts';
import { createProject } from '../src/project.ts';
import { emptyData, id, noteClip } from './project-fixtures.ts';

/**
 * Counterexamples found while stating the propositions in
 * `docs/verification.md`, kept as regression tests.
 *
 * Both came from the same gap: a few domain values carry their bound in
 * a parser but not in their type. `TimeSignature.numerator` is a bare
 * number, and envelope, arpeggio, and vibrato values are bare numbers
 * inside their records, so a caller can write a literal that no parser
 * would have accepted. Branded primitives cannot be bypassed that way;
 * these could, and `createProject` did not look. A zero numerator with
 * a clip present was worse than accepted: the bar-length formula threw,
 * so an `Either` API threw for input its type allows.
 *
 * The fix is at the project boundary, not a new brand: `createProject`
 * judges the meter before anything derives a bar length from it, and
 * judges an occupied preset slot through the same parsers a format
 * layer uses. Values that came through those parsers are unaffected.
 */

/** A preset with no expression, to state one broken value at a time. */
const plainPreset: Preset = {
  name: id('plain'),
  voice: { kind: 'pulse', duty: 50, dutyEnvelope: O.none },
  volumeEnvelope: O.none,
  pitchEnvelope: O.none,
  arpeggio: O.none,
  vibrato: O.none,
};

/** Fresh project data with one preset in slot 0. */
const withPreset = (preset: Preset): ProjectData => ({
  ...emptyData(),
  presets: emptyData().presets.map((slot, index): PresetSlotState =>
    index === 0 ? { kind: 'occupied', preset } : slot,
  ),
});

describe('a meter no parser would accept', () => {
  it('is an error as data, never a throw, even with clips to measure', () => {
    expect(
      createProject({
        ...emptyData(),
        timeSignature: { numerator: 0, denominator: 4 },
        clips: [noteClip('lead-a', 1)],
      }),
    ).toEqual(E.left({ kind: 'invalid-time-signature', numerator: 0, denominator: 4 }));
  });

  it('is refused above the bound and when fractional, clips or not', () => {
    expect(
      createProject({ ...emptyData(), timeSignature: { numerator: 33, denominator: 8 } }),
    ).toEqual(E.left({ kind: 'invalid-time-signature', numerator: 33, denominator: 8 }));
    expect(
      createProject({ ...emptyData(), timeSignature: { numerator: 3.5, denominator: 4 } }),
    ).toEqual(E.left({ kind: 'invalid-time-signature', numerator: 3.5, denominator: 4 }));
  });
});

describe('preset values no parser would accept', () => {
  it('refuses a volume frame outside 4 bits, with the parser error', () => {
    expect(
      createProject(
        withPreset({
          ...plainPreset,
          volumeEnvelope: O.some({ values: [15, 16], loopStart: O.none }),
        }),
      ),
    ).toEqual(
      E.left({
        kind: 'out-of-range',
        field: 'volumeEnvelope.values',
        value: 16,
        min: 0,
        max: 15,
      }),
    );
  });

  it('refuses an envelope loop start at or past the end', () => {
    expect(
      createProject(
        withPreset({
          ...plainPreset,
          pitchEnvelope: O.some({ values: [0, 100], loopStart: O.some(2) }),
        }),
      ),
    ).toEqual(E.left({ kind: 'envelope-loop-out-of-range', loopStart: 2, length: 2 }));
  });

  it('refuses an empty duty envelope on a pulse voice', () => {
    expect(
      createProject(
        withPreset({
          ...plainPreset,
          voice: {
            kind: 'pulse',
            duty: 25,
            dutyEnvelope: O.some({ values: [], loopStart: O.none }),
          },
        }),
      ),
    ).toEqual(E.left({ kind: 'empty', field: 'dutyEnvelope.values' }));
  });

  it('refuses an arpeggio and a vibrato outside their bounds', () => {
    expect(
      createProject(
        withPreset({ ...plainPreset, arpeggio: O.some({ semitones: [0], framesPerStep: 2 }) }),
      ),
    ).toEqual(
      E.left({
        kind: 'out-of-range',
        field: 'arpeggio.semitones.length',
        value: 1,
        min: 2,
        max: 16,
      }),
    );
    expect(
      createProject(
        withPreset({
          ...plainPreset,
          vibrato: O.some({ delayFrames: 12, rateHz: 40, depthCents: 35 }),
        }),
      ),
    ).toEqual(
      E.left({ kind: 'out-of-range', field: 'vibrato.rateHz', value: 40, min: 0.5, max: 12 }),
    );
  });

  it('still accepts the same preset with values the parsers accept', () => {
    expect(
      E.isRight(
        createProject(
          withPreset({
            ...plainPreset,
            voice: {
              kind: 'pulse',
              duty: 25,
              dutyEnvelope: O.some({ values: [12.5, 25], loopStart: O.some(1) }),
            },
            volumeEnvelope: O.some({ values: [15, 12, 8], loopStart: O.some(2) }),
            pitchEnvelope: O.some({ values: [0, 100], loopStart: O.none }),
            arpeggio: O.some({ semitones: [0, 12], framesPerStep: 2 }),
            vibrato: O.some({ delayFrames: 12, rateHz: 5.5, depthCents: 35 }),
          }),
        ),
      ),
    ).toBe(true);
  });
});
