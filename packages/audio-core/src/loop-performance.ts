import type { MixerState } from '@kvadrat/domain/preset';
import type { BarCount, Identifier } from '@kvadrat/domain/primitives';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import { parseTrackIndex, TRACK_COUNT } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import { pipe } from 'fp-ts/lib/function.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

/**
 * The loop scheduler as a pure state machine, with no audio in it
 * (ADR 0022): what plays on each of the eight tracks, what is queued
 * for the next bar boundary, and the performance mixer, over a catalog
 * that knows a clip only as a name and a length in bars. A command
 * queues and a boundary applies, and those are the only two things
 * that can happen, which is what makes the concurrency claims small
 * enough to state as transitions: no command moves what plays, a scene
 * queues every track in one step or is refused whole, and a boundary
 * applies exactly the queue and leaves none. Samples, voices, and
 * where a boundary falls are the loop engine's business; this module
 * never sees a sample, so a launch cannot tear a bar here by
 * construction and the engine owes only the boundary's sample.
 *
 * A performance is not project data. It is never saved, never undoable,
 * and never written into the arrangement; the project states the
 * scenes and clips, and a performance is one playing of them.
 */

declare const performanceBarBrand: unique symbol;

/**
 * One bar of a performance, counted from zero at the bar playback
 * started on. Unbounded, unlike a bar of a song: a loop machine plays
 * until it is stopped, and no song length stands behind this number.
 * Distinct from a sample and from a tick so the three can never be
 * passed for one another where a boundary is computed.
 */
export type PerformanceBar = number & { readonly [performanceBarBrand]: 'PerformanceBar' };

/**
 * Type predicate for a legal performance bar.
 */
const isPerformanceBar = (value: number): value is PerformanceBar =>
  Number.isSafeInteger(value) && value >= 0;

/**
 * Brands a bar this module has already proven. Reaching the throw is
 * a programmer bug, not bad input: bars are counted here, never read.
 */
const barOfProven = (value: number): PerformanceBar => {
  if (!isPerformanceBar(value)) {
    throw new Error(`Proven performance bar was not a bar: ${String(value)}`);
  }
  return value;
};

/** The bar a performance starts on. */
export const ZERO_PERFORMANCE_BAR: PerformanceBar = barOfProven(0);

/**
 * The bar after a bar. A performance always has a next bar, which is
 * the liveness claim in one function: nothing a command, an edit, or
 * a boundary does can leave the scheduler without one.
 */
export const nextPerformanceBar = (bar: PerformanceBar): PerformanceBar => barOfProven(bar + 1);

/**
 * One clip a track can launch, as the scheduler knows it: its name and
 * its length in whole bars. Whole bars is the domain's own rule - a
 * clip states a `BarCount`, so a clip of a bar and a half is
 * unrepresentable and bar quantization never has to decide what a
 * fractional loop would mean.
 */
export type LoopCatalogClip = {
  readonly clip: Identifier;
  readonly bars: BarCount;
};

/**
 * What a performance can be played over: the launchable clips of each
 * of the eight tracks in track order, and the scenes, each one slot a
 * track in track order, absent where the scene states no clip. The
 * loop plan builds this from a project - the clips its scenes assign,
 * and no others, so a clip in no scene is not launchable until a scene
 * holds it - and the scheduler judges every command against it.
 */
export type LoopCatalog = {
  readonly tracks: readonly (readonly LoopCatalogClip[])[];
  readonly scenes: readonly (readonly Option<Identifier>[])[];
};

/**
 * One clip playing on a track: which clip, how many bars it lasts, and
 * the bar it was launched on. The launch bar is the whole of its
 * phase - a clip starts at its beginning at its launch bar and loops
 * at its own length from there, so two clips launched together and a
 * clip launched a bar later are different music, stated rather than
 * re-derived from a global grid that would move a clip nobody touched.
 */
export type PlayingClip = {
  readonly clip: Identifier;
  readonly bars: BarCount;
  readonly startedBar: PerformanceBar;
};

/**
 * What a track is queued to do at the next bar boundary: launch a clip
 * from its beginning, or stop. One queued change a track, because the
 * last command before the boundary wins - a stop after a launch is a
 * stop, a launch after a stop is that launch - and a queue of changes
 * a boundary could only apply the last of would be a state with no
 * meaning.
 */
export type QueuedChange =
  | { readonly kind: 'launch'; readonly clip: Identifier; readonly bars: BarCount }
  | { readonly kind: 'stop' };

/**
 * One track of a performance: at most one clip playing, at most one
 * change queued, and its performance mixer state. The mixer state is
 * the performance's own, seeded from the project when loop mode is
 * entered and never written back (ADR 0022): muting a track on stage
 * is not an edit, does not undo, and does not change what an export
 * sounds like.
 */
export type TrackPerformance = {
  readonly playing: Option<PlayingClip>;
  readonly queued: Option<QueuedChange>;
  readonly mixer: MixerState;
};

/**
 * A whole performance: eight tracks in track order, and nothing else.
 * Where playback stands - the sample, the bar, the voices - is the
 * engine's; this is what a screen draws as playing, queued, and muted.
 */
export type LoopPerformance = {
  readonly tracks: readonly TrackPerformance[];
};

/**
 * Everything a performer can ask of the scheduler, as data. Launching
 * the clip already playing queues its restart from its beginning;
 * cancelling clears a queue and leaves what plays playing; a scene
 * queues every track, an empty slot as a stop, because a scene is a
 * statement about the whole band and a track left ringing from the
 * last scene is the surprise, not the silence (ADR 0022). A mixer
 * state is the one command that is not quantized: it stands at once,
 * and the engine ramps the gain it states.
 */
export type LoopPerformanceCommand =
  | { readonly kind: 'launch-clip'; readonly track: TrackIndex; readonly clip: Identifier }
  | { readonly kind: 'stop-track'; readonly track: TrackIndex }
  | { readonly kind: 'cancel-queued'; readonly track: TrackIndex }
  | { readonly kind: 'launch-scene'; readonly scene: number }
  | { readonly kind: 'stop-all' }
  | {
      readonly kind: 'set-track-state';
      readonly track: TrackIndex;
      readonly state: MixerState;
    };

/**
 * Why a performance command was refused, as data: a clip the catalog
 * does not hold on that track - in no scene, on another track, or
 * removed by an edit - or a scene position the catalog does not have,
 * with the count it was judged against. A refusal changes nothing,
 * a scene included: there is no half-launched scene to recover from.
 */
export type LoopCommandError =
  | { readonly kind: 'clip-not-launchable'; readonly track: TrackIndex; readonly clip: Identifier }
  | { readonly kind: 'scene-not-found'; readonly scene: number; readonly scenes: number };

/**
 * The track index of a position in the eight, proven by the position
 * itself.
 */
const trackIndexOf = (index: number): TrackIndex =>
  pipe(
    parseTrackIndex(index),
    E.match(
      () => {
        throw new Error(`A position in the eight tracks was not a track: ${String(index)}`);
      },
      (track) => track,
    ),
  );

/**
 * A fresh performance: nothing playing, nothing queued, and the mixer
 * states the project stated, in track order. A state list of another
 * length is a caller bug the plan cannot state; tracks past it stand
 * on rather than the performance coming up short of eight.
 */
export const initialLoopPerformance = (
  mixer: readonly MixerState[],
): LoopPerformance => ({
  tracks: Array.from({ length: TRACK_COUNT }, (_, index) => ({
    playing: O.none,
    queued: O.none,
    mixer: mixer[index] ?? 'on',
  })),
});

/**
 * The catalog clip a track holds under a name, absent where it holds
 * no such clip.
 */
const catalogClip = (
  catalog: LoopCatalog,
  track: number,
  clip: Identifier,
): Option<LoopCatalogClip> =>
  O.fromNullable((catalog.tracks[track] ?? []).find((candidate) => candidate.clip === clip));

/**
 * A performance with one track restated, the other seven untouched.
 */
const withTrack = (
  performance: LoopPerformance,
  track: TrackIndex,
  restate: (entry: TrackPerformance) => TrackPerformance,
): LoopPerformance => ({
  tracks: performance.tracks.map((entry, index) => (index === track ? restate(entry) : entry)),
});

/**
 * Applies one performer command, purely. Every launch and stop only
 * queues: what plays does not move here, at any moment a command
 * arrives, which is the bar-quantization claim this module can make
 * whole. A scene is judged before anything is queued and queues all
 * eight tracks in the one value it returns, so atomicity is not a
 * lock or a hope but the shape of the function.
 */
export const applyLoopPerformanceCommand = (
  catalog: LoopCatalog,
  performance: LoopPerformance,
  command: LoopPerformanceCommand,
): Either<LoopCommandError, LoopPerformance> => {
  switch (command.kind) {
    case 'launch-clip':
      return pipe(
        catalogClip(catalog, command.track, command.clip),
        O.match(
          (): Either<LoopCommandError, LoopPerformance> =>
            E.left({ kind: 'clip-not-launchable', track: command.track, clip: command.clip }),
          (clip) =>
            E.right(
              withTrack(performance, command.track, (entry) => ({
                ...entry,
                queued: O.some({ kind: 'launch', clip: clip.clip, bars: clip.bars }),
              })),
            ),
        ),
      );
    case 'stop-track':
      return E.right(
        withTrack(performance, command.track, (entry) => ({
          ...entry,
          queued: O.some({ kind: 'stop' }),
        })),
      );
    case 'cancel-queued':
      return E.right(withTrack(performance, command.track, (entry) => ({ ...entry, queued: O.none })));
    case 'stop-all':
      return E.right({
        tracks: performance.tracks.map((entry) => ({ ...entry, queued: O.some({ kind: 'stop' }) })),
      });
    case 'set-track-state':
      return E.right(
        withTrack(performance, command.track, (entry) => ({ ...entry, mixer: command.state })),
      );
    case 'launch-scene': {
      const scene = catalog.scenes[command.scene];
      if (scene === undefined || !Number.isSafeInteger(command.scene)) {
        return E.left({
          kind: 'scene-not-found',
          scene: command.scene,
          scenes: catalog.scenes.length,
        });
      }
      return E.right({
        tracks: performance.tracks.map((entry, index) => ({
          ...entry,
          queued: O.some(
            pipe(
              scene[index] ?? O.none,
              O.chain((clip) => catalogClip(catalog, index, clip)),
              O.match(
                (): QueuedChange => ({ kind: 'stop' }),
                (clip): QueuedChange => ({ kind: 'launch', clip: clip.clip, bars: clip.bars }),
              ),
            ),
          ),
        })),
      });
    }
  }
};

/**
 * Enters a bar: every queued change applies, in the one value
 * returned, and the tracks that switched are named so the engine can
 * account for their sounding voices. A launch starts its clip at this
 * bar, a stop leaves the track silent, and a track with nothing queued
 * is exactly as it was, phase included. This is the only function that
 * moves what plays, and the engine calls it only at a bar boundary
 * sample.
 */
export const enterPerformanceBar = (
  performance: LoopPerformance,
  bar: PerformanceBar,
): { readonly performance: LoopPerformance; readonly switched: readonly TrackIndex[] } => ({
  performance: {
    tracks: performance.tracks.map((entry) =>
      pipe(
        entry.queued,
        O.match(
          () => entry,
          (queued): TrackPerformance => ({
            ...entry,
            queued: O.none,
            playing:
              queued.kind === 'stop'
                ? O.none
                : O.some({ clip: queued.clip, bars: queued.bars, startedBar: bar }),
          }),
        ),
      ),
    ),
  },
  switched: performance.tracks.flatMap((entry, index) =>
    O.isSome(entry.queued) ? [trackIndexOf(index)] : [],
  ),
});

/**
 * Which bar of its clip a playing clip stands in at a performance bar,
 * from zero: the bars since its launch, at its own length. A bar
 * before the launch states the clip's first bar rather than a negative
 * phase no caller could schedule; the engine never asks one.
 */
export const clipPhaseBar = (playing: PlayingClip, bar: PerformanceBar): number =>
  Math.max(0, bar - playing.startedBar) % playing.bars;

/**
 * Whether a track sounds under the performance mixer: if any track is
 * solo, only solo tracks sound; otherwise everything not muted does.
 * The same rule the project mixer states, over the performance's own
 * states.
 */
export const isPerformanceTrackAudible = (
  performance: LoopPerformance,
  track: TrackIndex,
): boolean =>
  performance.tracks.some((entry) => entry.mixer === 'solo')
    ? performance.tracks[track]?.mixer === 'solo'
    : performance.tracks[track]?.mixer !== 'muted';

/**
 * The performance a stopped transport leaves: nothing playing, and
 * what would have sounded next armed as a queued launch - a queued
 * change winning over the clip it was queued against, a queued stop
 * arming nothing. Pressing play again starts the band together from
 * bar zero, each clip at its beginning, which is what a stop in a loop
 * machine is for; a screen draws the armed clips as queued, because
 * that is what they are.
 */
export const stopLoopPerformance = (performance: LoopPerformance): LoopPerformance => ({
  tracks: performance.tracks.map((entry) => ({
    ...entry,
    playing: O.none,
    queued: pipe(
      entry.queued,
      O.match(
        () =>
          pipe(
            entry.playing,
            O.map(
              (playing): QueuedChange => ({
                kind: 'launch',
                clip: playing.clip,
                bars: playing.bars,
              }),
            ),
          ),
        (queued) => (queued.kind === 'launch' ? O.some(queued) : O.none),
      ),
    ),
  })),
});

/**
 * A performance judged against the catalog an edit stated. A playing
 * clip the edit removed stops - its track is named, so the engine can
 * release its voices at the boundary the edit lands on - a clip the
 * edit resized keeps its launch bar and takes the new length, so its
 * phase is the new loop read from where it was launched, and a queued
 * clip that is gone clears its queue rather than stopping a track
 * whose clip survived. Mixer states are the performance's and no edit
 * touches them.
 */
export const reconcileLoopPerformance = (
  catalog: LoopCatalog,
  performance: LoopPerformance,
): { readonly performance: LoopPerformance; readonly removed: readonly TrackIndex[] } => {
  const tracks = performance.tracks.map((entry, index): TrackPerformance => ({
    ...entry,
    playing: pipe(
      entry.playing,
      O.chain((playing) =>
        pipe(
          catalogClip(catalog, index, playing.clip),
          O.map((clip): PlayingClip => ({ ...playing, bars: clip.bars })),
        ),
      ),
    ),
    queued: pipe(
      entry.queued,
      O.chain((queued) =>
        queued.kind === 'stop'
          ? O.some(queued)
          : pipe(
              catalogClip(catalog, index, queued.clip),
              O.map((clip): QueuedChange => ({ kind: 'launch', clip: clip.clip, bars: clip.bars })),
            ),
      ),
    ),
  }));
  return {
    performance: { tracks },
    removed: performance.tracks.flatMap((entry, index) =>
      O.isSome(entry.playing) && O.isNone(tracks[index]?.playing ?? O.none)
        ? [trackIndexOf(index)]
        : [],
    ),
  };
};
