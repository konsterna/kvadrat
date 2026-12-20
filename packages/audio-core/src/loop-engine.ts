import type { MixerState } from '@kvadrat/domain/preset';
import type { Tempo } from '@kvadrat/domain/primitives';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import { parseTrackIndex } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import { pipe } from 'fp-ts/lib/function.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { SampleRate } from './dsp-options.ts';
import { drumVelocityGain } from './drums.ts';
import type { EngineAssets } from './engine.ts';
import type { BlockVoice, KernelVoice, MasterState, VoiceLevel } from './kernel.ts';
import {
  createMasterState,
  releaseKernelVoice,
  renderKernelBlock,
  startChipVoice,
  startSampledVoice,
  startSynthDrumVoice,
  writeSilence,
} from './kernel.ts';
import type {
  LoopCommandError,
  LoopPerformance,
  LoopPerformanceCommand,
  PerformanceBar,
  PlayingClip,
  QueuedChange,
} from './loop-performance.ts';
import {
  applyLoopPerformanceCommand,
  clipPhaseBar,
  enterPerformanceBar,
  initialLoopPerformance,
  isPerformanceTrackAudible,
  nextPerformanceBar,
  reconcileLoopPerformance,
  stopLoopPerformance,
  ZERO_PERFORMANCE_BAR,
} from './loop-performance.ts';
import type { LoopPlan, LoopPlanEvent } from './loop-plan.ts';
import { catalogOfLoopPlan } from './loop-plan.ts';
import type { RenderError } from './plan.ts';
import { derivedEventSeed, sameMaster } from './plan.ts';
import { sampleToTicks, tickToSample } from './timing.ts';

/**
 * The loop machine over sound (ADR 0022): the pure scheduler of
 * `loop-performance.ts` given samples, voices, and the one kernel the
 * arrangement already renders through. There is no second DSP here and
 * no second scheduler: a block is rendered span by span, a span ending
 * wherever a bar boundary falls inside it, and the scheduler is asked
 * to enter a bar only at that boundary sample. A launch therefore
 * lands on the exact sample the absolute tick states, at any block
 * size, whatever moment of the bar it was queued at - and a command
 * that arrives standing on a boundary not yet rendered lands on that
 * boundary, not the one after, because the boundary is entered when
 * its first sample is rendered and not before.
 *
 * Boundaries are computed from an anchor - a bar and the sample it
 * stood at - in one step, never accumulated, so a performance does not
 * drift however long it plays. The anchor is bar zero at sample zero
 * until an edit states another tempo or meter, which lands on a
 * boundary and re-anchors there: the boundary is the old tempo's
 * sample, the bar after it the new tempo's length.
 */

/**
 * Where a playing or paused performance stands: the next sample to
 * render, the bar that sample belongs to, and the anchor boundaries
 * are computed from. A sample standing exactly on its bar's first
 * sample is a boundary not yet entered, by construction: entering one
 * renders at least a frame, so no state has to remember whether it
 * happened.
 */
type Standing = {
  readonly sample: number;
  readonly bar: PerformanceBar;
  readonly anchorBar: PerformanceBar;
  readonly anchorSample: number;
};

/**
 * The loop transport. Stopped stands nowhere, with the band armed as
 * queued launches and nothing sounding; playing advances; paused is
 * playing frozen, voices and effect lines exactly where they stood,
 * as the arrangement transport already decided pause means.
 */
export type LoopTransport =
  | { readonly kind: 'stopped' }
  | ({ readonly kind: 'playing' } & Standing)
  | ({ readonly kind: 'paused' } & Standing);

/**
 * Everything a performer or a screen can ask of the loop engine, as
 * data: the transport, and the scheduler's own commands whole.
 */
export type LoopEngineCommand =
  | { readonly kind: 'play' }
  | { readonly kind: 'pause' }
  | { readonly kind: 'stop' }
  | LoopPerformanceCommand;

/**
 * The order the mix adds one voice in: the bar it started in, its
 * track, and its place in its clip. A whole order over every voice a
 * performance can state, so float32 addition stands in the same order
 * at any block size, a ringing crash from the last bar included.
 */
type VoiceOrder = {
  readonly bar: number;
  readonly track: number;
  readonly index: number;
};

/**
 * One voice sounding in a performance: the kernel voice, its mix
 * order, its track - what a switch releases and a mute ramps - and the
 * gains and sends it started under. A voice keeps the snapshot it
 * started under; an edit governs what starts next.
 */
type LoopVoice = {
  readonly order: VoiceOrder;
  readonly track: TrackIndex;
  readonly voice: KernelVoice;
  readonly gainLeft: number;
  readonly gainRight: number;
  readonly delaySend: number;
  readonly reverbSend: number;
};

/**
 * The whole loop engine as explicit data a driver threads from block
 * to block: the plan sounding, the assets, the transport, the
 * performance, the master section, the voices, the performance level
 * of each track in whole steps of its ramp, and an edit waiting for the
 * next bar boundary. Linear, as the kernel states: rendering advances
 * voices and effect lines in place. The observable contract is exact -
 * same plan, commands at the same samples, any block sizes, same
 * samples.
 */
export type LoopEngineState = {
  readonly plan: LoopPlan;
  readonly assets: EngineAssets;
  readonly transport: LoopTransport;
  readonly performance: LoopPerformance;
  readonly master: MasterState;
  readonly voices: readonly LoopVoice[];
  readonly levels: readonly number[];
  readonly pending: Option<LoopPlan>;
};

/**
 * What a rendered block can report: a bar was entered - the moment
 * queued launches became playing clips, so a screen need not wait for
 * a position cadence to draw it - or a waiting edit took effect on
 * that boundary.
 */
export type LoopNotice =
  | { readonly kind: 'bar-entered'; readonly bar: PerformanceBar }
  | { readonly kind: 'plan-applied' };

/**
 * Why the loop engine refused, as data: a sounding kit nobody
 * supplied, a scheduler refusal whole, a block whose channels disagree
 * or that has no frames, or a plan compiled at another rate.
 */
export type LoopEngineError =
  | RenderError
  | LoopCommandError
  | { readonly kind: 'invalid-block'; readonly leftFrames: number; readonly rightFrames: number }
  | {
      readonly kind: 'sample-rate-mismatch';
      readonly engineRate: number;
      readonly planRate: number;
    };

/**
 * One clip playing, as a screen draws it: the scheduler's clip and
 * which bar of it stands.
 */
export type LoopPlayingPosition = PlayingClip & { readonly phaseBar: number };

/**
 * One track of a position: what plays, what is queued for the next
 * boundary, and the performance mixer state.
 */
export type LoopTrackPosition = {
  readonly track: TrackIndex;
  readonly playing: Option<LoopPlayingPosition>;
  readonly queued: Option<QueuedChange>;
  readonly mixer: MixerState;
};

/**
 * Where a performance stands, whole, for a screen: the transport, the
 * bar and the samples it stands between, the fractional tick inside
 * it, the tempo, rate, and bar length an interpolation on a context
 * clock needs, whether an edit waits for the boundary, and every track
 * as playing, queued, and muted. Stopped states bar zero and the
 * armed clips as queued, because that is what pressing play sounds.
 */
export type LoopPosition = {
  readonly kind: LoopTransport['kind'];
  readonly bar: PerformanceBar;
  readonly sample: number;
  readonly barStartSample: number;
  readonly nextBarSample: number;
  readonly tickInBar: number;
  readonly barTicks: number;
  readonly tempo: Tempo;
  readonly sampleRate: SampleRate;
  readonly pendingPlan: { readonly kind: 'none' } | { readonly kind: 'waiting' };
  readonly tracks: readonly LoopTrackPosition[];
};

/**
 * How long a performance mute takes to arrive, in seconds: long enough
 * not to click, short enough to be the gesture the performer made.
 */
const MUTE_RAMP_SECONDS = 0.005;

/**
 * The refusal a plan earns from the assets, absent where it can sound:
 * a launchable clip states drum events and the kit they name was not
 * supplied. Judged over the grid, not over what happens to be playing,
 * so a launch can never discover a missing kit on stage.
 */
const kitRefusal = (plan: LoopPlan, assets: EngineAssets): Option<RenderError> =>
  plan.tracks.some((track) =>
    track.clips.some((clip) =>
      clip.barEvents.some((events) => events.some((event) => event.kind === 'drum')),
    ),
  ) && O.isNone(assets[plan.drumKit])
    ? O.some({ kind: 'drum-kit-not-supplied', kit: plan.drumKit })
    : O.none;

/**
 * The track index of a position in the eight, proven by the position.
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
 * The sample a bar boundary stands at, from the anchor in one step and
 * rounded once, as every absolute position in the core is computed.
 */
const boundarySample = (plan: LoopPlan, standing: Standing, bar: number): number =>
  standing.anchorSample +
  tickToSample((bar - standing.anchorBar) * plan.barTicks, plan.tempo, plan.sampleRate);

/**
 * The steps a whole mute ramp holds at a rate, at least one.
 */
const rampSteps = (sampleRate: SampleRate): number =>
  Math.max(1, Math.round(MUTE_RAMP_SECONDS * sampleRate));

/**
 * The level each track's ramp is making for, in whole steps: a whole
 * ramp where it sounds under the performance mixer, none where it does
 * not.
 */
const targetLevels = (performance: LoopPerformance, sampleRate: SampleRate): readonly number[] =>
  performance.tracks.map((_, index) =>
    isPerformanceTrackAudible(performance, trackIndexOf(index)) ? rampSteps(sampleRate) : 0,
  );

/**
 * A loop engine at rest on a plan: stopped, nothing armed, the
 * performance mixer seeded from the project, or the refusal where the
 * grid sounds a kit nobody supplied.
 */
export const createLoopEngine = (
  plan: LoopPlan,
  assets: EngineAssets,
): Either<RenderError, LoopEngineState> =>
  pipe(
    kitRefusal(plan, assets),
    O.match(
      (): Either<RenderError, LoopEngineState> => {
        const performance = initialLoopPerformance(plan.initialMixer);
        return E.right({
          plan,
          assets,
          transport: { kind: 'stopped' },
          performance,
          master: createMasterState(plan.master, plan.sampleRate),
          voices: [],
          levels: targetLevels(performance, plan.sampleRate),
          pending: O.none,
        });
      },
      (error) => E.left(error),
    ),
  );

/**
 * The engine with new assets, or the refusal where the sounding grid
 * or the edit waiting for its boundary would lose its kit.
 */
export const setLoopEngineAssets = (
  state: LoopEngineState,
  assets: EngineAssets,
): Either<RenderError, LoopEngineState> =>
  pipe(
    kitRefusal(state.plan, assets),
    O.alt(() => pipe(state.pending, O.chain((plan) => kitRefusal(plan, assets)))),
    O.match(
      (): Either<RenderError, LoopEngineState> => E.right({ ...state, assets }),
      (error) => E.left(error),
    ),
  );

/**
 * Where the performance stands, whole. See {@link LoopPosition}.
 */
export const loopPosition = (state: LoopEngineState): LoopPosition => {
  const standing: Standing =
    state.transport.kind === 'stopped'
      ? { sample: 0, bar: ZERO_PERFORMANCE_BAR, anchorBar: ZERO_PERFORMANCE_BAR, anchorSample: 0 }
      : state.transport;
  return {
    kind: state.transport.kind,
    bar: standing.bar,
    sample: standing.sample,
    barStartSample: boundarySample(state.plan, standing, standing.bar),
    nextBarSample: boundarySample(state.plan, standing, standing.bar + 1),
    tickInBar:
      state.transport.kind === 'stopped'
        ? 0
        : sampleToTicks(standing.sample - standing.anchorSample, state.plan.tempo, state.plan.sampleRate) -
          (standing.bar - standing.anchorBar) * state.plan.barTicks,
    barTicks: state.plan.barTicks,
    tempo: state.plan.tempo,
    sampleRate: state.plan.sampleRate,
    pendingPlan: O.isSome(state.pending) ? { kind: 'waiting' } : { kind: 'none' },
    tracks: state.performance.tracks.map((entry, index) => ({
      track: trackIndexOf(index),
      playing: pipe(
        entry.playing,
        O.map((playing) => ({ ...playing, phaseBar: clipPhaseBar(playing, standing.bar) })),
      ),
      queued: entry.queued,
      mixer: entry.mixer,
    })),
  };
};

/**
 * A plan taken into effect over a performance: the clips judged
 * against the new grid, and the tracks whose clip the edit removed.
 */
const adopted = (
  state: LoopEngineState,
  plan: LoopPlan,
): { readonly performance: LoopPerformance; readonly removed: readonly TrackIndex[] } =>
  reconcileLoopPerformance(catalogOfLoopPlan(plan), state.performance);

/**
 * The engine stopped: silence, fresh effect lines, the band armed, and
 * an edit that was waiting for a boundary taken at once, because a
 * stopped performance has no bar to tear.
 */
const stopped = (state: LoopEngineState): LoopEngineState => {
  const plan = O.isSome(state.pending) ? state.pending.value : state.plan;
  const armed: LoopEngineState = { ...state, performance: stopLoopPerformance(state.performance) };
  const performance = adopted(armed, plan).performance;
  return {
    ...state,
    plan,
    transport: { kind: 'stopped' },
    performance,
    master: createMasterState(plan.master, plan.sampleRate),
    voices: [],
    levels: targetLevels(performance, plan.sampleRate),
    pending: O.none,
  };
};

/**
 * Applies one command. Play starts the armed band at bar zero or
 * resumes the frozen sample; pause freezes; stop silences and arms
 * what would have sounded next. A scheduler command is judged against
 * the grid that will stand at the boundary it lands on - the waiting
 * edit where one waits - so a clip an edit just put in a scene can be
 * launched for the bar the edit itself lands on. A mixer state stands
 * at once and its ramp is the render's business; every launch and stop
 * only queues, at any moment it arrives.
 */
export const loopEngineCommand = (
  state: LoopEngineState,
  command: LoopEngineCommand,
): Either<LoopEngineError, LoopEngineState> => {
  switch (command.kind) {
    case 'play':
      return E.right(
        state.transport.kind === 'playing'
          ? state
          : state.transport.kind === 'paused'
            ? { ...state, transport: { ...state.transport, kind: 'playing' } }
            : {
                ...state,
                transport: {
                  kind: 'playing',
                  sample: 0,
                  bar: ZERO_PERFORMANCE_BAR,
                  anchorBar: ZERO_PERFORMANCE_BAR,
                  anchorSample: 0,
                },
                levels: targetLevels(state.performance, state.plan.sampleRate),
              },
      );
    case 'pause':
      return E.right(
        state.transport.kind === 'playing'
          ? { ...state, transport: { ...state.transport, kind: 'paused' } }
          : state,
      );
    case 'stop':
      return E.right(stopped(state));
    case 'launch-clip':
    case 'stop-track':
    case 'cancel-queued':
    case 'launch-scene':
    case 'stop-all':
    case 'set-track-state':
      return pipe(
        applyLoopPerformanceCommand(
          catalogOfLoopPlan(O.isSome(state.pending) ? state.pending.value : state.plan),
          state.performance,
          command,
        ),
        E.map((performance): LoopEngineState => ({ ...state, performance })),
      );
  }
};

/**
 * Hands the engine the plan an edit compiled. While playing or paused
 * it waits whole for the next bar boundary - not the next block, as an
 * arrangement edit does, because a performance is bars and an edit
 * inside one would move clips a performer is standing on - and a
 * second edit before that boundary replaces the waiting one. While
 * stopped it stands at once. Refused here, where the caller can still
 * be told, for a missing kit or another rate.
 */
export const replaceLoopPlan = (
  state: LoopEngineState,
  plan: LoopPlan,
): Either<LoopEngineError, LoopEngineState> =>
  plan.sampleRate !== state.plan.sampleRate
    ? E.left({
        kind: 'sample-rate-mismatch',
        engineRate: state.plan.sampleRate,
        planRate: plan.sampleRate,
      })
    : pipe(
        kitRefusal(plan, state.assets),
        O.match(
          (): Either<LoopEngineError, LoopEngineState> =>
            E.right(
              state.transport.kind === 'stopped'
                ? {
                    ...state,
                    plan,
                    performance: adopted(state, plan).performance,
                    master: createMasterState(plan.master, plan.sampleRate),
                    pending: O.none,
                  }
                : { ...state, pending: O.some(plan) },
            ),
          (error) => E.left(error),
        ),
      );

/**
 * Enters the bar the engine stands on: a waiting edit first, judged
 * and re-anchored on this boundary, then the queued launches and
 * stops, all of it in the one state returned. The chip voices of a
 * track that switched, or whose clip an edit removed, are released
 * over the kernel's three milliseconds from this sample - truncated
 * as a placement truncates a note, without the click a cut would make,
 * and the same whatever moment of the last bar the command arrived at.
 * Drum hits ring out whole and effect lines keep ringing where the
 * master section is unchanged, or are rebuilt where an edit stated
 * another delay or reverb, tail cut and said so in ADR 0022. A track
 * nobody touched is untouched, a swung note ringing into its clip's
 * next cycle included, as repeated placements ring in an arrangement.
 */
const enterBoundary = (
  state: LoopEngineState,
  standing: Standing,
): { readonly state: LoopEngineState; readonly notices: readonly LoopNotice[] } => {
  const edited = pipe(
    state.pending,
    O.match(
      (): {
        readonly state: LoopEngineState;
        readonly standing: Standing;
        readonly removed: readonly TrackIndex[];
        readonly notices: readonly LoopNotice[];
      } => ({ state, standing, removed: [], notices: [] }),
      (plan) => {
        const done = adopted(state, plan);
        return {
          state: {
            ...state,
            plan,
            performance: done.performance,
            master: sameMaster(state.plan.master, plan.master)
              ? state.master
              : createMasterState(plan.master, plan.sampleRate),
            pending: O.none,
          },
          standing: { ...standing, anchorBar: standing.bar, anchorSample: standing.sample },
          removed: done.removed,
          notices: [{ kind: 'plan-applied' as const }],
        };
      },
    ),
  );
  const entered = enterPerformanceBar(edited.state.performance, standing.bar);
  const released = [...edited.removed, ...entered.switched];
  edited.state.voices.forEach((active) => {
    if (released.includes(active.track)) {
      releaseKernelVoice(active.voice);
    }
  });
  return {
    state: {
      ...edited.state,
      transport: { kind: 'playing', ...edited.standing },
      performance: entered.performance,
    },
    notices: [...edited.notices, { kind: 'bar-entered', bar: standing.bar }],
  };
};

/**
 * Starts the kernel voice one clip event states, at the bar it lands
 * in. Its seed derives from the absolute tick of the performance, so a
 * clip's second cycle is not its first cycle's noise again. A drum
 * event's kit was proven supplied when the plan was accepted; reaching
 * the throw is a programmer bug.
 */
const voiceOf = (state: LoopEngineState, bar: PerformanceBar, event: LoopPlanEvent): LoopVoice => {
  const seed = derivedEventSeed(
    state.plan.seed,
    event.track,
    bar * state.plan.barTicks + (event.writtenTick % state.plan.barTicks),
    event.seedKey,
  );
  const voice = ((): KernelVoice => {
    if (event.kind === 'chip') {
      return startChipVoice(
        event.preset,
        event.pitch,
        event.velocity,
        event.durationSamples,
        state.plan.sampleRate,
        state.plan.character,
        seed,
      );
    }
    const kit = state.assets[state.plan.drumKit];
    if (O.isNone(kit)) {
      throw new Error(`A grid sounding ${state.plan.drumKit} was accepted without its kit`);
    }
    const source = kit.value.sounds[event.sound];
    const gain = drumVelocityGain(event.velocity);
    return source.kind === 'synth'
      ? startSynthDrumVoice(source.recipe, state.plan.sampleRate, seed, gain)
      : startSampledVoice(source.channels, source.sampleRate, state.plan.sampleRate, gain);
  })();
  return {
    order: { bar, track: event.track, index: event.index },
    track: event.track,
    voice,
    gainLeft: event.gainLeft,
    gainRight: event.gainRight,
    delaySend: event.delaySend,
    reverbSend: event.reverbSend,
  };
};

/**
 * The events starting in a span of the standing bar, with the sample
 * each starts at: every playing clip's bar, read at its phase, a start
 * computed from the anchor in one step. An event behind the span
 * started in an earlier block of this bar and its voice is already
 * sounding; nothing is triggered by anything but its start.
 */
const startingIn = (
  state: LoopEngineState,
  standing: Standing,
  spanEnd: number,
): readonly { readonly event: LoopPlanEvent; readonly sample: number }[] =>
  state.performance.tracks.flatMap((entry, index) =>
    pipe(
      entry.playing,
      O.match(
        (): readonly { readonly event: LoopPlanEvent; readonly sample: number }[] => [],
        (playing) => {
          const clip = (state.plan.tracks[index]?.clips ?? []).find(
            (candidate) => candidate.clip === playing.clip,
          );
          const events = clip?.barEvents[clipPhaseBar(playing, standing.bar)] ?? [];
          return events.flatMap((event) => {
            const sample =
              standing.anchorSample +
              tickToSample(
                (standing.bar - standing.anchorBar) * state.plan.barTicks + event.tickInBar,
                state.plan.tempo,
                state.plan.sampleRate,
              );
            return sample >= standing.sample && sample < spanEnd ? [{ event, sample }] : [];
          });
        },
      ),
    ),
  );

/**
 * A ramped level after a stated number of frames, in whole steps,
 * stopping at its target. Whole steps are what make a ramp the same
 * samples however a block size divides it.
 */
const advancedLevel = (level: number, target: number, frames: number): number =>
  target > level ? Math.min(target, level + frames) : Math.max(target, level - frames);

/**
 * The level one voice renders under in a span: its track's ramp read
 * at the frame the voice starts or continues at, moving a ramp's worth
 * a sample toward the track's target.
 */
const levelOf = (
  state: LoopEngineState,
  targets: readonly number[],
  ramp: number,
  track: TrackIndex,
  offset: number,
): VoiceLevel => {
  const level = state.levels[track] ?? ramp;
  const target = targets[track] ?? ramp;
  return {
    steps: advancedLevel(level, target, offset),
    perSample: target > level ? 1 : target < level ? -1 : 0,
    target,
    ramp,
  };
};

/**
 * What rendering part of a block carries forward.
 */
type BlockCarry = {
  readonly state: LoopEngineState;
  readonly offset: number;
  readonly notices: readonly LoopNotice[];
};

/**
 * Renders a block span by span, a span ending wherever a bar boundary
 * falls inside the block, so a boundary is sample-accurate at any
 * block size and a block longer than a bar crosses as many bars as it
 * holds, each entered whole.
 */
const renderSpans = (
  carry: BlockCarry,
  left: Float32Array,
  right: Float32Array,
  frames: number,
): BlockCarry => {
  const { offset } = carry;
  if (offset >= frames) {
    return carry;
  }
  if (carry.state.transport.kind !== 'playing') {
    writeSilence(left, right, offset, frames - offset);
    return { ...carry, offset: frames };
  }
  const standing = carry.state.transport;
  const entered =
    standing.sample === boundarySample(carry.state.plan, standing, standing.bar)
      ? enterBoundary(carry.state, standing)
      : { state: carry.state, notices: [] };
  const state = entered.state;
  const at: Standing = state.transport.kind === 'playing' ? state.transport : standing;
  const next = boundarySample(state.plan, at, at.bar + 1);
  const spanEnd = Math.min(at.sample + (frames - offset), next);
  const span = spanEnd - at.sample;
  const started = startingIn(state, at, spanEnd).map(({ event, sample }) => ({
    active: voiceOf(state, at.bar, event),
    offset: sample - at.sample,
  }));
  const targets = targetLevels(state.performance, state.plan.sampleRate);
  const ramp = rampSteps(state.plan.sampleRate);
  const placed: readonly BlockVoice[] = [
    ...state.voices.map((active) => ({ active, offset: 0 })),
    ...started,
  ]
    .toSorted((a, b) => {
      const bar = a.active.order.bar - b.active.order.bar;
      const track = a.active.order.track - b.active.order.track;
      return bar !== 0 ? bar : track !== 0 ? track : a.active.order.index - b.active.order.index;
    })
    .map(({ active, offset: from }) => ({
      voice: active.voice,
      offset: from,
      gainLeft: active.gainLeft,
      gainRight: active.gainRight,
      delaySend: active.delaySend,
      reverbSend: active.reverbSend,
      level: levelOf(state, targets, ramp, active.track, from),
    }));
  renderKernelBlock(state.master, placed, left, right, offset, span);
  const advanced: LoopEngineState = {
    ...state,
    transport: {
      kind: 'playing',
      ...at,
      sample: spanEnd,
      bar: spanEnd === next ? nextPerformanceBar(at.bar) : at.bar,
    },
    voices: [...state.voices, ...started.map((entry) => entry.active)].filter(
      (active) => active.voice.position < active.voice.length,
    ),
    levels: state.levels.map((level, index) =>
      advancedLevel(level, targets[index] ?? ramp, span),
    ),
  };
  return renderSpans(
    { state: advanced, offset: offset + span, notices: [...carry.notices, ...entered.notices] },
    left,
    right,
    frames,
  );
};

/**
 * Renders one block into the driver's own stereo buffers and returns
 * the engine as it now stands with what the block reported. A stopped
 * or paused transport writes silence and advances nothing. The block
 * size is the buffers' own length, never assumed, and any size renders
 * the same samples. Refused, as data, where the channels disagree or
 * state no frames.
 */
export const renderLoopBlock = (
  state: LoopEngineState,
  left: Float32Array,
  right: Float32Array,
): Either<LoopEngineError, { readonly state: LoopEngineState; readonly notices: readonly LoopNotice[] }> => {
  if (left.length !== right.length || left.length === 0) {
    return E.left({ kind: 'invalid-block', leftFrames: left.length, rightFrames: right.length });
  }
  const done = renderSpans({ state, offset: 0, notices: [] }, left, right, left.length);
  return E.right({ state: done.state, notices: done.notices });
};
