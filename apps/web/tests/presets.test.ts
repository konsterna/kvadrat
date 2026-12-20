import { FACTORY_PRESET_ENTRIES, FACTORY_PRESETS } from '@kvadrat/audio-core/factory-presets';
import { applyCommand } from '@kvadrat/domain/commands';
import type { Preset } from '@kvadrat/domain/preset';
import { parsePresetSlot } from '@kvadrat/domain/primitives';
import type { Project } from '@kvadrat/domain/project';
import * as fc from 'fast-check';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import {
  clearPresetCommand,
  defaultEnvelope,
  deleteFrame,
  duplicatePreset,
  envelopeKindsFor,
  envelopeOf,
  envelopeRange,
  filterPresetSlots,
  frameAtPixels,
  freshPresetName,
  insertFrame,
  newPreset,
  paintFrames,
  pixelsForValue,
  presetCommand,
  presetSlotViews,
  renamedPreset,
  valueAtPixels,
  voiceLabel,
  withArpeggio,
  withBaseDuty,
  withEnvelope,
  withLoopStart,
  withVibrato,
  withVoiceKind,
} from '../src/presets/presets';
import { newProjectWithFactoryPresets } from '../src/state/new-project';
import { idOf, unwrap } from './arrange-fixtures';

/** A new project with the 64 factory presets, as the shell makes one. */
const projectOf = (): Project =>
  unwrap(newProjectWithFactoryPresets('Presets', FACTORY_PRESETS));

/** One preset slot, through the parser. */
const slotOf = (value: number) => unwrap(parsePresetSlot(value));

/** The preset a slot holds, where a test states it occupied. */
const presetAt = (project: Project, slot: number): Preset => {
  const state = project.presets[slot];
  if (state?.kind !== 'occupied') {
    throw new Error(`Slot ${String(slot)} was not occupied.`);
  }
  return state.preset;
};

describe('preset browser reading', () => {
  it('states all 256 slots: 64 factory with categories, the rest empty', () => {
    const views = presetSlotViews(projectOf(), FACTORY_PRESET_ENTRIES);
    expect(views).toHaveLength(256);
    expect(views.filter((view) => view.state.kind === 'occupied')).toHaveLength(64);
    expect(views.filter((view) => view.state.kind === 'empty')).toHaveLength(192);
    expect(views[0]?.category).toEqual(O.some('lead'));
    expect(views[63]?.category).toEqual(O.some('percussion'));
    expect(views[64]?.category).toEqual(O.none);
    // A new project's chip tracks all name slot 0.
    expect(views[0]?.usedBy.length).toBeGreaterThan(0);
    expect(views[1]?.usedBy).toEqual([]);
  });

  it('drops the catalog category once a factory preset is edited', () => {
    const project = projectOf();
    const edited = { ...presetAt(project, 0), vibrato: O.none };
    const next = unwrap(applyCommand(project, presetCommand(slotOf(0), edited)));
    const views = presetSlotViews(next, FACTORY_PRESET_ENTRIES);
    // Category is catalog metadata, not project data: an edited slot
    // must not keep claiming the factory filing.
    expect(views[0]?.category).toEqual(O.none);
    expect(filterPresetSlots(views, '', 'custom').map((view) => view.slot)).toEqual([0]);
  });

  it('searches name, voice, and slot number, and filters by filing', () => {
    const views = presetSlotViews(projectOf(), FACTORY_PRESET_ENTRIES);
    expect(filterPresetSlots(views, 'square-lead', 'all').map((v) => v.slot)).toEqual([0]);
    expect(filterPresetSlots(views, 'SQUARE', 'all').length).toBeGreaterThan(1);
    expect(filterPresetSlots(views, 'triangle', 'all').every(
      (v) => v.state.kind === 'occupied' && v.state.preset.voice.kind === 'triangle',
    )).toBe(true);
    expect(filterPresetSlots(views, '200', 'all').map((v) => v.slot)).toEqual([200]);
    expect(filterPresetSlots(views, '', 'empty')).toHaveLength(192);
    expect(filterPresetSlots(views, '', 'occupied')).toHaveLength(64);
    expect(filterPresetSlots(views, '', 'lead')).toHaveLength(12);
    expect(filterPresetSlots(views, 'no-such-preset', 'all')).toEqual([]);
    expect(filterPresetSlots(views, '  ', 'all')).toHaveLength(256);
  });

  it('labels voices with the duty only where duty exists', () => {
    const project = projectOf();
    expect(voiceLabel(presetAt(project, 0))).toBe('pulse 50%');
    expect(voiceLabel(withVoiceKind(presetAt(project, 0), 'triangle'))).toBe('triangle');
    expect(voiceLabel(withVoiceKind(presetAt(project, 0), 'noise'))).toBe('noise');
  });
});

describe('envelope geometry', () => {
  it('states the domain ranges, duty included', () => {
    expect(envelopeRange('volume')).toEqual({ min: 0, max: 15, unit: 'level' });
    expect(envelopeRange('pitch')).toEqual({ min: -2400, max: 2400, unit: 'cents' });
    expect(envelopeRange('duty')).toEqual({ min: 12.5, max: 75, unit: 'percent' });
  });

  it('reads a frame from pixels, clamped to the frames that stand', () => {
    expect(frameAtPixels(0, 100, 4)).toBe(0);
    expect(frameAtPixels(26, 100, 4)).toBe(1);
    expect(frameAtPixels(99, 100, 4)).toBe(3);
    expect(frameAtPixels(-50, 100, 4)).toBe(0);
    expect(frameAtPixels(500, 100, 4)).toBe(3);
    expect(frameAtPixels(10, 0, 4)).toBe(0);
  });

  it('reads values from pixels: whole levels, drag cents, real duties only', () => {
    expect(valueAtPixels('volume', 0, 100)).toBe(15);
    expect(valueAtPixels('volume', 100, 100)).toBe(0);
    expect(valueAtPixels('volume', 50, 100)).toBe(8);
    expect(valueAtPixels('pitch', 50, 100)).toBe(0);
    expect(valueAtPixels('pitch', 0, 100)).toBe(2400);
    expect(valueAtPixels('pitch', 100, 100)).toBe(-2400);
    // A drag states pitch to ten cents; the numeric field states one.
    expect(valueAtPixels('pitch', 37, 100) % 10).toBe(0);
    expect([12.5, 25, 50, 75]).toContain(valueAtPixels('duty', 63, 100));
    expect(valueAtPixels('duty', 0, 100)).toBe(75);
    expect(valueAtPixels('duty', 100, 100)).toBe(12.5);
  });

  it('places a value back where the pointer read it, within a step', () => {
    expect(pixelsForValue('volume', 15, 100)).toBe(0);
    expect(pixelsForValue('volume', 0, 100)).toBe(100);
    expect(pixelsForValue('pitch', 0, 100)).toBe(50);
    expect(pixelsForValue('duty', 75, 100)).toBe(0);
  });

  it('paints stated frames once, last edit winning, nothing else moving', () => {
    expect(paintFrames([15, 12, 10, 10], [
      { frame: 1, value: 5 },
      { frame: 1, value: 7 },
      { frame: 9, value: 1 },
      { frame: -1, value: 1 },
    ])).toEqual([15, 7, 10, 10]);
  });

  it('never loses an unpainted frame or a length, over generated drags', () => {
    void fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 15 }), { minLength: 1, maxLength: 128 }),
        fc.array(
          fc.record({
            frame: fc.integer({ min: -4, max: 132 }),
            value: fc.integer({ min: 0, max: 15 }),
          }),
          { maxLength: 40 },
        ),
        (values, edits) => {
          const painted = paintFrames(values, edits);
          const touched = new Set(edits.map((edit) => edit.frame));
          return (
            painted.length === values.length &&
            values.every((value, index) => touched.has(index) || painted[index] === value)
          );
        },
      ),
      { seed: 20261220, numRuns: 300 },
    );
  }, 30000);
});

describe('envelope editing over the exact frame array', () => {
  it('offers duty only to a pulse, and reads each envelope whole', () => {
    const pulse = presetAt(projectOf(), 0);
    expect(envelopeKindsFor(pulse)).toEqual(['volume', 'pitch', 'duty']);
    expect(envelopeKindsFor(withVoiceKind(pulse, 'noise'))).toEqual(['volume', 'pitch']);
    expect(O.isSome(envelopeOf(pulse, 'volume'))).toBe(true);
    expect(envelopeOf(withVoiceKind(pulse, 'triangle'), 'duty')).toEqual(O.none);
  });

  it('replaces an envelope through the domain parser, refusals as data', () => {
    const pulse = presetAt(projectOf(), 0);
    const done = unwrap(withEnvelope(pulse, 'volume', O.some({
      values: [15, 3], loopStart: O.some(1),
    })));
    expect(envelopeOf(done, 'volume')).toEqual(O.some({ values: [15, 3], loopStart: O.some(1) }));
    expect(withEnvelope(pulse, 'volume', O.some({ values: [16], loopStart: O.none })))
      .toEqual(E.left({
        kind: 'out-of-range', field: 'volumeEnvelope.values', value: 16, min: 0, max: 15,
      }));
    expect(E.isLeft(withEnvelope(pulse, 'pitch', O.some({
      values: Array.from({ length: 129 }, () => 0), loopStart: O.none,
    })))).toBe(true);
    expect(E.isLeft(withEnvelope(pulse, 'duty', O.some({ values: [30], loopStart: O.none }))))
      .toBe(true);
    expect(E.isLeft(withEnvelope(withVoiceKind(pulse, 'noise'), 'duty', O.some({
      values: [50], loopStart: O.none,
    })))).toBe(true);
    expect(envelopeOf(unwrap(withEnvelope(pulse, 'volume', O.none)), 'volume')).toEqual(O.none);
  });

  it('states a starting envelope per kind, duty from the base duty', () => {
    const pulse = withBaseDuty(presetAt(projectOf(), 0), 25);
    expect(defaultEnvelope(pulse, 'duty').values).toEqual([25]);
    expect(defaultEnvelope(pulse, 'pitch').values).toEqual([0]);
    expect(defaultEnvelope(pulse, 'volume').values.length).toBeGreaterThan(1);
  });

  it('inserts and deletes frames, the loop start following its frame', () => {
    const envelope = { values: [15, 12, 10, 8], loopStart: O.some(2) };
    // Inserting after frame 0 pushes the loop frame one place later.
    expect(insertFrame(envelope, 0)).toEqual({
      values: [15, 15, 12, 10, 8], loopStart: O.some(3),
    });
    // Inserting at the end leaves the loop where it stood.
    expect(insertFrame(envelope, 3).loopStart).toEqual(O.some(2));
    expect(deleteFrame(envelope, 0)).toEqual({ values: [12, 10, 8], loopStart: O.some(1) });
    // Deleting the loop frame itself loops from the frame that takes
    // its place, or the new last frame where none does.
    expect(deleteFrame(envelope, 2)).toEqual({ values: [15, 12, 8], loopStart: O.some(2) });
    expect(deleteFrame({ values: [15, 12], loopStart: O.some(1) }, 1))
      .toEqual({ values: [15], loopStart: O.some(0) });
    expect(deleteFrame({ values: [15, 12], loopStart: O.none }, 0))
      .toEqual({ values: [12], loopStart: O.none });
    expect(withLoopStart(envelope, O.none).loopStart).toEqual(O.none);
  });

  it('keeps a loop start inside the frames over generated edits', () => {
    void fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 15 }), { minLength: 2, maxLength: 32 }),
        fc.nat({ max: 31 }),
        fc.nat({ max: 31 }),
        (values, loop, frame) => {
          const envelope = { values, loopStart: O.some(loop % values.length) };
          const at = frame % values.length;
          return [insertFrame(envelope, at), deleteFrame(envelope, at)].every((next) =>
            O.isNone(next.loopStart) ||
            (next.loopStart.value >= 0 && next.loopStart.value < next.values.length),
          );
        },
      ),
      { seed: 20261221, numRuns: 300 },
    );
  }, 30000);
});

describe('voice, arpeggio, and vibrato', () => {
  it('changes waveform whole: duty dropped off pulse, stated back on it', () => {
    const project = projectOf();
    const reed = presetAt(project, 4);
    expect(O.isSome(envelopeOf(reed, 'duty'))).toBe(true);
    const triangle = withVoiceKind(reed, 'triangle');
    expect(triangle.voice).toEqual({ kind: 'triangle' });
    expect(withVoiceKind(triangle, 'pulse').voice)
      .toEqual({ kind: 'pulse', duty: 50, dutyEnvelope: O.none });
    // Stating the standing kind changes nothing, duty envelope included.
    expect(withVoiceKind(reed, 'pulse')).toEqual(reed);
    expect(withBaseDuty(reed, 12.5).voice).toMatchObject({ kind: 'pulse', duty: 12.5 });
    expect(withBaseDuty(triangle, 25)).toEqual(triangle);
  });

  it('states arpeggio and vibrato through the domain parsers', () => {
    const pulse = presetAt(projectOf(), 0);
    const arp = unwrap(withArpeggio(pulse, O.some({ semitones: [0, 3, 7], framesPerStep: 3 })));
    expect(arp.arpeggio).toEqual(O.some({ semitones: [0, 3, 7], framesPerStep: 3 }));
    expect(E.isLeft(withArpeggio(pulse, O.some({ semitones: [0], framesPerStep: 2 })))).toBe(true);
    expect(E.isLeft(withArpeggio(pulse, O.some({ semitones: [0, 25], framesPerStep: 2 })))).toBe(true);
    expect(unwrap(withArpeggio(arp, O.none)).arpeggio).toEqual(O.none);
    const vib = unwrap(withVibrato(pulse, O.some({ delayFrames: 30, rateHz: 5.5, depthCents: 40 })));
    expect(vib.vibrato).toEqual(O.some({ delayFrames: 30, rateHz: 5.5, depthCents: 40 }));
    expect(E.isLeft(withVibrato(pulse, O.some({ delayFrames: 0, rateHz: 20, depthCents: 40 }))))
      .toBe(true);
    expect(unwrap(withVibrato(vib, O.none)).vibrato).toEqual(O.none);
  });
});

describe('slot commands', () => {
  it('renames through the identifier parser; the domain judges duplicates', () => {
    const project = projectOf();
    const pulse = presetAt(project, 0);
    expect(unwrap(renamedPreset(pulse, 'my-lead')).name).toBe('my-lead');
    expect(renamedPreset(pulse, 'My Lead'))
      .toEqual(E.left({ kind: 'invalid-identifier', value: 'My Lead' }));
    const duplicate = unwrap(renamedPreset(pulse, 'singing-lead'));
    expect(applyCommand(project, presetCommand(slotOf(0), duplicate)))
      .toEqual(E.left({ kind: 'duplicate', field: 'preset.name', value: 'singing-lead' }));
  });

  it('finds a fresh preset name inside the identifier bound', () => {
    const project = projectOf();
    expect(freshPresetName(project, 'square-lead')).toBe('square-lead-2');
    expect(freshPresetName(project, 'brand-new')).toBe('brand-new');
    expect(freshPresetName(project, 'Not An Identifier')).toBe('preset');
    const long = freshPresetName(project, 'a'.repeat(40));
    expect(long.length).toBeLessThanOrEqual(32);
  });

  it('duplicates into the first empty slot under a fresh name, whole', () => {
    const project = projectOf();
    const done = unwrap(duplicatePreset(project, slotOf(0)));
    expect(done.slot).toBe(64);
    const next = unwrap(applyCommand(project, done.command));
    const copy = presetAt(next, 64);
    expect(copy.name).toBe('square-lead-copy');
    expect({ ...copy, name: idOf('square-lead') }).toEqual(presetAt(project, 0));
    expect(duplicatePreset(project, slotOf(200)))
      .toEqual(E.left({ kind: 'empty-slot', slot: slotOf(200) }));
  });

  it('refuses a duplicate where no slot stands empty', () => {
    const full = Array.from({ length: 256 }, (_, index) => index).reduce<Project>(
      (project, index) =>
        project.presets[index]?.kind === 'occupied'
          ? project
          : unwrap(applyCommand(project, presetCommand(
              slotOf(index), newPreset(idOf(`filler-${String(index)}`)),
            ))),
      projectOf(),
    );
    expect(duplicatePreset(full, slotOf(0))).toEqual(E.left({ kind: 'no-empty-slot' }));
  });

  it('states a plain new preset and a clear the domain accepts referenced', () => {
    const project = projectOf();
    expect(newPreset(idOf('plain'))).toEqual({
      name: 'plain',
      voice: { kind: 'pulse', duty: 50, dutyEnvelope: O.none },
      volumeEnvelope: O.none,
      pitchEnvelope: O.none,
      arpeggio: O.none,
      vibrato: O.none,
    });
    // Slot 0 is named by every chip track; the domain allows an empty
    // slot there (silence by the model), so the screen must warn, not
    // invent a refusal the domain does not make.
    const cleared = unwrap(applyCommand(project, clearPresetCommand(slotOf(0))));
    expect(cleared.presets[0]).toEqual({ kind: 'empty' });
    expect(presetSlotViews(cleared, FACTORY_PRESET_ENTRIES)[0]?.usedBy.length)
      .toBeGreaterThan(0);
  });

  it('edits a factory slot in the project: slots are not protected', () => {
    const project = projectOf();
    const edited = unwrap(withEnvelope(presetAt(project, 0), 'volume', O.some({
      values: [15, 15, 0], loopStart: O.none,
    })));
    const next = unwrap(applyCommand(project, presetCommand(slotOf(0), edited)));
    expect(envelopeOf(presetAt(next, 0), 'volume'))
      .toEqual(O.some({ values: [15, 15, 0], loopStart: O.none }));
  });
});
