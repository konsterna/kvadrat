import { parseSampleRate } from '@kvadrat/audio-core/dsp-options';
import { FACTORY_PRESETS } from '@kvadrat/audio-core/factory-presets';
import { describe, expect, it } from 'vitest';

import { AUDITION_GAIN, auditionSamples } from '../src/audio/audition';
import { centerPitchOf, clampedScrollPixels } from '../src/piano-roll/view';
import { newProjectWithFactoryPresets } from '../src/state/new-project';
import { unwrap } from './arrange-fixtures';
import { noteClipOf, noteOf, pitchOf, velocityOf } from './piano-roll-fixtures';

describe('a new project', () => {
  it('carries the factory presets in the first slots and empty slots after', () => {
    const project = unwrap(newProjectWithFactoryPresets('New', FACTORY_PRESETS));
    expect(project.presets.slice(0, FACTORY_PRESETS.length).every((s) => s.kind === 'occupied')).toBe(true);
    expect(project.presets.slice(FACTORY_PRESETS.length).every((s) => s.kind === 'empty')).toBe(true);
    expect(project.clips).toEqual([]);
  });
});

describe('audition samples', () => {
  it('renders the same bounded, non-silent note twice at the stated rate', () => {
    const preset = FACTORY_PRESETS[0];
    if (preset === undefined) {
      throw new Error('No factory preset');
    }
    const rate = unwrap(parseSampleRate(48000));
    const first = auditionSamples(preset, pitchOf(60), velocityOf(100), rate);
    const again = auditionSamples(preset, pitchOf(60), velocityOf(100), rate);
    expect(first.length).toBe(33600);
    expect([...first]).toEqual([...again]);
    expect(Math.max(...[...first].map(Math.abs))).toBeGreaterThan(0.05);
    expect([...first].every((s) => Number.isFinite(s) && Math.abs(s) <= 1)).toBe(true);
    expect(AUDITION_GAIN).toBeGreaterThan(0);
    expect(AUDITION_GAIN).toBeLessThan(1);
  });
});

describe('the piano roll view', () => {
  it('centers on the middle note pitch, or middle C when empty', () => {
    expect(centerPitchOf(noteClipOf([]))).toBe(60);
    expect(
      centerPitchOf(
        noteClipOf([
          noteOf({ pitch: 48, start: 0 }),
          noteOf({ pitch: 72, start: 480 }),
          noteOf({ pitch: 60, start: 960 }),
        ]),
      ),
    ).toBe(60);
  });

  it('clamps a scroll offset into the scrollable span', () => {
    expect(clampedScrollPixels(-50, 1000, 400)).toBe(0);
    expect(clampedScrollPixels(200, 1000, 400)).toBe(200);
    expect(clampedScrollPixels(900, 1000, 400)).toBe(600);
    expect(clampedScrollPixels(100, 300, 400)).toBe(0);
    expect(clampedScrollPixels(Number.NaN, 1000, 400)).toBe(0);
  });
});
