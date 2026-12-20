import { parseBarCount } from '@kvadrat/domain/primitives';
import type { Placement, Project } from '@kvadrat/domain/project';
import { createEmptyProject, arrangementFromAbsolute, createProject } from '@kvadrat/domain/project';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import {
  chipTracks,
  clipLoopPlan,
  clipTickAtSongTick,
  noteClips,
  songTickAtClipTick,
} from '../src/piano-roll/clips';
import { durationOf, idOf, tickOf, trackOf, unwrap } from './arrange-fixtures';
import { noteClipOf, noteOf } from './piano-roll-fixtures';

/** The two-bar riff most examples place or leave unplaced. */
const riff = noteClipOf([noteOf({ start: 0 }), noteOf({ pitch: 64, start: 480 })]);

/** One placement of the riff from plain numbers. */
const placement = (stated: {
  readonly id: string;
  readonly track?: number;
  readonly start: number;
  readonly offset?: number;
  readonly length?: number;
}): Placement => ({
  id: idOf(stated.id),
  track: trackOf(stated.track ?? 0),
  clip: riff.id,
  start: tickOf(stated.start),
  offset: tickOf(stated.offset ?? 0),
  length: durationOf(stated.length ?? 3840),
});

/** A valid four-bar project holding the riff and the stated placements. */
const projectWith = (placements: readonly Placement[]): Project =>
  unwrap(
    createProject({
      ...unwrap(createEmptyProject('Riff')),
      clips: [riff, { kind: 'drum', id: idOf('beat'), bars: unwrap(parseBarCount(1)), hits: [] }],
      ...arrangementFromAbsolute({ numerator: 4, denominator: 4 }, [{ name: 'Section 1', bars: unwrap(parseBarCount(4)), chords: O.none }], placements),
    }),
  );

describe('note clips and chip tracks', () => {

  it('lists note clips and chip tracks, drums in neither', () => {
    const project = projectWith([]);
    expect(noteClips(project).map((clip) => clip.id)).toEqual(['riff']);
    expect(chipTracks(project)).toHaveLength(7);
    expect(chipTracks(project).map((track) => track.index)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });
});

describe('clip loop playback', () => {
  it('states an unplaced clip as unplaced, with no loop invented for it', () => {
    const plan = clipLoopPlan(projectWith([]), riff, O.none);
    expect(plan).toEqual({ kind: 'unplaced', clip: 'riff' });
    expect(clipTickAtSongTick(plan, 0)).toEqual(O.none);
    expect(songTickAtClipTick(plan, tickOf(0))).toEqual(O.none);
  });

  it('loops a whole placement in song ticks, cue at its start', () => {
    const project = projectWith([placement({ id: 'block-1', start: 3840 })]);
    const plan = clipLoopPlan(project, riff, O.none);
    expect(plan).toMatchObject({
      kind: 'placed',
      loop: { kind: 'range', start: 3840, end: 7680 },
      cue: 3840,
      clipWindow: { start: 0, end: 3840 },
      coverage: 'whole-clip',
    });
    expect(clipTickAtSongTick(plan, 3840)).toEqual(O.some(0));
    expect(clipTickAtSongTick(plan, 4000.5)).toEqual(O.some(160.5));
    expect(clipTickAtSongTick(plan, 7680)).toEqual(O.none);
    expect(clipTickAtSongTick(plan, 100)).toEqual(O.none);
    expect(songTickAtClipTick(plan, tickOf(480))).toEqual(O.some(4320));
  });

  it('loops only the window a trimmed placement plays, and says so', () => {
    const project = projectWith([
      placement({ id: 'block-1', start: 1920, offset: 1920, length: 1920 }),
    ]);
    const plan = clipLoopPlan(project, riff, O.none);
    expect(plan).toMatchObject({
      kind: 'placed',
      loop: { kind: 'range', start: 1920, end: 3840 },
      clipWindow: { start: 1920, end: 3840 },
      coverage: 'placement-window',
    });
    // The playhead stands in the clip's second bar; the first bar is not
    // sounding in this placement and no song tick states it.
    expect(clipTickAtSongTick(plan, 1920)).toEqual(O.some(1920));
    expect(songTickAtClipTick(plan, tickOf(0))).toEqual(O.none);
    expect(songTickAtClipTick(plan, tickOf(2400))).toEqual(O.some(2400));
  });

  it('prefers the placement the clip was opened from, else the earliest', () => {
    const project = projectWith([
      placement({ id: 'late', start: 3840 }),
      placement({ id: 'early', track: 1, start: 0, length: 1920 }),
    ]);
    const late = project.placements.find(
      (placement) => O.isSome(placement.source) && placement.source.value === 'late',
    );
    const opened = clipLoopPlan(project, riff, O.fromNullable(late?.id));
    expect(opened).toMatchObject({ kind: 'placed', placement: { source: O.some('late') } });
    const earliest = clipLoopPlan(project, riff, O.none);
    expect(earliest).toMatchObject({ kind: 'placed', placement: { source: O.some('early') } });
    // A context that no longer stands, or names another clip's block,
    // falls back to the earliest rather than refusing to play.
    expect(clipLoopPlan(project, riff, O.some(idOf('gone')))).toMatchObject({
      kind: 'placed',
      placement: { source: O.some('early') },
    });
  });
});
