import type { HeldAuditionState } from '@kvadrat/audio-core/audition';
import {
  heldAllNotesOff,
  heldNoteOff,
  heldNoteOn,
  initialHeldAudition,
  renderHeldAudition,
} from '@kvadrat/audio-core/audition';
import type { DrumKitDefinition } from '@kvadrat/audio-core/drums';
import { electronicKit } from '@kvadrat/audio-core/drums';
import type { EngineAssets, EngineState } from '@kvadrat/audio-core/engine';
import {
  createEngine,
  engineCommand,
  engineTick,
  renderEngineBlock,
  replacePlan,
  setEngineAssets,
} from '@kvadrat/audio-core/engine';
import type { LoopEngineState } from '@kvadrat/audio-core/loop-engine';
import {
  createLoopEngine,
  loopEngineCommand,
  loopPosition,
  renderLoopBlock,
  replaceLoopPlan,
  setLoopEngineAssets,
} from '@kvadrat/audio-core/loop-engine';
import type { PlanRevision, WorkletCommand, WorkletEvent } from '@kvadrat/audio-core/protocol';
import * as E from 'fp-ts/lib/Either.js';
import { pipe } from 'fp-ts/lib/function.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

/**
 * Which engine sounds: the arrangement, or the loop machine, never
 * both and never a flag beside one engine. A plan of the other kind is
 * how the mode changes, stopped either way (ADR 0022): the two engines
 * share the kernel and the kits and nothing of their state, so a mode
 * switch carrying voices across would be a third behavior to state,
 * and version 1 does not claim one.
 */
export type SoundingEngine =
  | { readonly kind: 'arrange'; readonly engine: EngineState }
  | { readonly kind: 'loop'; readonly engine: LoopEngineState };

/**
 * The audio thread's behavior with no browser in it: the engine the
 * core states, the kit that has loaded, which plan revision sounds
 * and which waits - for the next block in the arrangement, for the
 * next bar in loop mode - the notes a hand holds beside either
 * engine (ADR 0034), and how many frames have passed since a
 * position was reported. The processor class in `worklet.ts` is only
 * the platform's socket around this state, so everything a message or
 * a block means is tested in Node.
 */
export type WorkletCoreState = {
  readonly sounding: Option<SoundingEngine>;
  readonly acoustic: Option<DrumKitDefinition>;
  readonly revision: Option<PlanRevision>;
  readonly waiting: Option<PlanRevision>;
  readonly held: HeldAuditionState;
  readonly framesSincePosition: number;
};

/**
 * One step of the worklet core: the state as it now stands and what
 * the shell posts back to the page, in order.
 */
export type WorkletStep = {
  readonly state: WorkletCoreState;
  readonly events: readonly WorkletEvent[];
};

/**
 * How often a playing worklet reports its position, as a divisor of
 * the sample rate: ten reports a second. A report states the context
 * frame it stood at, so the page interpolates on the context clock
 * between reports and the cadence costs exactness nothing (ADR 0016).
 * A loop bar entered is reported beside the cadence, because a grid
 * that drew a launch a tenth of a second late would look like a launch
 * that landed late.
 */
const POSITION_REPORTS_PER_SECOND = 10;

/** A worklet that has heard nothing: no plan, no kit, silence. */
export const initialWorkletCore = (): WorkletCoreState => ({
  sounding: O.none,
  acoustic: O.none,
  revision: O.none,
  waiting: O.none,
  held: initialHeldAudition(),
  framesSincePosition: 0,
});

/**
 * The kits an engine is supplied: the sampled kit the page sent, if
 * it has loaded, and the electronic kit, whose recipes the worklet
 * builds itself.
 */
const assetsOf = (acoustic: Option<DrumKitDefinition>): EngineAssets => ({
  acoustic,
  electronic: O.some(electronicKit()),
});

/**
 * The position event a state stands at, in the mode sounding, absent
 * before a plan does.
 */
const positionOf = (state: WorkletCoreState, contextFrame: number): readonly WorkletEvent[] => {
  if (O.isNone(state.sounding)) {
    return [];
  }
  const sounding = state.sounding.value;
  return sounding.kind === 'arrange'
    ? [
        {
          kind: 'position',
          revision: state.revision,
          transport: sounding.engine.transport,
          tick: engineTick(sounding.engine),
          contextFrame,
        },
      ]
    : [
        {
          kind: 'loop-position',
          revision: state.revision,
          position: loopPosition(sounding.engine),
          contextFrame,
        },
      ];
};

/**
 * A refusal named by its revision, the state exactly as it stood.
 */
const refused = (
  state: WorkletCoreState,
  revision: Option<PlanRevision>,
  error: Extract<WorkletEvent, { readonly kind: 'refused' }>['error'],
): WorkletStep => ({ state, events: [{ kind: 'refused', revision, error }] });

/**
 * An arrangement plan arriving. Where the arrangement already stands
 * it waits whole for the next block boundary by the engine's own rule;
 * where nothing or the loop machine stands it creates the engine
 * stopped and sounds at once, which is how loop mode is left. A
 * refusal names the revision it refused and leaves the mode standing.
 */
const setPlan = (
  state: WorkletCoreState,
  command: Extract<WorkletCommand, { readonly kind: 'set-plan' }>,
): WorkletStep => {
  if (O.isSome(state.sounding) && state.sounding.value.kind === 'arrange') {
    const replaced = replacePlan(state.sounding.value.engine, command.plan);
    return E.isLeft(replaced)
      ? refused(state, O.some(command.revision), replaced.left)
      : {
          state: {
            ...state,
            sounding: O.some({ kind: 'arrange', engine: replaced.right }),
            waiting: O.some(command.revision),
          },
          events: [],
        };
  }
  const created = createEngine(command.plan, assetsOf(state.acoustic));
  return E.isLeft(created)
    ? refused(state, O.some(command.revision), created.left)
    : {
        state: {
          ...state,
          sounding: O.some({ kind: 'arrange', engine: created.right }),
          revision: O.some(command.revision),
          waiting: O.none,
          framesSincePosition: 0,
        },
        events: [{ kind: 'plan-applied', revision: command.revision }],
      };
};

/**
 * A loop plan arriving, the arrangement's mirror with a bar where the
 * block stood: where loop mode stands it is an edit, waiting for the
 * next bar boundary while playing or paused and standing at once while
 * stopped, by the engine's rule; where nothing or the arrangement
 * stands it enters loop mode stopped.
 */
const setLoopPlan = (
  state: WorkletCoreState,
  command: Extract<WorkletCommand, { readonly kind: 'set-loop-plan' }>,
): WorkletStep => {
  if (O.isSome(state.sounding) && state.sounding.value.kind === 'loop') {
    const replaced = replaceLoopPlan(state.sounding.value.engine, command.plan);
    if (E.isLeft(replaced)) {
      return refused(state, O.some(command.revision), replaced.left);
    }
    const waiting = O.isSome(replaced.right.pending);
    return {
      state: {
        ...state,
        sounding: O.some({ kind: 'loop', engine: replaced.right }),
        revision: waiting ? state.revision : O.some(command.revision),
        waiting: waiting ? O.some(command.revision) : O.none,
      },
      events: waiting ? [] : [{ kind: 'plan-applied', revision: command.revision }],
    };
  }
  const created = createLoopEngine(command.plan, assetsOf(state.acoustic));
  return E.isLeft(created)
    ? refused(state, O.some(command.revision), created.left)
    : {
        state: {
          ...state,
          sounding: O.some({ kind: 'loop', engine: created.right }),
          revision: O.some(command.revision),
          waiting: O.none,
          framesSincePosition: 0,
        },
        events: [{ kind: 'plan-applied', revision: command.revision }],
      };
};

/**
 * The sampled kit arriving, before or after a plan: stored either
 * way, handed to a standing engine of either mode, and refused in the
 * engine's words where the sounding plan would lose its kit.
 */
const setKit = (
  state: WorkletCoreState,
  kit: Option<DrumKitDefinition>,
): WorkletStep => {
  if (O.isNone(state.sounding)) {
    return { state: { ...state, acoustic: kit }, events: [] };
  }
  const sounding = state.sounding.value;
  const done =
    sounding.kind === 'arrange'
      ? pipe(
          setEngineAssets(sounding.engine, assetsOf(kit)),
          E.map((engine): SoundingEngine => ({ kind: 'arrange', engine })),
        )
      : pipe(
          setLoopEngineAssets(sounding.engine, assetsOf(kit)),
          E.map((engine): SoundingEngine => ({ kind: 'loop', engine })),
        );
  return E.isLeft(done)
    ? refused(state, state.revision, done.left)
    : { state: { ...state, acoustic: kit, sounding: O.some(done.right) }, events: [] };
};

/**
 * A loop command applied where loop mode stands. The position it left
 * is reported whole, so a grid draws a queue the moment it is made,
 * and an edit a stop took at once is named by its revision.
 */
const loopCommand = (
  state: WorkletCoreState,
  engine: LoopEngineState,
  command: Extract<WorkletCommand, { readonly kind: 'loop' }>,
  contextFrame: number,
): WorkletStep => {
  const done = loopEngineCommand(engine, command.command);
  if (E.isLeft(done)) {
    return refused(state, state.revision, done.left);
  }
  const adopted = O.isSome(state.waiting) && O.isNone(done.right.pending);
  const next: WorkletCoreState = {
    ...state,
    sounding: O.some({ kind: 'loop', engine: done.right }),
    revision: adopted ? state.waiting : state.revision,
    waiting: adopted ? O.none : state.waiting,
    framesSincePosition: 0,
  };
  return {
    state: next,
    events: [
      ...(adopted && O.isSome(next.revision)
        ? [{ kind: 'plan-applied' as const, revision: next.revision.value }]
        : []),
      ...positionOf(next, contextFrame),
    ],
  };
};

/**
 * Applies one message from the page between quanta. A command before
 * any plan stands, or for the mode that is not sounding, says nothing:
 * the page sends a plan before it asks for sound and routes its
 * commands by the mode it entered, and there is no position to state
 * for an engine that does not stand. A command that stands reports the
 * position it left, so a screen never waits for the next cadence to
 * learn that playback stopped or a clip was queued.
 */
export const handleWorkletCommand = (
  state: WorkletCoreState,
  command: WorkletCommand,
  contextFrame = 0,
): WorkletStep => {
  switch (command.kind) {
    case 'set-acoustic-kit':
      return setKit(state, command.kit);
    case 'set-plan':
      return setPlan(state, command);
    case 'set-loop-plan':
      return setLoopPlan(state, command);
    case 'request-position':
      return { state, events: positionOf(state, contextFrame) };
    case 'transport': {
      if (O.isNone(state.sounding) || state.sounding.value.kind !== 'arrange') {
        return { state, events: [] };
      }
      const done = engineCommand(state.sounding.value.engine, command.command);
      if (E.isLeft(done)) {
        return refused(state, state.revision, done.left);
      }
      const next = {
        ...state,
        sounding: O.some({ kind: 'arrange' as const, engine: done.right }),
        framesSincePosition: 0,
      };
      return { state: next, events: positionOf(next, contextFrame) };
    }
    case 'loop':
      return O.isSome(state.sounding) && state.sounding.value.kind === 'loop'
        ? loopCommand(state, state.sounding.value.engine, command, contextFrame)
        : { state, events: [] };
    case 'held-note-on':
      // A hand beside either engine, at the rate the plan standing
      // states - the one rate the context has. Before a plan there
      // is no rate and no sound to state, so the press says nothing,
      // as a transport command does; the page builds its graph, plan
      // first, before it asks for a note.
      return O.isNone(state.sounding)
        ? { state, events: [] }
        : {
            state: {
              ...state,
              held: heldNoteOn(
                state.held,
                {
                  id: command.id,
                  preset: command.preset,
                  pitch: command.pitch,
                  velocity: command.velocity,
                },
                state.sounding.value.engine.plan.sampleRate,
              ),
            },
            events: [],
          };
    case 'held-note-off':
      return { state: { ...state, held: heldNoteOff(state.held, command.id) }, events: [] };
    case 'held-all-notes-off':
      return { state: { ...state, held: heldAllNotesOff(state.held) }, events: [] };
  }
};

/**
 * What one rendered block of either engine states for the shell: the
 * engine as it stands, whether a waiting plan took effect, whether
 * the song ended, whether a bar was entered, and whether playback is
 * advancing at the rate positions are reported from.
 */
type RenderedBlock = {
  readonly sounding: SoundingEngine;
  readonly applied: Option<'applied'>;
  readonly ended: Option<'ended'>;
  readonly entered: Option<'entered'>;
  readonly playing: Option<'playing'>;
  readonly sampleRate: number;
};

/**
 * Renders one quantum through the engine sounding, or its refusal.
 */
const renderSounding = (
  sounding: SoundingEngine,
  left: Float32Array,
  right: Float32Array,
): E.Either<Extract<WorkletEvent, { readonly kind: 'refused' }>['error'], RenderedBlock> => {
  if (sounding.kind === 'arrange') {
    const done = renderEngineBlock(sounding.engine, left, right);
    return E.isLeft(done)
      ? done
      : E.right({
          sounding: { kind: 'arrange', engine: done.right.state },
          applied: done.right.notices.some((notice) => notice.kind === 'plan-applied')
            ? O.some('applied' as const)
            : O.none,
          ended: done.right.notices.some((notice) => notice.kind === 'ended')
            ? O.some('ended' as const)
            : O.none,
          entered: O.none,
          playing:
            done.right.state.transport.kind === 'playing' ? O.some('playing' as const) : O.none,
          sampleRate: done.right.state.plan.sampleRate,
        });
  }
  const done = renderLoopBlock(sounding.engine, left, right);
  return E.isLeft(done)
    ? done
    : E.right({
        sounding: { kind: 'loop', engine: done.right.state },
        applied: done.right.notices.some((notice) => notice.kind === 'plan-applied')
          ? O.some('applied' as const)
          : O.none,
        ended: O.none,
        entered: done.right.notices.some((notice) => notice.kind === 'bar-entered')
          ? O.some('entered' as const)
          : O.none,
        playing:
          done.right.state.transport.kind === 'playing' ? O.some('playing' as const) : O.none,
        sampleRate: done.right.state.plan.sampleRate,
      });
};

/**
 * Renders one quantum into the browser's own output buffers, whose
 * length is the block size and never an assumed 128. Silence before a
 * plan stands. A waiting plan reported applied by an engine is named
 * by its revision here - at a block boundary in the arrangement, at a
 * bar boundary in loop mode - the end of the song is reported with the
 * position it stopped at, a bar entered is reported as it lands, and a
 * playing engine reports its position ten times a second, the frame
 * stated being the end of this block, where playback actually stands.
 * The hand is added last, over whatever the engine rendered -
 * stopped silence, a playing song, a tail - so a held note sounds
 * in every mode and transport state, an edit or a stop never cuts
 * it, and a block with no hand over it is the engine's samples
 * untouched. A refused block silences the whole block and advances
 * no held voice: the graph itself is in question there, and half a
 * sound over it would only hide that.
 */
export const renderWorkletBlock = (
  state: WorkletCoreState,
  left: Float32Array,
  right: Float32Array,
  contextFrame: number,
): WorkletStep => {
  if (O.isNone(state.sounding)) {
    left.fill(0);
    right.fill(0);
    return { state, events: [] };
  }
  const done = renderSounding(state.sounding.value, left, right);
  if (E.isLeft(done)) {
    left.fill(0);
    right.fill(0);
    return refused(state, state.revision, done.left);
  }
  const applied = O.isSome(done.right.applied);
  const ended = O.isSome(done.right.ended);
  const revision = applied && O.isSome(state.waiting) ? state.waiting : state.revision;
  const frames = state.framesSincePosition + left.length;
  const cadence = done.right.sampleRate / POSITION_REPORTS_PER_SECOND;
  const report =
    ended ||
    O.isSome(done.right.entered) ||
    (O.isSome(done.right.playing) && frames >= cadence);
  const next: WorkletCoreState = {
    ...state,
    held: renderHeldAudition(state.held, left, right),
    sounding: O.some(done.right.sounding),
    revision,
    waiting: applied ? O.none : state.waiting,
    framesSincePosition: report ? 0 : frames,
  };
  return {
    state: next,
    events: [
      ...(applied && O.isSome(revision)
        ? [{ kind: 'plan-applied' as const, revision: revision.value }]
        : []),
      ...(ended ? [{ kind: 'ended' as const, revision }] : []),
      ...(report ? positionOf(next, contextFrame + left.length) : []),
    ],
  };
};
