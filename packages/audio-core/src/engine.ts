import type { DrumKit } from '@kvadrat/domain/music';
import { ZERO_TICK } from '@kvadrat/domain/primitives';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import { pipe } from 'fp-ts/lib/function.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { DrumKitDefinition } from './drums.ts';
import { drumVelocityGain } from './drums.ts';
import type { BlockVoice, KernelVoice, MasterState } from './kernel.ts';
import {
  createMasterState,
  renderKernelBlock,
  startChipVoice,
  startSampledVoice,
  startSynthDrumVoice,
  STEADY_LEVEL,
  writeSilence,
} from './kernel.ts';
import type { PlanEvent, RenderError, RenderPlan } from './plan.ts';
import { sameMaster } from './plan.ts';
import { tickToSample } from './timing.ts';
import type { Transport, TransportCommand, TransportError } from './transport.ts';
import {
  applyTransportCommand,
  initialTransport,
  transportSample,
  transportTick,
} from './transport.ts';

/**
 * The drum kits a driver supplies once, beside every plan: recipes
 * built where the engine runs, decoded samples read and sent by the
 * shell that owns files. A kit is an option because the sampled kit
 * may not have loaded, and a plan that sounds a kit nobody supplied
 * is refused by name rather than played with a different kit quietly.
 */
export type EngineAssets = Readonly<Record<DrumKit, Option<DrumKitDefinition>>>;

/**
 * One voice sounding in the engine: the kernel voice itself, its plan
 * order (the order the mix adds in), its track (so a later per-track
 * stage, Loop mode mute above all, has something to hold), and the
 * gains and sends it started under. A voice keeps the snapshot it
 * started under to its natural end; edits govern what starts next.
 */
export type ActiveVoice = {
  readonly order: number;
  readonly track: TrackIndex;
  readonly voice: KernelVoice;
  readonly gainLeft: number;
  readonly gainRight: number;
  readonly delaySend: number;
  readonly reverbSend: number;
};

/**
 * The whole engine as explicit data a driver threads from block to
 * block: the plan sounding, the assets, the transport, the master
 * section, the voices, the scheduler cursor (the first plan event not
 * yet started, so a block looks only at what starts in it, however
 * long the song), and a replacement plan waiting for the next block
 * boundary. Linear, as the kernel states: rendering advances voices
 * and effect lines in place, so a state from before a block is not a
 * snapshot to render again. The observable contract is still exact -
 * same plan and commands, any block sizes, same samples.
 */
export type EngineState = {
  readonly plan: RenderPlan;
  readonly assets: EngineAssets;
  readonly transport: Transport;
  readonly master: MasterState;
  readonly voices: readonly ActiveVoice[];
  readonly cursor: number;
  readonly pending: Option<RenderPlan>;
};

/**
 * What a rendered block can report: a waiting plan took effect at its
 * boundary, playback looped, or the song and its tail ended and the
 * transport stopped at the cue. A shell turns these into messages or
 * screen state; the engine itself talks to nobody.
 */
export type EngineNotice =
  | { readonly kind: 'plan-applied' }
  | { readonly kind: 'looped' }
  | { readonly kind: 'ended' };

/**
 * Why the engine refused, as data: a render refusal (a sounding kit
 * nobody supplied), a transport refusal, a block whose channels
 * disagree or that has no frames, or a replacement plan compiled at
 * another rate than the engine runs at - an audio context states one
 * rate, and a plan for another is a caller bug to name, not resample.
 */
export type EngineError =
  | RenderError
  | TransportError
  | { readonly kind: 'invalid-block'; readonly leftFrames: number; readonly rightFrames: number }
  | {
      readonly kind: 'sample-rate-mismatch';
      readonly engineRate: number;
      readonly planRate: number;
    };

/**
 * The refusal a plan earns from the assets, absent when it can sound:
 * it states drum events and the kit they name was not supplied.
 */
const kitRefusal = (plan: RenderPlan, assets: EngineAssets): Option<RenderError> =>
  plan.events.some((event) => event.kind === 'drum') && O.isNone(assets[plan.drumKit])
    ? O.some({ kind: 'drum-kit-not-supplied', kit: plan.drumKit })
    : O.none;

/**
 * The cursor for a sample position: the first event starting at or
 * after it. Events behind the position never sound, which is the
 * seek and replacement rule in one place - a note is triggered by its
 * start or not at all, as a placement already decided.
 */
const cursorAt = (plan: RenderPlan, sample: number): number => {
  const at = plan.events.findIndex((event) => event.startSample >= sample);
  return at === -1 ? plan.events.length : at;
};

/**
 * An engine at rest on a plan: stopped at the start, nothing sounding,
 * or the refusal where the plan sounds a kit nobody supplied. The
 * whole plan is already here - events are fed ahead by construction,
 * so no block ever waits on another thread, a timer, or a lookahead
 * window to know what sounds next.
 */
export const createEngine = (
  plan: RenderPlan,
  assets: EngineAssets,
): Either<RenderError, EngineState> =>
  pipe(
    kitRefusal(plan, assets),
    O.match(
      (): Either<RenderError, EngineState> =>
        E.right({
          plan,
          assets,
          transport: initialTransport(),
          master: createMasterState(plan.master, plan.sampleRate),
          voices: [],
          cursor: 0,
          pending: O.none,
        }),
      (error) => E.left(error),
    ),
  );

/**
 * The engine with new assets - the sampled kit arriving after the
 * page opened, above all - or the refusal where the sounding plan
 * would lose its kit. Voices already sounding keep the buffers they
 * started on.
 */
export const setEngineAssets = (
  state: EngineState,
  assets: EngineAssets,
): Either<RenderError, EngineState> =>
  pipe(
    kitRefusal(state.plan, assets),
    O.match(
      (): Either<RenderError, EngineState> => E.right({ ...state, assets }),
      (error) => E.left(error),
    ),
  );

/**
 * The musical position the engine stands at, in possibly fractional
 * ticks, for a playhead.
 */
export const engineTick = (state: EngineState): number =>
  transportTick(state.transport, state.plan);

/**
 * The engine silenced and re-cued on its plan: no voices, fresh
 * effect lines, the cursor at the transport's sample. What a stop, a
 * seek, and the song end all mean for sound.
 */
const silenced = (state: EngineState, transport: Transport): EngineState => ({
  ...state,
  transport,
  master: createMasterState(state.plan.master, state.plan.sampleRate),
  voices: [],
  cursor: cursorAt(state.plan, transportSample(transport, state.plan)),
});

/**
 * Applies a transport command and its stated rule for sound. Play
 * from stopped starts clean at the cue; pause freezes voices, effect
 * lines, and the limiter exactly, so resuming is the uninterrupted
 * render sample for sample; stop clears everything and returns to
 * the cue; a seek clears voices and tails - what started earlier does
 * not retrigger and no echo of the old position rides along - and
 * sounds what starts at the new one; a loop change touches nothing
 * sounding. Refusals are the transport's own data.
 */
export const engineCommand = (
  state: EngineState,
  command: TransportCommand,
): Either<TransportError, EngineState> =>
  pipe(
    applyTransportCommand(state.transport, command, state.plan),
    E.map((transport): EngineState => {
      switch (command.kind) {
        case 'play':
          return state.transport.kind === 'stopped' ? silenced(state, transport) : { ...state, transport };
        case 'pause':
        case 'set-loop':
          return { ...state, transport };
        case 'stop':
        case 'seek':
          return silenced(state, transport);
      }
    }),
  );

/**
 * Hands the engine the plan an edit compiled. Nothing changes yet:
 * the plan waits, whole, and takes effect at the next block boundary,
 * never inside a block and never at a moment a message happened to
 * arrive. A second edit before that boundary simply replaces the
 * waiting plan. Refused here, where the caller can still be told,
 * when the new plan sounds a kit nobody supplied or was compiled at
 * another rate.
 */
export const replacePlan = (
  state: EngineState,
  plan: RenderPlan,
): Either<EngineError, EngineState> =>
  plan.sampleRate !== state.plan.sampleRate
    ? E.left({
        kind: 'sample-rate-mismatch',
        engineRate: state.plan.sampleRate,
        planRate: plan.sampleRate,
      })
    : pipe(
        kitRefusal(plan, state.assets),
        O.match(
          (): Either<EngineError, EngineState> => E.right({ ...state, pending: O.some(plan) }),
          (error) => E.left(error),
        ),
      );

/**
 * Takes a waiting plan into effect, at a block boundary and nowhere
 * else. The musical position is kept in ticks, so a tempo change
 * moves the sample and not the music; a cue or loop the new song no
 * longer contains is dropped plainly; a playhead the new song and its
 * tail end behind stops at the cue. Voices already sounding finish
 * under the snapshot they started under - an edit governs what starts
 * next, so a held note is never cut by a keystroke and a mute
 * silences the events not yet started - and effect lines keep ringing
 * where the master section is unchanged, or are rebuilt where the
 * edit stated a different delay or reverb, tail cut and said so.
 * Events the new plan states behind the playhead do not retrigger.
 */
const applyPending = (state: EngineState): EngineState =>
  pipe(
    state.pending,
    O.match(
      () => state,
      (plan): EngineState => {
        const cue = state.transport.cue <= plan.songTicks ? state.transport.cue : ZERO_TICK;
        const loop =
          state.transport.loop.kind === 'range' && state.transport.loop.end <= plan.songTicks
            ? state.transport.loop
            : { kind: 'off' as const };
        const base: EngineState = { ...state, plan, pending: O.none };
        if (state.transport.kind === 'stopped') {
          return silenced(base, { kind: 'stopped', cue, loop });
        }
        const sample = tickToSample(transportTick(state.transport, state.plan), plan.tempo, plan.sampleRate);
        if (sample >= plan.songSamples + plan.tailSamples) {
          return silenced(base, { kind: 'stopped', cue, loop });
        }
        return {
          ...base,
          transport: { ...state.transport, cue, loop, sample },
          master: sameMaster(state.plan.master, plan.master)
            ? state.master
            : createMasterState(plan.master, plan.sampleRate),
          cursor: cursorAt(plan, sample),
        };
      },
    ),
  );

/**
 * Starts the kernel voice one plan event states, under the gains it
 * carries. A drum event's kit was proven supplied when the plan was
 * accepted; reaching the throw is a programmer bug.
 */
const voiceOf = (state: EngineState, event: PlanEvent): ActiveVoice => {
  const voice = ((): KernelVoice => {
    if (event.kind === 'chip') {
      return startChipVoice(
        event.preset,
        event.pitch,
        event.velocity,
        event.durationSamples,
        state.plan.sampleRate,
        state.plan.character,
        event.seed,
      );
    }
    const kit = state.assets[state.plan.drumKit];
    if (O.isNone(kit)) {
      throw new Error(`A plan sounding ${state.plan.drumKit} was accepted without its kit`);
    }
    const source = kit.value.sounds[event.sound];
    const gain = drumVelocityGain(event.velocity);
    return source.kind === 'synth'
      ? startSynthDrumVoice(source.recipe, state.plan.sampleRate, event.seed, gain)
      : startSampledVoice(source.channels, source.sampleRate, state.plan.sampleRate, gain);
  })();
  return {
    order: event.order,
    track: event.track,
    voice,
    gainLeft: event.gainLeft,
    gainRight: event.gainRight,
    delaySend: event.delaySend,
    reverbSend: event.reverbSend,
  };
};

/**
 * The events starting before a sample, from the cursor, and the
 * cursor past them: only what starts in this span is ever looked at,
 * however many events the song holds.
 */
const startingBefore = (
  plan: RenderPlan,
  cursor: number,
  sample: number,
  found: readonly PlanEvent[] = [],
): { readonly events: readonly PlanEvent[]; readonly cursor: number } => {
  const event = plan.events[cursor];
  return event === undefined || event.startSample >= sample
    ? { events: found, cursor }
    : startingBefore(plan, cursor + 1, sample, [...found, event]);
};

/**
 * Where a playing span must stop and why: the loop end, where the
 * position stands before it, or the song and its tail. A position at
 * or past the loop end does not loop - playback runs on to the end,
 * so seeking past a range hears the rest of the song rather than
 * being pulled back into it.
 */
type Boundary =
  | { readonly kind: 'loop'; readonly sample: number; readonly startSample: number }
  | { readonly kind: 'end'; readonly sample: number };

/**
 * The next boundary ahead of a sample position, under the plan and
 * the transport's loop.
 */
const boundaryOf = (state: EngineState, sample: number): Boundary => {
  const end = state.plan.songSamples + state.plan.tailSamples;
  const loop = state.transport.loop;
  if (loop.kind === 'range') {
    const startSample = tickToSample(loop.start, state.plan.tempo, state.plan.sampleRate);
    const endSample = tickToSample(loop.end, state.plan.tempo, state.plan.sampleRate);
    if (sample < endSample && startSample < endSample) {
      return { kind: 'loop', sample: endSample, startSample };
    }
  }
  return { kind: 'end', sample: end };
};

/**
 * What rendering part of a block carries forward: the engine, how
 * many frames of the block are written, and what happened.
 */
type BlockCarry = {
  readonly state: EngineState;
  readonly offset: number;
  readonly notices: readonly EngineNotice[];
};

/**
 * Renders a block span by span, a span ending wherever a loop or the
 * song end falls inside the block, so both are sample-accurate at any
 * block size and a loop shorter than a block loops as many times as
 * it must. At a loop, voices are cut - a note ringing across the loop
 * end does not ride into the next pass - and effect lines keep
 * ringing, as a delay does; at the end, everything stops at the cue
 * and the rest of the block is silence.
 */
const renderSpans = (
  carry: BlockCarry,
  left: Float32Array,
  right: Float32Array,
  frames: number,
): BlockCarry => {
  const { state, offset } = carry;
  if (offset >= frames) {
    return carry;
  }
  if (state.transport.kind !== 'playing') {
    writeSilence(left, right, offset, frames - offset);
    return { ...carry, offset: frames };
  }
  const sample = state.transport.sample;
  const boundary = boundaryOf(state, sample);
  if (sample >= boundary.sample) {
    const stopped = silenced(state, {
      kind: 'stopped',
      cue: state.transport.cue,
      loop: state.transport.loop,
    });
    writeSilence(left, right, offset, frames - offset);
    return { state: stopped, offset: frames, notices: [...carry.notices, { kind: 'ended' }] };
  }
  const spanEnd = Math.min(sample + (frames - offset), boundary.sample);
  const starting = startingBefore(state.plan, state.cursor, spanEnd);
  const started = starting.events.map((event) => ({
    active: voiceOf(state, event),
    offset: event.startSample - sample,
  }));
  const placed: readonly BlockVoice[] = [
    ...state.voices.map((active) => ({ active, offset: 0 })),
    ...started,
  ]
    .toSorted((a, b) => a.active.order - b.active.order)
    .map(({ active, offset: at }) => ({
      voice: active.voice,
      offset: at,
      gainLeft: active.gainLeft,
      gainRight: active.gainRight,
      delaySend: active.delaySend,
      reverbSend: active.reverbSend,
      level: STEADY_LEVEL,
    }));
  renderKernelBlock(state.master, placed, left, right, offset, spanEnd - sample);
  const sounding = [...state.voices, ...started.map((entry) => entry.active)].filter(
    (active) => active.voice.position < active.voice.length,
  );
  const advanced: EngineState = {
    ...state,
    transport: { ...state.transport, sample: spanEnd },
    voices: sounding,
    cursor: starting.cursor,
  };
  const written = offset + (spanEnd - sample);
  if (spanEnd < boundary.sample) {
    return { state: advanced, offset: written, notices: carry.notices };
  }
  if (boundary.kind === 'loop') {
    return renderSpans(
      {
        state: {
          ...advanced,
          transport: { ...state.transport, sample: boundary.startSample },
          voices: [],
          cursor: cursorAt(state.plan, boundary.startSample),
        },
        offset: written,
        notices: [...carry.notices, { kind: 'looped' }],
      },
      left,
      right,
      frames,
    );
  }
  return renderSpans(
    {
      state: silenced(advanced, {
        kind: 'stopped',
        cue: state.transport.cue,
        loop: state.transport.loop,
      }),
      offset: written,
      notices: [...carry.notices, { kind: 'ended' }],
    },
    left,
    right,
    frames,
  );
};

/**
 * Renders one block into the driver's own stereo buffers - a
 * worklet's output channels exactly as the browser hands them over,
 * or a span of an offline render - and returns the engine as it now
 * stands with what the block reported. A waiting plan takes effect
 * first, at this boundary; a stopped or paused transport writes
 * silence and advances nothing. The block size is the buffers' own
 * length, never assumed: 128 frames today is the browser's quantum,
 * not this engine's, and any size renders the same samples. Refused,
 * as data, where the channels disagree or state no frames.
 */
export const renderEngineBlock = (
  state: EngineState,
  left: Float32Array,
  right: Float32Array,
): Either<EngineError, { readonly state: EngineState; readonly notices: readonly EngineNotice[] }> => {
  if (left.length !== right.length || left.length === 0) {
    return E.left({
      kind: 'invalid-block',
      leftFrames: left.length,
      rightFrames: right.length,
    });
  }
  const applied = O.isSome(state.pending);
  const done = renderSpans(
    {
      state: applyPending(state),
      offset: 0,
      notices: applied ? [{ kind: 'plan-applied' }] : [],
    },
    left,
    right,
    left.length,
  );
  return E.right({ state: done.state, notices: done.notices });
};
