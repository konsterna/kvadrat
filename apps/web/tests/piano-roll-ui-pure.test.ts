import { parseSampleRate } from '@kvadrat/audio-core/dsp-options';
import { FACTORY_PRESETS } from '@kvadrat/audio-core/factory-presets';
import { applyCommand } from '@kvadrat/domain/commands';
import { parseBarCount } from '@kvadrat/domain/primitives';
import type { Placement, Project } from '@kvadrat/domain/project';
import { createEmptyProject, arrangementFromAbsolute, createProject } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import { AUDITION_GAIN, auditionSamples } from '../src/audio/audition';
import { freePlacementFor, trackPreset } from '../src/piano-roll/clips';
import { centerPitchOf, clampedScrollPixels } from '../src/piano-roll/view';
import { newProjectWithFactoryPresets } from '../src/state/new-project';
import { durationOf, idOf, tickOf, trackOf, unwrap } from './arrange-fixtures';
import { noteClipOf, noteOf, pitchOf, velocityOf } from './piano-roll-fixtures';

/** The two-bar riff these examples place. */
const riff = noteClipOf([noteOf({ start: 0 })]);

/** One placement of the riff from plain numbers. */
const placement = (id: string, track: number, start: number, length = 3840): Placement => ({
  id: idOf(id),
  track: trackOf(track),
  clip: riff.id,
  start: tickOf(start),
  offset: tickOf(0),
  length: durationOf(length),
});

/** A valid four-bar project holding the riff and the stated placements. */
const projectWith = (placements: readonly Placement[]): Project =>
  unwrap(createProject({ ...unwrap(createEmptyProject('Riff')), clips: [riff], ...arrangementFromAbsolute({ numerator: 4, denominator: 4 }, [{ name: 'Section 1', bars: unwrap(parseBarCount(4)), chords: O.none }], placements) }));

describe('a free placement for a new clip', () => {
  it('states bar one of the first chip track in an empty song, whole clip', () => {
    const found = freePlacementFor(projectWith([]), riff, idOf('riff-1'));
    expect(found).toEqual(
      O.some({
        id: 'riff-1',
        track: 0,
        clip: 'riff',
        start: 0,
        offset: 0,
        length: 3840,
      }),
    );
  });

  it('steps over occupied bars and tracks, never onto the drums', () => {
    // Track 0 full for the song, track 1 busy for two bars: the first
    // bar-aligned whole-clip gap is track 1 at bar three.
    const project = projectWith([
      placement('a', 0, 0),
      placement('b', 0, 3840),
      placement('c', 1, 0),
    ]);
    const found = freePlacementFor(project, riff, idOf('riff-9'));
    expect(O.isSome(found) ? [found.value.track, found.value.start] : []).toEqual([1, 3840]);
    expect(
      O.isSome(found) &&
        E.isRight(applyCommand(project, { kind: 'place-clip', placement: found.value })),
    ).toBe(true);
  });

  it('is absent where no chip track holds the whole clip at a bar line', () => {
    const long = { ...riff, bars: unwrap(parseBarCount(8)) };
    expect(freePlacementFor(projectWith([]), long, idOf('x-1'))).toEqual(O.none);
  });
});

describe('the preset a track sounds', () => {
  it('is absent for an empty slot and for the drum track', () => {
    const project = projectWith([]);
    expect(trackPreset(project, trackOf(0))).toEqual(O.none);
    expect(trackPreset(project, trackOf(7))).toEqual(O.none);
  });

  it('is the occupied slot the track names', () => {
    const project = unwrap(newProjectWithFactoryPresets('New', FACTORY_PRESETS));
    const found = trackPreset(project, trackOf(0));
    expect(O.isSome(found) ? found.value.name : '').toBe(FACTORY_PRESETS[0]?.name);
  });
});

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
