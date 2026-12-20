import { parseSampleRate } from '@kvadrat/audio-core/dsp-options';
import { compilePlan, defaultPlanOptions } from '@kvadrat/audio-core/plan';
import type { RenderPlan } from '@kvadrat/audio-core/plan';
import { parsePlanRevision } from '@kvadrat/audio-core/protocol';
import type { PlanRevision, WorkletEvent } from '@kvadrat/audio-core/protocol';
import { createEmptyProject } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import { formatPosition } from '../src/audio/display';
import type { WorkletCoreState } from '../src/audio/worklet-core';
import {
  handleWorkletCommand,
  initialWorkletCore,
  renderWorkletBlock,
} from '../src/audio/worklet-core';

/** The right side of a fixture construction, or the test stops naming why. */
const unwrap = <L, R>(value: Either<L, R>): R => {
  if (E.isLeft(value)) {
    throw new Error(`fixture refused: ${JSON.stringify(value.left)}`);
  }
  return value.right;
};

/** A silent empty song compiled at 8000 hertz, so blocks stay small. */
const plan = (): RenderPlan =>
  unwrap(
    compilePlan(
      unwrap(createEmptyProject('Shell test')),
      defaultPlanOptions(unwrap(parseSampleRate(8000))),
    ),
  );

/** A stated plan revision. */
const revision = (value: number): PlanRevision => unwrap(parsePlanRevision(value));

/** A core holding the empty song at revision 0. */
const loaded = (): WorkletCoreState =>
  handleWorkletCommand(initialWorkletCore(), {
    kind: 'set-plan',
    revision: revision(0),
    plan: plan(),
  }).state;

/** The position events among what a step reported. */
const positions = (events: readonly WorkletEvent[]) =>
  events.filter((event) => event.kind === 'position');

describe('the worklet core', () => {
  it('says nothing and renders silence before a plan stands', () => {
    const left = new Float32Array(128).fill(0.5);
    const right = new Float32Array(128).fill(-0.5);
    const done = renderWorkletBlock(initialWorkletCore(), left, right, 0);
    expect(done.events).toEqual([]);
    expect([...left, ...right].every((sample) => sample === 0)).toBe(true);
    expect(
      handleWorkletCommand(initialWorkletCore(), { kind: 'request-position' }).events,
    ).toEqual([]);
    expect(
      handleWorkletCommand(initialWorkletCore(), {
        kind: 'transport',
        command: { kind: 'play' },
      }).events,
    ).toEqual([]);
  });

  it('applies the first plan at once and names its revision', () => {
    const done = handleWorkletCommand(initialWorkletCore(), {
      kind: 'set-plan',
      revision: revision(3),
      plan: plan(),
    });
    expect(done.events).toEqual([{ kind: 'plan-applied', revision: 3 }]);
  });

  it('reports a requested position whole, at the frame the shell stated', () => {
    const done = handleWorkletCommand(loaded(), { kind: 'request-position' }, 4096);
    expect(positions(done.events)).toEqual([
      {
        kind: 'position',
        revision: O.some(0),
        transport: { kind: 'stopped', cue: 0, loop: { kind: 'off' } },
        tick: 0,
        contextFrame: 4096,
      },
    ]);
  });

  it('advances while playing and reports on a stated cadence, not per block', () => {
    const playing = handleWorkletCommand(loaded(), {
      kind: 'transport',
      command: { kind: 'play' },
    }).state;
    const one = renderWorkletBlock(playing, new Float32Array(128), new Float32Array(128), 0);
    expect(positions(one.events)).toEqual([]);
    const many = renderWorkletBlock(one.state, new Float32Array(800), new Float32Array(800), 128);
    const reported = positions(many.events);
    expect(reported).toHaveLength(1);
    expect(reported[0]?.contextFrame).toBe(928);
    expect(reported[0]?.tick).toBeGreaterThan(0);
    expect(reported[0]?.transport.kind).toBe('playing');
  });

  it('holds a replacement plan to the next block and names the new revision', () => {
    const waiting = handleWorkletCommand(loaded(), {
      kind: 'set-plan',
      revision: revision(1),
      plan: plan(),
    });
    expect(waiting.events).toEqual([]);
    const done = renderWorkletBlock(waiting.state, new Float32Array(128), new Float32Array(128), 0);
    expect(done.events).toContainEqual({ kind: 'plan-applied', revision: 1 });
  });

  it('refuses a plan compiled at another rate, naming the revision', () => {
    const other = unwrap(
      compilePlan(
        unwrap(createEmptyProject('Shell test')),
        defaultPlanOptions(unwrap(parseSampleRate(44100))),
      ),
    );
    const done = handleWorkletCommand(loaded(), {
      kind: 'set-plan',
      revision: revision(2),
      plan: other,
    });
    expect(done.events).toEqual([
      {
        kind: 'refused',
        revision: O.some(2),
        error: { kind: 'sample-rate-mismatch', engineRate: 8000, planRate: 44100 },
      },
    ]);
  });

  it('stops back at the cue and reports where it stands', () => {
    const playing = handleWorkletCommand(loaded(), {
      kind: 'transport',
      command: { kind: 'play' },
    }).state;
    const moved = renderWorkletBlock(playing, new Float32Array(800), new Float32Array(800), 0);
    const stopped = handleWorkletCommand(
      moved.state,
      { kind: 'transport', command: { kind: 'stop' } },
      800,
    );
    expect(positions(stopped.events)[0]?.tick).toBe(0);
    expect(positions(stopped.events)[0]?.transport.kind).toBe('stopped');
  });
});

describe('the position display', () => {
  it('states bar and beat from one, and clamps the tail to the last bar', () => {
    expect(formatPosition(0, 1920, 480, 24)).toBe('001.1');
    expect(formatPosition(1920 + 480, 1920, 480, 24)).toBe('002.2');
    expect(formatPosition(1920 * 30, 1920, 480, 24)).toBe('024.4');
    expect(formatPosition(-10, 1920, 480, 24)).toBe('001.1');
  });
});
