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
import type { PlanRevision, WorkletCommand, WorkletEvent } from '@kvadrat/audio-core/protocol';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

/**
 * The audio thread's behavior with no browser in it: the engine the
 * core states, the kit that has loaded, which plan revision sounds
 * and which waits for the next block boundary, and how many frames
 * have passed since a position was reported. The processor class in
 * `worklet.ts` is only the platform's socket around this state, so
 * everything a message or a block means is tested in Node.
 */
export type WorkletCoreState = {
  readonly engine: Option<EngineState>;
  readonly acoustic: Option<DrumKitDefinition>;
  readonly revision: Option<PlanRevision>;
  readonly waiting: Option<PlanRevision>;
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
 */
const POSITION_REPORTS_PER_SECOND = 10;

/** A worklet that has heard nothing: no plan, no kit, silence. */
export const initialWorkletCore = (): WorkletCoreState => ({
  engine: O.none,
  acoustic: O.none,
  revision: O.none,
  waiting: O.none,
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

/** The position event a state stands at, absent before a plan does. */
const positionOf = (state: WorkletCoreState, contextFrame: number): readonly WorkletEvent[] =>
  O.isNone(state.engine)
    ? []
    : [
        {
          kind: 'position',
          revision: state.revision,
          transport: state.engine.value.transport,
          tick: engineTick(state.engine.value),
          contextFrame,
        },
      ];

/**
 * A plan arriving: the first creates the engine and sounds at once, a
 * later one waits whole for the next block boundary by the engine's
 * own rule, and a refusal names the revision it refused.
 */
const setPlan = (
  state: WorkletCoreState,
  command: Extract<WorkletCommand, { readonly kind: 'set-plan' }>,
): WorkletStep => {
  if (O.isNone(state.engine)) {
    const created = createEngine(command.plan, assetsOf(state.acoustic));
    return E.isLeft(created)
      ? {
          state,
          events: [{ kind: 'refused', revision: O.some(command.revision), error: created.left }],
        }
      : {
          state: { ...state, engine: O.some(created.right), revision: O.some(command.revision) },
          events: [{ kind: 'plan-applied', revision: command.revision }],
        };
  }
  const replaced = replacePlan(state.engine.value, command.plan);
  return E.isLeft(replaced)
    ? {
        state,
        events: [{ kind: 'refused', revision: O.some(command.revision), error: replaced.left }],
      }
    : {
        state: { ...state, engine: O.some(replaced.right), waiting: O.some(command.revision) },
        events: [],
      };
};

/**
 * The sampled kit arriving, before or after a plan: stored either
 * way, handed to a standing engine, and refused in the engine's
 * words where the sounding plan would lose its kit.
 */
const setKit = (
  state: WorkletCoreState,
  kit: Option<DrumKitDefinition>,
): WorkletStep => {
  if (O.isNone(state.engine)) {
    return { state: { ...state, acoustic: kit }, events: [] };
  }
  const done = setEngineAssets(state.engine.value, assetsOf(kit));
  return E.isLeft(done)
    ? { state, events: [{ kind: 'refused', revision: state.revision, error: done.left }] }
    : { state: { ...state, acoustic: kit, engine: O.some(done.right) }, events: [] };
};

/**
 * Applies one message from the page between quanta. A transport
 * command or a position request before any plan stands says nothing:
 * the page sends a plan before it asks for sound, and there is no
 * position to state. A transport command that stands reports the
 * position it left, so a screen never waits for the next cadence to
 * learn that playback stopped.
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
    case 'request-position':
      return { state, events: positionOf(state, contextFrame) };
    case 'transport': {
      if (O.isNone(state.engine)) {
        return { state, events: [] };
      }
      const done = engineCommand(state.engine.value, command.command);
      if (E.isLeft(done)) {
        return { state, events: [{ kind: 'refused', revision: state.revision, error: done.left }] };
      }
      const next = { ...state, engine: O.some(done.right), framesSincePosition: 0 };
      return { state: next, events: positionOf(next, contextFrame) };
    }
  }
};

/**
 * Renders one quantum into the browser's own output buffers, whose
 * length is the block size and never an assumed 128. Silence before
 * a plan stands. A waiting plan reported applied by the engine is
 * named by its revision here, the end of the song is reported with
 * the position it stopped at, and a playing engine reports its
 * position ten times a second, the frame stated being the end of
 * this block - where the transport actually stands.
 */
export const renderWorkletBlock = (
  state: WorkletCoreState,
  left: Float32Array,
  right: Float32Array,
  contextFrame: number,
): WorkletStep => {
  if (O.isNone(state.engine)) {
    left.fill(0);
    right.fill(0);
    return { state, events: [] };
  }
  const done = renderEngineBlock(state.engine.value, left, right);
  if (E.isLeft(done)) {
    left.fill(0);
    right.fill(0);
    return { state, events: [{ kind: 'refused', revision: state.revision, error: done.left }] };
  }
  const applied = done.right.notices.some((notice) => notice.kind === 'plan-applied');
  const ended = done.right.notices.some((notice) => notice.kind === 'ended');
  const revision = applied && O.isSome(state.waiting) ? state.waiting : state.revision;
  const frames = state.framesSincePosition + left.length;
  const cadence = done.right.state.plan.sampleRate / POSITION_REPORTS_PER_SECOND;
  const report =
    ended || (done.right.state.transport.kind === 'playing' && frames >= cadence);
  const next: WorkletCoreState = {
    ...state,
    engine: O.some(done.right.state),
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
