import type {
  LoopEngineCommand,
  LoopPlayingPosition,
  LoopPosition,
  LoopTrackPosition,
} from '@kvadrat/audio-core/loop-engine';
import type { QueuedChange } from '@kvadrat/audio-core/loop-performance';
import type { MixerState } from '@kvadrat/domain/preset';
import type { Clip, Project, Scene, Track } from '@kvadrat/domain/project';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import { pipe } from 'fp-ts/lib/function.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

/**
 * The loop grid as a reading, never a model (ADR 0024): a project and
 * the position the engine last stated, read as eight tracks by scenes.
 * What plays, what is queued, and what is muted are the engine's data
 * whole - this module decides only what a cell states and what a press
 * on one means, so the screen can never draw a performance the engine
 * is not playing. A clip standing in two scenes plays in both cells,
 * because the clip is what plays; a scene states itself only where the
 * whole band matches it.
 */

/**
 * What one clip cell states. Armed is a queued launch under a stopped
 * transport - what pressing play sounds - and a restart or a stop
 * queued against the clip playing is its own state, not a queue drawn
 * over a clip that happens to sound.
 */
export type LoopCellState =
  | 'idle'
  | 'playing'
  | 'queued'
  | 'armed'
  | 'restart-queued'
  | 'stop-queued';

/** Which bar of its clip a playing cell stands in, from zero. */
export type LoopCellPhase = { readonly bar: number; readonly bars: number };

/**
 * One cell of the grid: a clip a scene assigns, with its state and
 * phase, or an empty slot, which is a stop for its track and states
 * one already queued.
 */
export type LoopCell =
  | {
      readonly kind: 'clip';
      readonly track: TrackIndex;
      readonly clip: Clip;
      readonly state: LoopCellState;
      readonly phase: Option<LoopCellPhase>;
    }
  | {
      readonly kind: 'empty';
      readonly track: TrackIndex;
      readonly state: 'idle' | 'stop-queued';
    };

/**
 * One track column: the track, the performance mixer state - the
 * project's only until a position stands, because that is what a fresh
 * performance is seeded with (ADR 0022) - and what the engine stated
 * playing and queued.
 */
export type LoopTrackReading = {
  readonly track: Track;
  readonly mixer: MixerState;
  readonly audible: 'audible' | 'silent';
  readonly playing: Option<LoopPlayingPosition>;
  readonly queued: Option<QueuedChange>;
};

/**
 * One scene row: the scene, its cells in track order, and what the
 * whole band says about it - playing, queued for the next bar, armed
 * under a stopped transport, or none of those.
 */
export type LoopSceneReading = {
  readonly index: number;
  readonly scene: Scene;
  readonly state: 'idle' | 'playing' | 'queued' | 'armed';
  readonly cells: readonly LoopCell[];
};

/** The grid whole, with the transport, bar, and waiting edit beside it. */
export type LoopGridReading = {
  readonly tracks: readonly LoopTrackReading[];
  readonly scenes: readonly LoopSceneReading[];
  readonly transport: LoopPosition['kind'];
  readonly bar: number;
  readonly pendingPlan: LoopPosition['pendingPlan'];
};

/** The position of one track, absent before a report stands. */
const trackPositionOf = (
  position: Option<LoopPosition>,
  track: TrackIndex,
): Option<LoopTrackPosition> =>
  pipe(
    position,
    O.chain((stated) => O.fromNullable(stated.tracks.find((entry) => entry.track === track))),
  );

/**
 * The state of a clip cell, read off its track alone: the queued
 * change judged against this clip first, because a queue is the newer
 * statement, then what plays. A stop queued against another clip
 * leaves this one idle, so pressing it launches over the stop in one
 * press, as the last command before a boundary wins in the engine.
 */
const clipCellState = (
  transport: LoopPosition['kind'],
  clip: Clip,
  playing: Option<LoopPlayingPosition>,
  queued: Option<QueuedChange>,
): LoopCellState => {
  const sounding = O.isSome(playing) && playing.value.clip === clip.id;
  if (O.isSome(queued) && queued.value.kind === 'launch' && queued.value.clip === clip.id) {
    return sounding ? 'restart-queued' : transport === 'stopped' ? 'armed' : 'queued';
  }
  if (sounding && O.isSome(queued) && queued.value.kind === 'stop') {
    return 'stop-queued';
  }
  return sounding ? 'playing' : 'idle';
};

/**
 * Whether the next bar is a scene whole: every assigned clip queued to
 * launch, and every empty track queued to stop or already silent with
 * nothing queued. A scene holding no clip states nothing, because
 * silence is not a scene playing.
 */
const sceneQueued = (
  scene: Scene,
  tracks: readonly LoopTrackReading[],
): boolean =>
  scene.clips.length > 0 &&
  tracks.every((entry) => {
    const assigned = scene.clips.find((slot) => slot.track === entry.track.index);
    if (assigned === undefined) {
      return (
        (O.isSome(entry.queued) && entry.queued.value.kind === 'stop') ||
        (O.isNone(entry.queued) && O.isNone(entry.playing))
      );
    }
    return (
      O.isSome(entry.queued) &&
      entry.queued.value.kind === 'launch' &&
      entry.queued.value.clip === assigned.clip
    );
  });

/** Whether the band sounding is a scene whole, empty tracks silent. */
const scenePlaying = (scene: Scene, tracks: readonly LoopTrackReading[]): boolean =>
  scene.clips.length > 0 &&
  tracks.every((entry) => {
    const assigned = scene.clips.find((slot) => slot.track === entry.track.index);
    return assigned === undefined
      ? O.isNone(entry.playing)
      : O.isSome(entry.playing) && entry.playing.value.clip === assigned.clip;
  });

/**
 * The grid, read in one step from a project and a position. Before a
 * position stands - loop mode entered, the first report not yet back -
 * everything is idle and stopped under the project's mixer, which is
 * exactly the performance the engine just made.
 */
export const loopGrid = (
  project: Project,
  position: Option<LoopPosition>,
): LoopGridReading => {
  const transport = O.isSome(position) ? position.value.kind : 'stopped';
  const statedTracks = project.tracks
    .toSorted((first, second) => first.index - second.index)
    .map((track): LoopTrackReading => {
      const stated = trackPositionOf(position, track.index);
      return {
        track,
        mixer: O.isSome(stated) ? stated.value.mixer : track.mixer.state,
        audible: 'audible',
        playing: pipe(stated, O.chain((entry) => entry.playing)),
        queued: pipe(stated, O.chain((entry) => entry.queued)),
      };
    });
  const soloed = statedTracks.some((entry) => entry.mixer === 'solo');
  const tracks = statedTracks.map((entry): LoopTrackReading => ({
    ...entry,
    // The mixer's own rule, stated once here for the drawing: a solo
    // anywhere silences everything not solo, as the engine ramps it.
    audible: (soloed ? entry.mixer === 'solo' : entry.mixer !== 'muted') ? 'audible' : 'silent',
  }));
  return {
    tracks,
    scenes: project.scenes.map((scene, index): LoopSceneReading => ({
      index,
      scene,
      state: sceneQueued(scene, tracks)
        ? transport === 'stopped'
          ? 'armed'
          : 'queued'
        : scenePlaying(scene, tracks)
          ? 'playing'
          : 'idle',
      cells: tracks.map((entry): LoopCell => {
        const assigned = scene.clips.find((slot) => slot.track === entry.track.index);
        const clip =
          assigned === undefined
            ? undefined
            : project.clips.find((candidate) => candidate.id === assigned.clip);
        if (clip === undefined) {
          return {
            kind: 'empty',
            track: entry.track.index,
            // A stop queued against silence - a scene's empty slots
            // while stopped, stop-all over quiet tracks - states
            // nothing, because nothing is about to change.
            state:
              O.isSome(entry.playing) &&
              O.isSome(entry.queued) &&
              entry.queued.value.kind === 'stop'
                ? 'stop-queued'
                : 'idle',
          };
        }
        return {
          kind: 'clip',
          track: entry.track.index,
          clip,
          state: clipCellState(transport, clip, entry.playing, entry.queued),
          phase:
            O.isSome(entry.playing) && entry.playing.value.clip === clip.id
              ? O.some({ bar: entry.playing.value.phaseBar, bars: entry.playing.value.bars })
              : O.none,
        };
      }),
    })),
    transport,
    bar: O.isSome(position) ? position.value.bar : 0,
    pendingPlan: O.isSome(position) ? position.value.pendingPlan : { kind: 'none' },
  };
};

/**
 * What a press on a cell asks the engine for. An idle clip launches at
 * the next bar and a playing one queues its restart, as the scheduler
 * states them; a cell already stating a queue - queued, armed, a
 * restart, a stop - cancels that queue, because pressing the thing
 * that is blinking is how a performer takes it back; an empty cell
 * stops its track. One press, one engine command, and the engine's
 * next report is what the grid draws - nothing is applied here.
 */
export const loopCellCommand = (cell: LoopCell): LoopEngineCommand => {
  if (cell.kind === 'empty') {
    return cell.state === 'stop-queued'
      ? { kind: 'cancel-queued', track: cell.track }
      : { kind: 'stop-track', track: cell.track };
  }
  switch (cell.state) {
    case 'idle':
    case 'playing':
      return { kind: 'launch-clip', track: cell.track, clip: cell.clip.id };
    case 'queued':
    case 'armed':
    case 'restart-queued':
    case 'stop-queued':
      return { kind: 'cancel-queued', track: cell.track };
  }
};

/**
 * A cell state in words, empty only where nothing stands: color and
 * blinking are never the only carrier of a launch about to land.
 */
export const loopCellStateLabel = (state: LoopCellState): string => {
  switch (state) {
    case 'idle':
      return '';
    case 'playing':
      return 'Playing';
    case 'queued':
      return 'Queued';
    case 'armed':
      return 'Armed';
    case 'restart-queued':
      return 'Restart queued';
    case 'stop-queued':
      return 'Stop queued';
  }
};

/**
 * Mute or solo as a performance gesture: an engine command toggling
 * the state the performance stands in, never a project command, so it
 * does not undo, autosave, or change an export (ADR 0022).
 */
export const performanceMixerCommand = (
  track: TrackIndex,
  standing: MixerState,
  wanted: MixerState,
): LoopEngineCommand => ({
  kind: 'set-track-state',
  track,
  state: standing === wanted ? 'on' : wanted,
});

/**
 * The performance command a key states: a digit launches that scene
 * from one, zero stops everything at the next bar, and anything else -
 * a scene the song does not hold included - states nothing rather than
 * a refusal for a key nobody meant as a launch.
 */
export const loopKeyCommand = (key: string, scenes: number): Option<LoopEngineCommand> => {
  if (key === '0') {
    return O.some({ kind: 'stop-all' });
  }
  const scene = '123456789'.indexOf(key);
  return scene >= 0 && key.length === 1 && scene < scenes
    ? O.some({ kind: 'launch-scene', scene })
    : O.none;
};

/** Where inside its bar a performance stands: a fraction, and ticks. */
export type LoopBarProgress = { readonly fraction: number; readonly tickInBar: number };

/**
 * A reported position carried to now on the context clock, clamped
 * inside the bar it was reported between. A report that arrives late
 * therefore stands at the boundary and never draws the next bar, and
 * no queue is ever applied on this side of the thread: the bar entered
 * is reported by the engine when it lands, and only then drawn.
 * Paused stands where it froze; stopped stands at the start.
 */
export const loopBarProgress = (
  position: LoopPosition,
  contextFrame: number,
  nowFrame: number,
): LoopBarProgress => {
  if (position.kind === 'stopped') {
    return { fraction: 0, tickInBar: 0 };
  }
  const sample =
    position.kind === 'playing' ? position.sample + (nowFrame - contextFrame) : position.sample;
  const clamped = Math.min(Math.max(sample, position.barStartSample), position.nextBarSample);
  const fraction =
    position.nextBarSample > position.barStartSample
      ? (clamped - position.barStartSample) / (position.nextBarSample - position.barStartSample)
      : 0;
  return { fraction, tickInBar: fraction * position.barTicks };
};

/**
 * The loop counter as hardware states it: the performance bar from
 * one, three digits, a dot, and the beat inside it. Unbounded, unlike
 * a song position, and a progress clamped at the boundary states the
 * last beat rather than inventing one past the meter.
 */
export const formatLoopCounter = (
  bar: number,
  tickInBar: number,
  beatTicks: number,
  barTicks: number,
): string => {
  const clamped = Math.min(Math.max(tickInBar, 0), Math.max(0, barTicks - 1));
  const beat = Math.floor(clamped / beatTicks) + 1;
  return `${String(bar + 1).padStart(3, '0')}.${String(beat)}`;
};

/**
 * What a grid drawing depends on, as one key: transport, bar, a
 * waiting edit, and every track whole - never the sample or the tick,
 * which move ten times a second and belong to the bar line drawn per
 * frame in the DOM. A report whose key stands unchanged re-renders
 * nothing.
 */
export const loopDrawingKey = (position: LoopPosition): string =>
  JSON.stringify({
    kind: position.kind,
    bar: position.bar,
    pendingPlan: position.pendingPlan,
    tracks: position.tracks,
  });
