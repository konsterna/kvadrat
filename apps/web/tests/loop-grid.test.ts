import { parseSampleRate } from '@kvadrat/audio-core/dsp-options';
import type { LoopPosition, LoopTrackPosition } from '@kvadrat/audio-core/loop-engine';
import type { PerformanceBar } from '@kvadrat/audio-core/loop-performance';
import { nextPerformanceBar, ZERO_PERFORMANCE_BAR } from '@kvadrat/audio-core/loop-performance';
import { applyCommand } from '@kvadrat/domain/commands';
import type { MixerState } from '@kvadrat/domain/preset';
import { parseBarCount, parseTempo } from '@kvadrat/domain/primitives';
import type { Project } from '@kvadrat/domain/project';
import { createEmptyProject, createProject } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import type { LoopCell } from '../src/loop/grid';
import {
  formatLoopCounter,
  loopBarProgress,
  loopCellCommand,
  loopCellStateLabel,
  loopDrawingKey,
  loopGrid,
  loopKeyCommand,
  performanceMixerCommand,
} from '../src/loop/grid';
import {
  assignClipCommand,
  compatibleClips,
  newSceneCommand,
  renameSceneCommand,
} from '../src/loop/scenes';
import { idOf, trackOf, unwrap } from './arrange-fixtures';

/**
 * The loop screen's pure readings (verification W15): the grid as a
 * reading over a project and a position the engine stated, what a
 * press on a cell means, the bar progress clamped at the boundary it
 * was reported between, and scene edits as the domain commands they
 * are. No browser: the position is stated as data, as the worklet
 * states it.
 */

/** One performance bar, counted from zero the way the engine counts. */
const barOf = (value: number): PerformanceBar =>
  Array.from({ length: value }).reduce<PerformanceBar>(
    (bar) => nextPerformanceBar(bar),
    ZERO_PERFORMANCE_BAR,
  );

/** Two scenes over lead, bass, and drums, one clip in no scene. */
const song = (): Project =>
  unwrap(
    createProject({
      ...unwrap(createEmptyProject('Loop')),
      clips: [
        { kind: 'note', id: idOf('lead-a'), bars: unwrap(parseBarCount(2)), notes: [] },
        { kind: 'note', id: idOf('lead-b'), bars: unwrap(parseBarCount(1)), notes: [] },
        { kind: 'note', id: idOf('bass-a'), bars: unwrap(parseBarCount(4)), notes: [] },
        { kind: 'note', id: idOf('pad-a'), bars: unwrap(parseBarCount(2)), notes: [] },
        { kind: 'drum', id: idOf('drums-a'), bars: unwrap(parseBarCount(1)), hits: [] },
      ],
      scenes: [
        {
          name: 'verse',
          clips: [
            { track: trackOf(0), clip: idOf('lead-a') },
            { track: trackOf(3), clip: idOf('bass-a') },
            { track: trackOf(7), clip: idOf('drums-a') },
          ],
        },
        {
          name: 'chorus',
          clips: [
            { track: trackOf(0), clip: idOf('lead-b') },
            { track: trackOf(3), clip: idOf('bass-a') },
          ],
        },
      ],
    }),
  );

/** One track of a stated position, silent unless stated. */
const trackPosition = (
  index: number,
  stated: Partial<Omit<LoopTrackPosition, 'track'>> = {},
): LoopTrackPosition => ({
  track: trackOf(index),
  playing: O.none,
  queued: O.none,
  mixer: 'on',
  ...stated,
});

/** A whole position: bar 5 of 4/4, halfway through a 8000-sample bar. */
const position = (
  stated: {
    readonly kind?: LoopPosition['kind'];
    readonly tracks?: readonly LoopTrackPosition[];
    readonly sample?: number;
    readonly pendingPlan?: LoopPosition['pendingPlan'];
  } = {},
): LoopPosition => ({
  kind: stated.kind ?? 'playing',
  bar: barOf(5),
  sample: stated.sample ?? 44000,
  barStartSample: 40000,
  nextBarSample: 48000,
  tickInBar: 960,
  barTicks: 1920,
  tempo: unwrap(parseTempo(120)),
  sampleRate: unwrap(parseSampleRate(8000)),
  pendingPlan: stated.pendingPlan ?? { kind: 'none' },
  tracks:
    stated.tracks ?? Array.from({ length: 8 }, (_, index) => trackPosition(index)),
});

/** The cell at a scene and track of a reading, or the test stops. */
const cellAt = (reading: ReturnType<typeof loopGrid>, scene: number, track: number): LoopCell => {
  const cell = reading.scenes[scene]?.cells[track];
  if (cell === undefined) {
    throw new Error(`no cell at scene ${String(scene)} track ${String(track)}`);
  }
  return cell;
};

/** A playing clip as the engine states one. */
const playing = (clip: string, bars: number, phaseBar: number) =>
  O.some({
    clip: idOf(clip),
    bars: unwrap(parseBarCount(bars)),
    startedBar: barOf(4),
    phaseBar,
  });

/** A queued launch as the engine states one. */
const queuedLaunch = (clip: string, bars: number) =>
  O.some({ kind: 'launch' as const, clip: idOf(clip), bars: unwrap(parseBarCount(bars)) });

describe('the loop grid reading', () => {
  it('reads eight tracks by scenes, clips where assigned, empty elsewhere', () => {
    const reading = loopGrid(song(), O.none);
    expect(reading.tracks.map((entry) => entry.track.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(reading.scenes.map((scene) => scene.scene.name)).toEqual(['verse', 'chorus']);
    expect(reading.scenes.every((scene) => scene.cells.length === 8)).toBe(true);
    const lead = cellAt(reading, 0, 0);
    expect(lead.kind === 'clip' ? [lead.clip.id, lead.clip.bars, lead.state] : lead).toEqual([
      'lead-a',
      2,
      'idle',
    ]);
    expect(cellAt(reading, 0, 1).kind).toBe('empty');
    expect(reading.transport).toBe('stopped');
    expect(reading.pendingPlan).toEqual({ kind: 'none' });
  });

  it('reads a song with no scenes as no rows, not an invented scene', () => {
    const reading = loopGrid(unwrap(createEmptyProject('Bare')), O.none);
    expect(reading.scenes).toEqual([]);
    expect(reading.tracks).toHaveLength(8);
  });

  it('states playing with its phase, on every scene holding the clip', () => {
    const tracks = Array.from({ length: 8 }, (_, index) =>
      index === 3
        ? trackPosition(index, { playing: playing('bass-a', 4, 2) })
        : trackPosition(index),
    );
    const reading = loopGrid(song(), O.some(position({ tracks })));
    // bass-a stands in both scenes; the clip plays, not a scene slot.
    [0, 1].forEach((scene) => {
      const cell = cellAt(reading, scene, 3);
      expect(cell.kind === 'clip' ? [cell.state, cell.phase] : cell).toEqual([
        'playing',
        O.some({ bar: 2, bars: 4 }),
      ]);
    });
  });

  it('separates queued, restart, stop-queued, and armed', () => {
    const tracks = Array.from({ length: 8 }, (_, index) => {
      if (index === 0) {
        return trackPosition(index, {
          playing: playing('lead-a', 2, 1),
          queued: queuedLaunch('lead-b', 1),
        });
      }
      if (index === 3) {
        return trackPosition(index, {
          playing: playing('bass-a', 4, 0),
          queued: O.some({ kind: 'stop' as const }),
        });
      }
      if (index === 7) {
        return trackPosition(index, {
          playing: playing('drums-a', 1, 0),
          queued: queuedLaunch('drums-a', 1),
        });
      }
      return trackPosition(index);
    });
    const reading = loopGrid(song(), O.some(position({ tracks })));
    /** The state a cell states. */
    const stateOf = (scene: number, track: number) => {
      const cell = cellAt(reading, scene, track);
      return cell.kind === 'clip' ? cell.state : cell.state;
    };
    expect(stateOf(0, 0)).toBe('playing');
    expect(stateOf(1, 0)).toBe('queued');
    expect(stateOf(0, 3)).toBe('stop-queued');
    expect(stateOf(0, 7)).toBe('restart-queued');
    expect(stateOf(1, 7)).toBe('idle');
    const stopped = loopGrid(
      song(),
      O.some(
        position({
          kind: 'stopped',
          tracks: Array.from({ length: 8 }, (_, index) =>
            index === 0
              ? trackPosition(index, { queued: queuedLaunch('lead-a', 2) })
              : trackPosition(index),
          ),
        }),
      ),
    );
    const armed = cellAt(stopped, 0, 0);
    expect(armed.kind === 'clip' ? armed.state : armed).toBe('armed');
  });

  it('takes the mixer from the performance, and the project before one stands', () => {
    const tracks = Array.from({ length: 8 }, (_, index) =>
      trackPosition(index, { mixer: index === 0 ? 'muted' : index === 7 ? 'solo' : 'on' }),
    );
    const reading = loopGrid(song(), O.some(position({ tracks })));
    expect(reading.tracks.map((entry) => entry.mixer)).toEqual([
      'muted', 'on', 'on', 'on', 'on', 'on', 'on', 'solo',
    ]);
    expect(loopGrid(song(), O.none).tracks.every((entry) => entry.mixer === 'on')).toBe(true);
    // A solo anywhere silences the rest, as the engine ramps it.
    expect(reading.tracks.map((entry) => entry.audible)).toEqual([
      'silent', 'silent', 'silent', 'silent', 'silent', 'silent', 'silent', 'audible',
    ]);
  });

  it('states a scene playing, queued, or armed only where the whole band matches', () => {
    /** A reading over stated tracks. */
    const verse = (stated: (index: number) => LoopTrackPosition) =>
      loopGrid(song(), O.some(position({ tracks: Array.from({ length: 8 }, (_, i) => stated(i)) })));
    const sounding = verse((index) =>
      index === 0
        ? trackPosition(index, { playing: playing('lead-a', 2, 0) })
        : index === 3
          ? trackPosition(index, { playing: playing('bass-a', 4, 0) })
          : index === 7
            ? trackPosition(index, { playing: playing('drums-a', 1, 0) })
            : trackPosition(index),
    );
    expect(sounding.scenes.map((scene) => scene.state)).toEqual(['playing', 'idle']);
    const next = verse((index) =>
      index === 0
        ? trackPosition(index, { queued: queuedLaunch('lead-b', 1) })
        : index === 3
          ? trackPosition(index, { queued: queuedLaunch('bass-a', 4) })
          : trackPosition(index, { queued: O.some({ kind: 'stop' as const }) }),
    );
    expect(next.scenes.map((scene) => scene.state)).toEqual(['idle', 'queued']);
    const armed = loopGrid(
      song(),
      O.some(
        position({
          kind: 'stopped',
          tracks: Array.from({ length: 8 }, (_, index) =>
            index === 0
              ? trackPosition(index, { queued: queuedLaunch('lead-a', 2) })
              : index === 3
                ? trackPosition(index, { queued: queuedLaunch('bass-a', 4) })
                : index === 7
                  ? trackPosition(index, { queued: queuedLaunch('drums-a', 1) })
                  : trackPosition(index),
          ),
        }),
      ),
    );
    expect(armed.scenes.map((scene) => scene.state)).toEqual(['armed', 'idle']);
  });

  it('carries a waiting edit through, whole', () => {
    const reading = loopGrid(song(), O.some(position({ pendingPlan: { kind: 'waiting' } })));
    expect(reading.pendingPlan).toEqual({ kind: 'waiting' });
    expect(reading.bar).toBe(5);
  });
});

describe('what a press means', () => {
  it('launches an idle or playing clip, cancels a queue, stops on an empty cell', () => {
    const idle = cellAt(loopGrid(song(), O.none), 0, 0);
    expect(loopCellCommand(idle)).toEqual({
      kind: 'launch-clip',
      track: trackOf(0),
      clip: idOf('lead-a'),
    });
    expect(loopCellCommand(cellAt(loopGrid(song(), O.none), 0, 1))).toEqual({
      kind: 'stop-track',
      track: trackOf(1),
    });
    const tracks = Array.from({ length: 8 }, (_, index) =>
      index === 0
        ? trackPosition(index, {
            playing: playing('lead-a', 2, 0),
            queued: queuedLaunch('lead-b', 1),
          })
        : index === 3
          ? trackPosition(index, {
              playing: playing('bass-a', 4, 0),
              queued: O.some({ kind: 'stop' as const }),
            })
          : index === 7
            ? trackPosition(index, {
                playing: playing('drums-a', 1, 0),
                queued: O.some({ kind: 'stop' as const }),
              })
          : trackPosition(index),
    );
    const reading = loopGrid(song(), O.some(position({ tracks })));
    // The playing clip restarts; the queued one cancels; a stop cancels.
    expect(loopCellCommand(cellAt(reading, 0, 0)).kind).toBe('launch-clip');
    expect(loopCellCommand(cellAt(reading, 1, 0))).toEqual({
      kind: 'cancel-queued',
      track: trackOf(0),
    });
    expect(loopCellCommand(cellAt(reading, 0, 3)).kind).toBe('cancel-queued');
    // The empty cell of a track queued to stop states the stop, and cancels it.
    const empty = cellAt(reading, 1, 7);
    expect(empty.kind === 'empty' ? empty.state : empty).toBe('stop-queued');
    expect(loopCellCommand(empty)).toEqual({ kind: 'cancel-queued', track: trackOf(7) });
    // A stop queued against silence states nothing.
    const quiet = loopGrid(
      song(),
      O.some(
        position({
          kind: 'stopped',
          tracks: Array.from({ length: 8 }, (_, index) =>
            trackPosition(index, { queued: O.some({ kind: 'stop' as const }) }),
          ),
        }),
      ),
    );
    expect(quiet.scenes.flatMap((scene) => scene.cells).every((cell) => cell.state === 'idle')).toBe(true);
  });

  it('labels every state in words, so color is never the only carrier', () => {
    expect(
      (['idle', 'playing', 'queued', 'armed', 'restart-queued', 'stop-queued'] as const).map(
        loopCellStateLabel,
      ),
    ).toEqual(['', 'Playing', 'Queued', 'Armed', 'Restart queued', 'Stop queued']);
  });

  it('toggles performance mute and solo as engine commands, never project data', () => {
    const states: readonly (readonly [MixerState, MixerState, MixerState])[] = [
      ['on', 'muted', 'muted'],
      ['muted', 'muted', 'on'],
      ['muted', 'solo', 'solo'],
      ['solo', 'solo', 'on'],
    ];
    states.forEach(([standing, wanted, stated]) => {
      expect(performanceMixerCommand(trackOf(2), standing, wanted)).toEqual({
        kind: 'set-track-state',
        track: trackOf(2),
        state: stated,
      });
    });
  });

  it('maps number keys to scenes and zero to stop-all, refusing the rest', () => {
    expect(loopKeyCommand('1', 2)).toEqual(O.some({ kind: 'launch-scene', scene: 0 }));
    expect(loopKeyCommand('2', 2)).toEqual(O.some({ kind: 'launch-scene', scene: 1 }));
    expect(loopKeyCommand('3', 2)).toEqual(O.none);
    expect(loopKeyCommand('0', 2)).toEqual(O.some({ kind: 'stop-all' }));
    expect(loopKeyCommand('q', 2)).toEqual(O.none);
    expect(loopKeyCommand('1', 0)).toEqual(O.none);
  });
});

describe('the bar between reports', () => {
  it('interpolates on the context clock and clamps at the next boundary', () => {
    const stated = position();
    expect(loopBarProgress(stated, 100000, 100000)).toEqual({ fraction: 0.5, tickInBar: 960 });
    expect(loopBarProgress(stated, 100000, 102000).fraction).toBe(0.75);
    // A late report never draws the next bar, and never applies a queue.
    expect(loopBarProgress(stated, 100000, 999999)).toEqual({ fraction: 1, tickInBar: 1920 });
    expect(loopBarProgress(stated, 100000, 0).fraction).toBe(0);
  });

  it('stands still paused and at the start stopped', () => {
    expect(loopBarProgress(position({ kind: 'paused' }), 0, 999999).fraction).toBe(0.5);
    expect(
      loopBarProgress(position({ kind: 'stopped', sample: 0 }), 0, 999999),
    ).toEqual({ fraction: 0, tickInBar: 0 });
  });

  it('states the counter from one, the beat inside the bar', () => {
    expect(formatLoopCounter(5, 0, 480, 1920)).toBe('006.1');
    expect(formatLoopCounter(5, 960, 480, 1920)).toBe('006.3');
    // Clamped at the boundary, the last beat stands, not a fifth.
    expect(formatLoopCounter(5, 1920, 480, 1920)).toBe('006.4');
    expect(formatLoopCounter(0, 0, 480, 1920)).toBe('001.1');
  });

  it('keys a drawing by what a grid draws, not by the sample', () => {
    const first = position();
    expect(loopDrawingKey(position({ sample: 47000 }))).toBe(loopDrawingKey(first));
    expect(loopDrawingKey(position({ pendingPlan: { kind: 'waiting' } }))).not.toBe(
      loopDrawingKey(first),
    );
    expect(loopDrawingKey(position({ kind: 'paused' }))).not.toBe(loopDrawingKey(first));
    const queued = position({
      tracks: Array.from({ length: 8 }, (_, index) =>
        index === 0
          ? trackPosition(index, { queued: queuedLaunch('lead-a', 2) })
          : trackPosition(index),
      ),
    });
    expect(loopDrawingKey(queued)).not.toBe(loopDrawingKey(first));
  });
});

describe('scene edits', () => {
  it('offers note clips to chip tracks and patterns to the drum track', () => {
    const project = song();
    const chip = project.tracks.find((track) => track.index === 0);
    const drums = project.tracks.find((track) => track.index === 7);
    if (chip === undefined || drums === undefined) {
      throw new Error('fixture tracks missing');
    }
    expect(compatibleClips(project, chip).map((clip) => clip.id)).toEqual([
      'lead-a', 'lead-b', 'bass-a', 'pad-a',
    ]);
    expect(compatibleClips(project, drums).map((clip) => clip.id)).toEqual(['drums-a']);
  });

  it('adds a scene under an unused name, empty, through the domain', () => {
    const bare = unwrap(createEmptyProject('Bare'));
    const one = unwrap(applyCommand(bare, newSceneCommand(bare)));
    expect(one.scenes).toEqual([{ name: 'Scene 1', clips: [] }]);
    const two = unwrap(applyCommand(one, newSceneCommand(one)));
    expect(two.scenes.map((scene) => scene.name)).toEqual(['Scene 1', 'Scene 2']);
    // A song whose scenes are named otherwise still gets a fresh one.
    expect(newSceneCommand(song())).toEqual({
      kind: 'add-scene',
      scene: { name: 'Scene 1', clips: [] },
    });
  });

  it('assigns, replaces, and unassigns one track, the rest of the scene whole', () => {
    const project = song();
    const assigned = assignClipCommand(project, 0, trackOf(4), O.some(idOf('pad-a')));
    const done = unwrap(applyCommand(project, unwrapOption(assigned)));
    expect(done.scenes[0]?.clips).toContainEqual({ track: trackOf(4), clip: idOf('pad-a') });
    expect(done.scenes[0]?.clips).toHaveLength(4);
    const replaced = unwrap(
      applyCommand(done, unwrapOption(assignClipCommand(done, 0, trackOf(0), O.some(idOf('lead-b'))))),
    );
    expect(replaced.scenes[0]?.clips.filter((entry) => entry.track === 0)).toEqual([
      { track: trackOf(0), clip: idOf('lead-b') },
    ]);
    const cleared = unwrap(
      applyCommand(replaced, unwrapOption(assignClipCommand(replaced, 0, trackOf(0), O.none))),
    );
    expect(cleared.scenes[0]?.clips.some((entry) => entry.track === 0)).toBe(false);
    expect(cleared.scenes[1]).toEqual(project.scenes[1]);
    expect(assignClipCommand(project, 9, trackOf(0), O.none)).toEqual(O.none);
  });

  it('leaves a kind mismatch to the domain, refused by name', () => {
    const project = song();
    const command = unwrapOption(assignClipCommand(project, 0, trackOf(0), O.some(idOf('drums-a'))));
    expect(E.isLeft(applyCommand(project, command))).toBe(true);
  });

  it('renames a scene whole, clips kept, an absent scene absent', () => {
    const project = song();
    const done = unwrap(applyCommand(project, unwrapOption(renameSceneCommand(project, 1, '  drop '))));
    expect(done.scenes[1]?.name).toBe('drop');
    expect(done.scenes[1]?.clips).toEqual(project.scenes[1]?.clips);
    expect(renameSceneCommand(project, 9, 'x')).toEqual(O.none);
    // An empty name is the domain's refusal, not a quiet keep.
    const empty = unwrapOption(renameSceneCommand(project, 1, '   '));
    expect(E.isLeft(applyCommand(project, empty))).toBe(true);
  });
});

/** The value of a stated option, or the test stops. */
const unwrapOption = <T>(value: Option<T>): T => {
  if (O.isNone(value)) {
    throw new Error('fixture option was absent');
  }
  return value.value;
};
