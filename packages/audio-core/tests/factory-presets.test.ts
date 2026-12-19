import type {
  Arpeggio,
  DutyEnvelope,
  PitchEnvelope,
  Preset,
  Vibrato,
  VolumeEnvelope,
} from '@kvadrat/domain/preset';
import {
  parseArpeggio,
  parseDutyEnvelope,
  parsePitchEnvelope,
  parseVibrato,
  parseVolumeEnvelope,
} from '@kvadrat/domain/preset';
import { parseIdentifier } from '@kvadrat/domain/primitives';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import type { FactoryPresetCategory } from '../src/factory-presets.js';
import {
  FACTORY_PRESET_CATEGORIES,
  FACTORY_PRESET_ENTRIES,
  FACTORY_PRESETS,
} from '../src/factory-presets.js';

/**
 * The names the repository examples already reference (`docs/json-format.md`
 * section 7). They must exist in the factory list, or the examples change in
 * the same pull request; this test is what keeps the first half true.
 */
const FIXTURE_NAMES: readonly string[] = [
  'square-lead',
  'pulse-arp',
  'soft-pad',
  'triangle-bass',
];

/**
 * How many presets each category holds. The counts are the design stated in
 * `docs/factory-presets.md`: melody first, then the inorganic backing a
 * technopop song is built from, with effects and chip percussion last.
 */
const CATEGORY_COUNTS: Readonly<Record<FactoryPresetCategory, number>> = {
  lead: 12,
  arp: 10,
  bass: 10,
  pad: 8,
  pluck: 8,
  fx: 8,
  percussion: 8,
};

/**
 * The right side of a parse that must succeed, naming the preset and the
 * part when it does not, so a failure points at one envelope rather than at
 * the whole catalog.
 */
const rightOf = <Value>(what: string, result: Either<unknown, Value>): Value => {
  if (E.isLeft(result)) {
    throw new Error(`${what} did not parse: ${JSON.stringify(result.left)}`);
  }
  return result.right;
};

/**
 * Every part of one preset, parsed again through the domain parsers. The
 * catalog is built through those parsers, so this is not an independent
 * oracle for the rules; it is the check that no preset was assembled around
 * them, and that what a project stores is what the parsers accept back.
 */
const reparsed = (preset: Preset): Preset => ({
  name: rightOf(preset.name, parseIdentifier(preset.name)),
  voice:
    preset.voice.kind === 'pulse'
      ? {
          kind: 'pulse',
          duty: preset.voice.duty,
          dutyEnvelope: O.map((envelope: DutyEnvelope) =>
            rightOf(
              `${preset.name} dutyEnvelope`,
              parseDutyEnvelope(envelope.values, envelope.loopStart),
            ),
          )(preset.voice.dutyEnvelope),
        }
      : preset.voice,
  volumeEnvelope: O.map((envelope: VolumeEnvelope) =>
    rightOf(
      `${preset.name} volumeEnvelope`,
      parseVolumeEnvelope(envelope.values, envelope.loopStart),
    ),
  )(preset.volumeEnvelope),
  pitchEnvelope: O.map((envelope: PitchEnvelope) =>
    rightOf(
      `${preset.name} pitchEnvelope`,
      parsePitchEnvelope(envelope.values, envelope.loopStart),
    ),
  )(preset.pitchEnvelope),
  arpeggio: O.map((arpeggio: Arpeggio) =>
    rightOf(
      `${preset.name} arpeggio`,
      parseArpeggio(arpeggio.semitones, arpeggio.framesPerStep),
    ),
  )(preset.arpeggio),
  vibrato: O.map(
    (vibrato: Vibrato) =>
      rightOf(
        `${preset.name} vibrato`,
        parseVibrato(vibrato.delayFrames, vibrato.rateHz, vibrato.depthCents),
      ),
  )(preset.vibrato),
});

/**
 * The presets of one category, in slot order.
 */
const presetsOf = (category: FactoryPresetCategory): readonly Preset[] =>
  FACTORY_PRESET_ENTRIES.filter((entry) => entry.category === category).map(
    (entry) => entry.preset,
  );

describe('factory presets', () => {
  it('holds exactly the 64 presets of the factory slots, entries and presets alike', () => {
    expect(FACTORY_PRESETS).toHaveLength(64);
    expect(FACTORY_PRESET_ENTRIES).toHaveLength(64);
    expect(FACTORY_PRESETS).toEqual(FACTORY_PRESET_ENTRIES.map((entry) => entry.preset));
  });

  it('names every preset once, in kebab-case, so a reference is never ambiguous', () => {
    const names = FACTORY_PRESETS.map((preset) => preset.name);
    expect(new Set(names).size).toBe(64);
    names.forEach((name) => {
      expect(name).toMatch(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/);
    });
  });

  it('contains the names the repository examples already use', () => {
    const names = FACTORY_PRESETS.map((preset) => preset.name);
    FIXTURE_NAMES.forEach((name) => {
      expect(names).toContain(name);
    });
  });

  it('puts square-lead in slot 0, the slot a padded or default track names', () => {
    expect(FACTORY_PRESETS[0]?.name).toBe('square-lead');
  });

  it('parses every preset back through the domain parsers unchanged', () => {
    FACTORY_PRESETS.forEach((preset) => {
      expect(reparsed(preset)).toEqual(preset);
    });
  });

  it('balances the categories as documented, in contiguous slot ranges', () => {
    FACTORY_PRESET_CATEGORIES.forEach((category) => {
      expect(presetsOf(category)).toHaveLength(CATEGORY_COUNTS[category]);
    });
    expect(FACTORY_PRESET_ENTRIES.map((entry) => entry.category)).toEqual(
      FACTORY_PRESET_CATEGORIES.flatMap((category) =>
        Array.from({ length: CATEGORY_COUNTS[category] }, () => category),
      ),
    );
  });

  it('meets the catalog rules a shell injects it under: at most 64, no name twice', () => {
    // `createFactoryPresetCatalog` in project-format refuses more than the
    // 64 factory slots and a repeated name, and nothing else. Audio-core
    // does not depend on project-format, so the rules are stated here and
    // the injection itself belongs to the shell that wires the two together.
    expect(FACTORY_PRESETS.length).toBeLessThanOrEqual(64);
    const names = FACTORY_PRESETS.map((preset) => preset.name);
    expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual([]);
  });

  it('sounds every voice and every duty cycle somewhere in the set', () => {
    expect(new Set(FACTORY_PRESETS.map((preset) => preset.voice.kind))).toEqual(
      new Set(['pulse', 'triangle', 'noise']),
    );
    const duties = FACTORY_PRESETS.flatMap((preset) =>
      preset.voice.kind === 'pulse'
        ? [
            preset.voice.duty,
            ...(O.isSome(preset.voice.dutyEnvelope) ? preset.voice.dutyEnvelope.value.values : []),
          ]
        : [],
    );
    expect(new Set(duties)).toEqual(new Set([12.5, 25, 50, 75]));
  });

  it('gives every arp preset an arpeggio, in major, minor, and neutral shapes', () => {
    const arps = presetsOf('arp');
    arps.forEach((preset) => {
      expect(O.isSome(preset.arpeggio)).toBe(true);
    });
    const shapes = arps.flatMap((preset) =>
      O.isSome(preset.arpeggio) ? [preset.arpeggio.value.semitones.join(',')] : [],
    );
    expect(shapes).toContain('0,4,7,12');
    expect(shapes).toContain('0,3,7,12');
    expect(shapes).toContain('0,12');
  });

  it('decays every percussion preset to silence on its own, without a loop', () => {
    presetsOf('percussion').forEach((preset) => {
      if (O.isNone(preset.volumeEnvelope)) {
        throw new Error(`${preset.name} has no volume envelope to decay with`);
      }
      const envelope = preset.volumeEnvelope.value;
      expect(O.isNone(envelope.loopStart)).toBe(true);
      expect(envelope.values[envelope.values.length - 1]).toBe(0);
      expect(Math.max(...envelope.values)).toBeGreaterThan(0);
    });
  });

  it('never states a wholly silent volume envelope', () => {
    FACTORY_PRESETS.forEach((preset) => {
      if (O.isSome(preset.volumeEnvelope)) {
        expect(Math.max(...preset.volumeEnvelope.value.values)).toBeGreaterThan(0);
      }
    });
  });

  it('keeps noise out of the melodic categories, where a written pitch must sound', () => {
    (['lead', 'arp', 'bass', 'pad', 'pluck'] as const).forEach((category) => {
      presetsOf(category).forEach((preset) => {
        expect(preset.voice.kind).not.toBe('noise');
      });
    });
  });
});
