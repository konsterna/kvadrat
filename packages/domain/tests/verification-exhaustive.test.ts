import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import type { DomainError } from '../src/errors.ts';
import type { ChordQuality, ChordSlot, KeyMode } from '../src/music.ts';
import {
  barTicks,
  barsToTicks,
  beatTicks,
  DRUM_SOUNDS,
  parsePitchClass,
  parseTimeSignature,
  pitchClassOf,
  swingDelayTicks,
} from '../src/music.ts';
import type { DelayDivision } from '../src/preset.ts';
import { DUTY_CYCLES, parseDutyCycle, parseVolumeEnvelope } from '../src/preset.ts';
import {
  parseBarCount,
  parseBarNumber,
  parseDurationTicks,
  parsePan,
  parsePercent,
  parsePitch,
  parsePresetSlot,
  parseSwing,
  parseTempo,
  parseTick,
  parseVelocity,
  PPQ,
} from '../src/primitives.ts';
import { createProject } from '../src/project.ts';
import { parseTrackIndex, TRACK_COUNT } from '../src/track-index.ts';
import { drumClip, emptyData, parts, sectionOf, unwrap } from './project-fixtures.ts';
import { LEGAL_METERS } from './verification-support.ts';

/**
 * Exhaustive verification, `docs/verification.md` propositions E1 to
 * E8. Where the domain is finite and small (96 meters, 16 durations,
 * 19 chord qualities, 12 pitch classes, 101 swing values, the integer
 * bounds, 128 envelope lengths) sampling is a weaker statement than
 * the one available, so these tests enumerate. An enumerated check is
 * a proof over the domain it enumerates, and over nothing wider: the
 * meter test proves every meter, not every song in one.
 *
 * The duration spellings and drum step counts are the JSON format's
 * vocabulary. Their grammar belongs to `packages/project-format` and
 * is verified there; what the domain owns, and what is checked here,
 * is that PPQ 480 and the bar formula make every one of them a whole
 * number of ticks.
 */

/**
 * The version 1 chord qualities, with completeness left to the
 * compiler: adding a quality to the union without adding it here
 * makes `Missing` a real type and the assignment below an error.
 */
const CHORD_QUALITIES = [
  'major',
  'm',
  'maj7',
  'm7',
  '7',
  'm7b5',
  'dim',
  'dim7',
  'aug',
  'sus2',
  'sus4',
  '6',
  'm6',
  '9',
  'm9',
  'maj9',
  'add9',
  '5',
  'mMaj7',
] as const satisfies readonly ChordQuality[];

/** Qualities in the union but not in the list above. There are none. */
type MissingQuality = Exclude<ChordQuality, (typeof CHORD_QUALITIES)[number]>;

const qualitiesComplete: MissingQuality extends never ? true : never = true;

/**
 * The duration set as `docs/json-format.md` section 4 spells it: plain
 * and dotted values from whole to thirty-second, and the four
 * triplets, with the ticks each must be at PPQ 480.
 */
const DURATIONS: readonly (readonly [string, number])[] = [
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
];

describe('E1: every legal meter is exact, and only the legal meters parse', () => {
  it('accepts a numerator and denominator exactly when the meter is legal', () => {
    Array.from({ length: 38 }, (_, index) => index - 2).forEach((numerator) => {
      Array.from({ length: 16 }, (_, index) => index + 1).forEach((denominator) => {
        const legal =
          numerator >= 1 &&
          numerator <= 32 &&
          (denominator === 2 || denominator === 4 || denominator === 8);
        expect(E.isRight(parseTimeSignature(numerator, denominator))).toBe(legal);
      });
    });
    expect(LEGAL_METERS).toHaveLength(96);
  });

  it('gives every meter whole beat and bar ticks, bars adding up', () => {
    LEGAL_METERS.forEach((signature) => {
      expect(beatTicks(signature)).toBe((4 * PPQ) / signature.denominator);
      expect(Number.isSafeInteger(beatTicks(signature))).toBe(true);
      expect(barTicks(signature)).toBe(signature.numerator * beatTicks(signature));
      expect(Number.isSafeInteger(barTicks(signature))).toBe(true);
      [0, 1, 2, 32, 64, 512].forEach((bars) => {
        expect(barsToTicks(signature, bars)).toBe(bars * barTicks(signature));
      });
      // The longest song in the longest meter is nowhere near losing a
      // whole tick, which is what the safe-integer brands promise.
      expect(Number.isSafeInteger(barsToTicks(signature, 512))).toBe(true);
    });
  });

  it('divides every bar into whole sixteenth and thirty-second drum steps', () => {
    LEGAL_METERS.forEach((signature) => {
      const bar = barTicks(signature);
      expect(bar % (PPQ / 4)).toBe(0);
      expect(bar % (PPQ / 8)).toBe(0);
      expect(bar / (PPQ / 4)).toBe((signature.numerator * 16) / signature.denominator);
      expect(bar / (PPQ / 8)).toBe((signature.numerator * 32) / signature.denominator);
      // The schema caps a step string at 512, the thirty-second count
      // of 32/2; no legal bar may need a longer one.
      expect(bar / (PPQ / 8)).toBeLessThanOrEqual(512);
    });
  });

  it('accepts one chord slot or one per beat in every meter, and no other count', () => {
    const base = emptyData();
    const chord: ChordSlot = {
      kind: 'chord',
      chord: { root: 9, quality: 'm', bass: O.none },
    };
    LEGAL_METERS.forEach((signature) => {
      Array.from({ length: 35 }, (_, slots) => slots).forEach((slots) => {
        const result = createProject({
          ...base,
          timeSignature: signature,
          ...parts([
            {
              ...sectionOf('Verse', 1),
              chords: O.some([Array.from({ length: slots }, () => chord)]),
            },
          ]),
        });
        expect(E.isRight(result)).toBe(slots === 1 || slots === signature.numerator);
        if (E.isLeft(result)) {
          expect(result.left).toEqual({ kind: 'chord-slot-count', slots });
        }
      });
    });
  });
});

describe('E2: the duration set is whole ticks at PPQ 480', () => {
  it('derives every spelling from PPQ, with no rounding anywhere', () => {
    const whole = 4 * PPQ;
    const derived = new Map<string, number>([
      ...[1, 2, 4, 8, 16, 32].flatMap((divisor): readonly (readonly [string, number])[] => [
        [`${String(divisor)}n`, whole / divisor],
        [`${String(divisor)}n.`, (whole / divisor) * 1.5],
      ]),
      // Three triplets of a value fill the value above it: three 8t
      // are one quarter.
      ...[2, 4, 8, 16].map(
        (divisor): readonly [string, number] => [
          `${String(divisor)}t`,
          whole / (divisor / 2) / 3,
        ],
      ),
    ]);
    expect(DURATIONS).toHaveLength(16);
    DURATIONS.forEach(([spelling, ticks]) => {
      expect(derived.get(spelling)).toBe(ticks);
      expect(Number.isSafeInteger(ticks)).toBe(true);
      expect(parseDurationTicks(ticks)).toEqual(E.right(ticks));
    });
  });

  it('keeps every delay division inside the duration set', () => {
    const divisions: readonly DelayDivision[] = ['4n', '8n', '8n.', '16n', '8t'];
    const spellings = new Set(DURATIONS.map(([spelling]) => spelling));
    divisions.forEach((division) => {
      expect(spellings.has(division)).toBe(true);
    });
  });
});

describe('E3: chord qualities, roots, basses, and keys', () => {
  it('accepts every quality on every root, with and without a slash bass', () => {
    expect(qualitiesComplete).toBe(true);
    expect(CHORD_QUALITIES).toHaveLength(19);
    const base = emptyData();
    CHORD_QUALITIES.forEach((quality) => {
      const bars = Array.from({ length: 12 }, (_, root): readonly ChordSlot[] => [
        {
          kind: 'chord',
          chord: {
            root: unwrap(parsePitchClass(root)),
            quality,
            bass:
              root % 2 === 0 ? O.none : O.some(unwrap(parsePitchClass((root + 4) % 12))),
          },
        },
      ]);
      expect(
        E.isRight(
          createProject({
            ...base,
            ...parts([{ ...sectionOf('Verse', 12), chords: O.some(bars) }]),
          }),
        ),
      ).toBe(true);
    });
  });

  it('accepts every key: twelve roots, both modes', () => {
    const base = emptyData();
    const modes: readonly KeyMode[] = ['major', 'minor'];
    modes.forEach((mode) => {
      Array.from({ length: 12 }, (_, root) => root).forEach((root) => {
        expect(
          E.isRight(
            createProject({
              ...base,
              key: O.some({ root: unwrap(parsePitchClass(root)), mode }),
            }),
          ),
        ).toBe(true);
      });
    });
  });
});

describe('E4: pitches and pitch classes', () => {
  it('reads the class of every pitch, octaves agreeing', () => {
    Array.from({ length: 119 - 12 + 1 }, (_, index) => index + 12).forEach((pitch) => {
      expect(pitchClassOf(unwrap(parsePitch(pitch)))).toBe(pitch % 12);
      if (pitch + 12 <= 119) {
        expect(pitchClassOf(unwrap(parsePitch(pitch + 12)))).toBe(
          pitchClassOf(unwrap(parsePitch(pitch))),
        );
      }
    });
  });
});

describe('E5: swing, duty cycles, and drum sounds', () => {
  it('delays the odd sixteenth monotonically, straight to triplet', () => {
    const delays = Array.from({ length: 101 }, (_, swing) =>
      swingDelayTicks(unwrap(parseSwing(swing))),
    );
    expect(delays[0]).toBe(0);
    expect(delays[100]).toBe(40);
    delays.forEach((delay, swing) => {
      // The odd sixteenth starts halfway through a 240-tick eighth and
      // never reaches the next eighth: swing bends time, it does not
      // reorder it.
      expect(PPQ / 4 + delay).toBeGreaterThanOrEqual(PPQ / 4);
      expect(PPQ / 4 + delay).toBeLessThan(PPQ / 2);
      if (swing > 0) {
        expect(delay).toBeGreaterThan(delays[swing - 1] ?? 0);
      }
    });
    // At 100 the odd sixteenth sits two thirds through the eighth, the
    // last eighth-note triplet position.
    expect(PPQ / 4 + (delays[100] ?? 0)).toBe((PPQ / 2) * (2 / 3));
  });

  it('has four duty cycles and refuses the values between them', () => {
    expect(DUTY_CYCLES).toEqual([12.5, 25, 50, 75]);
    Array.from({ length: 201 }, (_, index) => index / 2).forEach((value) => {
      expect(E.isRight(parseDutyCycle(value))).toBe(
        value === 12.5 || value === 25 || value === 50 || value === 75,
      );
    });
  });

  it('places every drum sound in a clip, in one project', () => {
    const base = emptyData();
    expect(new Set(DRUM_SOUNDS).size).toBe(12);
    expect(
      E.isRight(
        createProject({
          ...base,
          clips: [
            drumClip(
              'drums-a',
              1,
              DRUM_SOUNDS.map((sound, index) => [sound, index * 120] as const),
            ),
          ],
        }),
      ),
    ).toBe(true);
  });
});

describe('E6: integer primitives accept exactly their range', () => {
  it('judges every integer around every bound, and never rounds', () => {
    const fields: readonly {
      readonly name: string;
      readonly min: number;
      readonly max: number;
      readonly parse: (value: number) => Either<DomainError, number>;
    }[] = [
      { name: 'tempo', min: 40, max: 240, parse: parseTempo },
      { name: 'swing', min: 0, max: 100, parse: parseSwing },
      { name: 'velocity', min: 1, max: 127, parse: parseVelocity },
      { name: 'percent', min: 0, max: 100, parse: parsePercent },
      { name: 'pan', min: -100, max: 100, parse: parsePan },
      { name: 'barCount', min: 1, max: 64, parse: parseBarCount },
      { name: 'barNumber', min: 1, max: 64, parse: parseBarNumber },
      { name: 'presetSlot', min: 0, max: 255, parse: parsePresetSlot },
      { name: 'pitch', min: 12, max: 119, parse: parsePitch },
      { name: 'pitchClass', min: 0, max: 11, parse: parsePitchClass },
    ];
    fields.forEach(({ name, min, max, parse }) => {
      Array.from({ length: max - min + 7 }, (_, index) => min - 3 + index).forEach((value) => {
        expect(parse(value)).toEqual(
          value >= min && value <= max
            ? E.right(value)
            : E.left({ kind: 'out-of-range', field: name, value, min, max }),
        );
      });
      [min + 0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY].forEach(
        (value) => {
          const result = parse(value);
          expect(E.isLeft(result) && result.left.kind).toBe('not-an-integer');
        },
      );
      // A huge integer is out of range, not a rounding accident.
      expect(E.isLeft(parse(Number.MAX_SAFE_INTEGER))).toBe(true);
      expect(E.isLeft(parse(2 ** 60))).toBe(true);
    });
  });

  it('bounds ticks and durations by the safe integers', () => {
    expect(parseTick(0)).toEqual(E.right(0));
    expect(parseTick(Number.MAX_SAFE_INTEGER)).toEqual(E.right(Number.MAX_SAFE_INTEGER));
    expect(E.isLeft(parseTick(Number.MAX_SAFE_INTEGER + 1))).toBe(true);
    expect(E.isLeft(parseTick(-1))).toBe(true);
    // A duration of zero is unrepresentable.
    expect(E.isLeft(parseDurationTicks(0))).toBe(true);
    expect(parseDurationTicks(1)).toEqual(E.right(1));
  });

  it('has exactly eight track indexes', () => {
    Array.from({ length: 15 }, (_, index) => index - 3).forEach((value) => {
      expect(E.isRight(parseTrackIndex(value))).toBe(value >= 0 && value < TRACK_COUNT);
    });
  });
});

describe('E7: envelope lengths and loop starts', () => {
  it('accepts 1 to 128 frames with the loop inside, and nothing else', () => {
    Array.from({ length: 130 }, (_, length) => length).forEach((length) => {
      const values = Array.from({ length }, () => 15);
      expect(E.isRight(parseVolumeEnvelope(values, O.none))).toBe(length >= 1 && length <= 128);
      if (length >= 1 && length <= 128) {
        expect(E.isRight(parseVolumeEnvelope(values, O.some(0)))).toBe(true);
        expect(E.isRight(parseVolumeEnvelope(values, O.some(length - 1)))).toBe(true);
        expect(parseVolumeEnvelope(values, O.some(length))).toEqual(
          E.left({ kind: 'envelope-loop-out-of-range', loopStart: length, length }),
        );
        expect(E.isLeft(parseVolumeEnvelope(values, O.some(-1)))).toBe(true);
        expect(E.isLeft(parseVolumeEnvelope(values, O.some(0.5)))).toBe(true);
      }
    });
  });
});

describe('E8: counts at their limits', () => {
  it('accepts the longest song in the longest and shortest meters', () => {
    const base = emptyData();
    const sections = Array.from({ length: 8 }, (_, index) => sectionOf(`S${String(index)}`, 64));
    [{ numerator: 32, denominator: 2 } as const, { numerator: 1, denominator: 8 } as const].forEach(
      (timeSignature) => {
        expect(E.isRight(createProject({ ...base, timeSignature, ...parts(sections, [], timeSignature) }))).toBe(true);
        expect(
          createProject({
            ...base,
            timeSignature,
            ...parts([...sections, sectionOf('One too many', 1)], [], timeSignature),
          }),
        ).toEqual(E.left({ kind: 'song-too-long', bars: 513 }));
      },
    );
  });
});
