import { parseSampleRate } from '@kvadrat/audio-core/dsp-options';
import { compileLoopPlan, defaultLoopPlanOptions } from '@kvadrat/audio-core/loop-plan';
import type { LoopPlan } from '@kvadrat/audio-core/loop-plan';
import { compilePlan, defaultPlanOptions } from '@kvadrat/audio-core/plan';
import { parsePlanRevision } from '@kvadrat/audio-core/protocol';
import type { PlanRevision, WorkletEvent } from '@kvadrat/audio-core/protocol';
import {
  parseBarCount,
  parseDurationTicks,
  parseIdentifier,
  parsePitch,
  parseTempo,
  parseTick,
  parseVelocity,
} from '@kvadrat/domain/primitives';
import type { Project, ProjectData } from '@kvadrat/domain/project';
import { createEmptyProject, createProject } from '@kvadrat/domain/project';
import { parseTrackIndex } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import type { WorkletCoreState } from '../src/audio/worklet-core';
import { handleWorkletCommand, initialWorkletCore, renderWorkletBlock } from '../src/audio/worklet-core';

/**
 * The worklet core in loop mode (verification A19): a loop plan enters
 * the mode stopped, commands and bars are reported as the performance
 * whole, an edit waits for its bar and is named when it lands, and an
 * arrangement plan leaves the mode. The clip's preset slot is empty on
 * purpose - this is the shell's meaning, and sound is the engine
 * test's.
 */

/** The right side of a fixture construction, or the test stops naming why. */
const unwrap = <L, R>(value: Either<L, R>): R => {
  if (E.isLeft(value)) {
    throw new Error(`fixture refused: ${JSON.stringify(value.left)}`);
  }
  return value.right;
};

/**
 * One clip in one scene at 240 BPM, so a bar is 8000 samples at the
 * fixture rate.
 */
const project = (): Project => {
  const empty: ProjectData = unwrap(createEmptyProject('Loop shell'));
  return unwrap(
    createProject({
      ...empty,
      tempo: unwrap(parseTempo(240)),
      clips: [
        {
          kind: 'note',
          id: unwrap(parseIdentifier('lead')),
          bars: unwrap(parseBarCount(1)),
          notes: [
            {
              pitch: unwrap(parsePitch(69)),
              start: unwrap(parseTick(0)),
              duration: unwrap(parseDurationTicks(480)),
              velocity: unwrap(parseVelocity(110)),
            },
          ],
        },
      ],
      scenes: [
        {
          name: 'Only',
          clips: [{ track: unwrap(parseTrackIndex(0)), clip: unwrap(parseIdentifier('lead')) }],
        },
      ],
    }),
  );
};

/** The loop plan of the fixture at 8000 hertz. */
const loopPlan = (): LoopPlan =>
  unwrap(compileLoopPlan(project(), defaultLoopPlanOptions(unwrap(parseSampleRate(8000)))));

/** A stated plan revision. */
const revision = (value: number): PlanRevision => unwrap(parsePlanRevision(value));

/** A core standing in loop mode at revision 0. */
const inLoop = (): WorkletCoreState =>
  handleWorkletCommand(initialWorkletCore(), {
    kind: 'set-loop-plan',
    revision: revision(0),
    plan: loopPlan(),
  }).state;

/** The loop positions among what a step reported. */
const loopPositions = (events: readonly WorkletEvent[]) =>
  events.filter((event) => event.kind === 'loop-position');

/** Renders one block of a stated size at a stated context frame. */
const render = (state: WorkletCoreState, frames: number, contextFrame = 0) =>
  renderWorkletBlock(state, new Float32Array(frames), new Float32Array(frames), contextFrame);

describe('the worklet core in loop mode', () => {
  it('enters stopped, arms a scene, and reports the bar a launch lands on', () => {
    const entered = handleWorkletCommand(initialWorkletCore(), {
      kind: 'set-loop-plan',
      revision: revision(0),
      plan: loopPlan(),
    });
    expect(entered.events).toEqual([{ kind: 'plan-applied', revision: revision(0) }]);
    const armed = handleWorkletCommand(entered.state, {
      kind: 'loop',
      command: { kind: 'launch-scene', scene: 0 },
    });
    expect(loopPositions(armed.events)[0]?.position.tracks[0]?.queued).toEqual(
      O.some({ kind: 'launch', clip: unwrap(parseIdentifier('lead')), bars: 1 }),
    );
    const playing = handleWorkletCommand(armed.state, { kind: 'loop', command: { kind: 'play' } });
    const block = render(playing.state, 128, 1000);
    const position = loopPositions(block.events)[0];
    expect(position?.contextFrame).toBe(1128);
    expect(position?.position.bar).toBe(0);
    expect(O.isSome(position?.position.tracks[0]?.playing ?? O.none)).toBe(true);
  });

  it('holds an edit to its bar boundary and names the revision when it lands', () => {
    const playing = handleWorkletCommand(
      handleWorkletCommand(inLoop(), { kind: 'loop', command: { kind: 'launch-scene', scene: 0 } }).state,
      { kind: 'loop', command: { kind: 'play' } },
    ).state;
    const inside = render(playing, 4000).state;
    const edited = handleWorkletCommand(inside, {
      kind: 'set-loop-plan',
      revision: revision(1),
      plan: loopPlan(),
    });
    expect(edited.events).toEqual([]);
    const upTo = render(edited.state, 4000, 4000);
    expect(upTo.events.filter((event) => event.kind === 'plan-applied')).toEqual([]);
    const landed = render(upTo.state, 128, 8000);
    expect(landed.events).toContainEqual({ kind: 'plan-applied', revision: revision(1) });
    expect(loopPositions(landed.events)[0]?.revision).toEqual(O.some(revision(1)));
    expect(loopPositions(landed.events)[0]?.position.bar).toBe(1);
  });

  it('says nothing to a command for the mode that is not sounding', () => {
    expect(
      handleWorkletCommand(inLoop(), { kind: 'transport', command: { kind: 'play' } }).events,
    ).toEqual([]);
    const arrange = handleWorkletCommand(initialWorkletCore(), {
      kind: 'set-plan',
      revision: revision(0),
      plan: unwrap(compilePlan(project(), defaultPlanOptions(unwrap(parseSampleRate(8000))))),
    }).state;
    expect(handleWorkletCommand(arrange, { kind: 'loop', command: { kind: 'play' } }).events).toEqual([]);
  });

  it('leaves loop mode stopped where an arrangement plan stands, and refuses by name', () => {
    const playing = handleWorkletCommand(inLoop(), { kind: 'loop', command: { kind: 'play' } }).state;
    const left = handleWorkletCommand(playing, {
      kind: 'set-plan',
      revision: revision(1),
      plan: unwrap(compilePlan(project(), defaultPlanOptions(unwrap(parseSampleRate(8000))))),
    });
    expect(left.events).toEqual([{ kind: 'plan-applied', revision: revision(1) }]);
    const asked = handleWorkletCommand(left.state, { kind: 'request-position' });
    expect(asked.events[0]?.kind).toBe('position');

    const refused = handleWorkletCommand(inLoop(), {
      kind: 'loop',
      command: { kind: 'launch-scene', scene: 9 },
    });
    expect(refused.events).toEqual([
      {
        kind: 'refused',
        revision: O.some(revision(0)),
        error: { kind: 'scene-not-found', scene: 9, scenes: 1 },
      },
    ]);
  });
});
