import { DEFAULT_SEED, parseSampleRate } from '@kvadrat/audio-core/dsp-options';
import { electronicKit, renderDrumHit } from '@kvadrat/audio-core/drums';
import { applyCommand } from '@kvadrat/domain/commands';
import { DRUM_SOUNDS } from '@kvadrat/domain/music';
import { parseBarCount, parsePresetSlot } from '@kvadrat/domain/primitives';
import type { Placement, Project } from '@kvadrat/domain/project';
import { createEmptyProject, arrangementFromAbsolute, createProject } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import { drumAuditionChannels } from '../src/audio/audition';
import {
  drumClips,
  drumTrack,
  freeDrumPlacementFor,
  newDrumClip,
  renderDrumBarsError,
  resizeDrumClipBars,
} from '../src/drums/clips';
import type { DrumClip } from '../src/drums/steps';
import { clipLoopPlan } from '../src/piano-roll/clips';
import { durationOf, FOUR_FOUR, idOf, tickOf, trackOf, unwrap } from './arrange-fixtures';
import { velocityOf } from './piano-roll-fixtures';

/** The two-bar beat most examples place or leave unplaced. */
const beat: DrumClip = {
  kind: 'drum',
  id: idOf('beat'),
  bars: unwrap(parseBarCount(2)),
  hits: [{ sound: 'kick', start: tickOf(0), velocity: velocityOf(127) }],
};

/** One placement of the beat on the drum track, from plain numbers. */
const placement = (stated: {
  readonly id: string;
  readonly start: number;
  readonly offset?: number;
  readonly length?: number;
}): Placement => ({
  id: idOf(stated.id),
  track: trackOf(7),
  clip: beat.id,
  start: tickOf(stated.start),
  offset: tickOf(stated.offset ?? 0),
  length: durationOf(stated.length ?? 3840),
});

/** A valid four-bar project holding the beat and the stated placements. */
const projectWith = (placements: readonly Placement[]): Project =>
  unwrap(
    createProject({
      ...unwrap(createEmptyProject('Beat')),
      clips: [
        beat,
        { kind: 'note', id: idOf('riff'), bars: unwrap(parseBarCount(1)), notes: [] },
      ],
      ...arrangementFromAbsolute({ numerator: 4, denominator: 4 }, [{ name: 'Section 1', bars: unwrap(parseBarCount(4)), chords: O.none }], placements),
    }),
  );

describe('new drum clips', () => {
  it('states an empty drum clip under a fresh identifier and its add command', () => {
    const project = unwrap(createEmptyProject('Empty'));
    const made = unwrap(newDrumClip(project, 'drums', unwrap(parseBarCount(2))));
    expect(made.clip).toEqual({ kind: 'drum', id: 'drums-1', bars: 2, hits: [] });
    expect(made.command).toEqual({ kind: 'add-clip', clip: made.clip });
    expect(E.isRight(applyCommand(project, made.command))).toBe(true);
  });

  it('refuses more bars than a clip holds and a project already full of clips', () => {
    expect(newDrumClip(projectWith([]), 'drums', unwrap(parseBarCount(33)))).toEqual(
      E.left({ kind: 'clip-bars-out-of-range', bars: 33, max: 32 }),
    );
    const full = unwrap(
      createProject({
        ...unwrap(createEmptyProject('Full')),
        clips: Array.from({ length: 256 }, (_, index) => ({
          kind: 'drum' as const,
          id: idOf(`c${String(index)}`),
          bars: unwrap(parseBarCount(1)),
          hits: [],
        })),
      }),
    );
    expect(newDrumClip(full, 'drums', unwrap(parseBarCount(1)))).toEqual(
      E.left({ kind: 'clip-count', count: 256, max: 256 }),
    );
  });

  it('lists drum clips and the one drum track, absent where a song has none', () => {
    const project = projectWith([]);
    expect(drumClips(project).map((clip) => clip.id)).toEqual(['beat']);
    const track = drumTrack(project);
    expect(O.isSome(track) ? track.value.index : -1).toBe(7);
    const chipless = unwrap(
      createProject({
        ...unwrap(createEmptyProject('No drums')),
        tracks: unwrap(createEmptyProject('No drums')).tracks.map((candidate) =>
          candidate.kind === 'drums'
            ? {
                kind: 'chip' as const,
                index: candidate.index,
                id: candidate.id,
                name: candidate.name,
                role: 'other' as const,
                preset: unwrap(parsePresetSlot(0)),
                mixer: candidate.mixer,
              }
            : candidate,
        ),
      }),
    );
    expect(drumTrack(chipless)).toEqual(O.none);
  });
});

describe('placing and looping a drum clip', () => {
  it('finds the first free bar-aligned gap on the drum track alone', () => {
    const empty = freeDrumPlacementFor(projectWith([]), beat, idOf('beat-1'));
    expect(empty).toEqual(
      O.some({
        id: 'beat-1', track: 7, clip: 'beat', start: 0, offset: 0, length: 3840,
      }),
    );
    const after = freeDrumPlacementFor(
      projectWith([placement({ id: 'beat-1', start: 0 })]),
      beat,
      idOf('beat-2'),
    );
    expect(O.isSome(after) ? after.value.start : -1).toBe(3840);
    // Four bars of song, two two-bar blocks: nothing whole stands.
    expect(
      freeDrumPlacementFor(
        projectWith([
          placement({ id: 'beat-1', start: 0 }),
          placement({ id: 'beat-2', start: 3840 }),
        ]),
        beat,
        idOf('beat-3'),
      ),
    ).toEqual(O.none);
  });

  it('loops a placed drum clip through the one transport plan, window and all', () => {
    // The loop plan is the piano roll module's, stated over any clip:
    // one transport, one reading, never a drum copy of it.
    const project = projectWith([
      placement({ id: 'beat-1', start: 1920, offset: 1920, length: 1920 }),
    ]);
    const plan = clipLoopPlan(project, beat, O.none);
    expect(plan.kind).toBe('placed');
    if (plan.kind === 'placed') {
      expect(plan.loop).toEqual({ kind: 'range', start: 1920, end: 3840 });
      expect(plan.clipWindow).toEqual({ start: 1920, end: 3840 });
      expect(plan.coverage).toBe('placement-window');
    }
    expect(clipLoopPlan(projectWith([]), beat, O.none)).toEqual({
      kind: 'unplaced', clip: 'beat',
    });
  });
});

describe('clip bars', () => {
  it('grows a clip whole and refuses to cut hits off, by count', () => {
    const grown = resizeDrumClipBars(FOUR_FOUR, beat, unwrap(parseBarCount(4)));
    expect(E.isRight(grown) ? grown.right.clip.bars : 0).toBe(4);
    const late: DrumClip = {
      ...beat,
      hits: [
        { sound: 'kick', start: tickOf(0), velocity: velocityOf(100) },
        { sound: 'tom-low', start: tickOf(3600), velocity: velocityOf(127) },
        { sound: 'hat', start: tickOf(2000), velocity: velocityOf(55) },
      ],
    };
    const refused = resizeDrumClipBars(FOUR_FOUR, late, unwrap(parseBarCount(1)));
    expect(refused).toEqual(E.left({ kind: 'hits-past-end', hits: 2, bars: 1 }));
    if (E.isLeft(refused)) {
      expect(renderDrumBarsError(refused.left)).toContain('2 hits');
    }
    expect(resizeDrumClipBars(FOUR_FOUR, beat, unwrap(parseBarCount(33)))).toEqual(
      E.left({ kind: 'clip-bars-out-of-range', bars: 33, max: 32 }),
    );
  });
});

describe('drum audition', () => {
  it('renders the core hit itself for every sound, bounded and non-silent', () => {
    const rate = unwrap(parseSampleRate(48000));
    DRUM_SOUNDS.forEach((sound) => {
      const channels = drumAuditionChannels(electronicKit(), sound, velocityOf(100), rate);
      const samples = channels.kind === 'mono' ? channels.samples : channels.left;
      expect(samples.length).toBeGreaterThan(0);
      expect(Math.max(...Array.from(samples, (sample) => Math.abs(sample)))).toBeGreaterThan(
        0.05,
      );
      expect(Array.from(samples).every((sample) => Number.isFinite(sample))).toBe(true);
    });
    // The same hit the song render states at the default seed: no second synth.
    const audition = drumAuditionChannels(electronicKit(), 'kick', velocityOf(100), rate);
    const song = renderDrumHit({
      kit: electronicKit(),
      sound: 'kick',
      velocity: velocityOf(100),
      sampleRate: rate,
      seed: DEFAULT_SEED,
    });
    expect(audition).toEqual(song);
  });

  it('keeps a ghost under an accent', () => {
    const rate = unwrap(parseSampleRate(48000));
    /** The peak of one auditioned kick. */
    const peak = (velocity: number): number => {
      const channels = drumAuditionChannels(electronicKit(), 'kick', velocityOf(velocity), rate);
      const samples = channels.kind === 'mono' ? channels.samples : channels.left;
      return Math.max(...Array.from(samples, (sample) => Math.abs(sample)));
    };
    expect(peak(55)).toBeLessThan(peak(100));
    expect(peak(100)).toBeLessThan(peak(127));
  });
});
