import type { BarCount, Identifier } from '@kvadrat/domain/primitives';
import { parseBarCount, parseIdentifier } from '@kvadrat/domain/primitives';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import { parseTrackIndex } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type {
  LoopCatalog,
  LoopPerformance,
  LoopPerformanceCommand,
  PerformanceBar,
} from '../src/loop-performance.ts';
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
} from '../src/loop-performance.ts';
import { unwrap } from './audio-fixtures.ts';

/**
 * The loop scheduler as a pure state machine (verification A16 and
 * A17): commands queue, a bar boundary applies, and nothing else
 * moves what is playing. The catalog here is stated by hand - three
 * tracks with clips, five without, two scenes, one of them with an
 * empty slot where the other has a clip - because the scheduler knows
 * clips only as a name and a length, and audio is the engine test's
 * business.
 */

/** A clip identifier fixture. */
const id = (name: string): Identifier => unwrap(parseIdentifier(name));

/** A clip length fixture, in bars. */
const bars = (count: number): BarCount => unwrap(parseBarCount(count));

/** A track index fixture. */
const track = (index: number): TrackIndex => unwrap(parseTrackIndex(index));

/** The stated catalog: clips on tracks 0, 1, and 7, two scenes. */
const catalog: LoopCatalog = {
  tracks: [
    [
      { clip: id('lead-a'), bars: bars(2) },
      { clip: id('lead-b'), bars: bars(1) },
    ],
    [{ clip: id('bass'), bars: bars(4) }],
    [],
    [],
    [],
    [],
    [],
    [{ clip: id('drums'), bars: bars(1) }],
  ],
  scenes: [
    [O.some(id('lead-a')), O.some(id('bass')), O.none, O.none, O.none, O.none, O.none, O.some(id('drums'))],
    [O.some(id('lead-b')), O.none, O.none, O.none, O.none, O.none, O.none, O.some(id('drums'))],
  ],
};

/** A performance with every track on, nothing playing or queued. */
const fresh = (): LoopPerformance =>
  initialLoopPerformance(['on', 'on', 'on', 'on', 'on', 'on', 'on', 'on']);

/** Applies a command that must stand, failing loudly where it does not. */
const apply = (
  performance: LoopPerformance,
  command: LoopPerformanceCommand,
  against: LoopCatalog = catalog,
): LoopPerformance => unwrap(applyLoopPerformanceCommand(against, performance, command));

/** The bar a count of bars after the start. */
const barOf = (count: number): PerformanceBar =>
  count === 0 ? ZERO_PERFORMANCE_BAR : nextPerformanceBar(barOf(count - 1));

/** The playing clip name of a track, absent where none plays. */
const playingClip = (performance: LoopPerformance, index: number) =>
  O.map((playing: { readonly clip: Identifier }) => playing.clip)(
    performance.tracks[index]?.playing ?? O.none,
  );

describe('loop performance commands', () => {
  it('queues a launch without touching what plays, and the bar applies it', () => {
    const queued = apply(fresh(), { kind: 'launch-clip', track: track(0), clip: id('lead-a') });
    expect(queued.tracks[0]?.playing).toEqual(O.none);
    expect(queued.tracks[0]?.queued).toEqual(
      O.some({ kind: 'launch', clip: id('lead-a'), bars: bars(2) }),
    );
    const entered = enterPerformanceBar(queued, ZERO_PERFORMANCE_BAR);
    expect(entered.switched).toEqual([track(0)]);
    expect(entered.performance.tracks[0]?.queued).toEqual(O.none);
    expect(entered.performance.tracks[0]?.playing).toEqual(
      O.some({ clip: id('lead-a'), bars: bars(2), startedBar: ZERO_PERFORMANCE_BAR }),
    );
  });

  it('lets the last command before the boundary win, stop included', () => {
    const playing = enterPerformanceBar(
      apply(fresh(), { kind: 'launch-clip', track: track(0), clip: id('lead-a') }),
      ZERO_PERFORMANCE_BAR,
    ).performance;
    const changed = [
      { kind: 'launch-clip', track: track(0), clip: id('lead-b') },
      { kind: 'stop-track', track: track(0) },
    ] as const;
    const stopped = changed.reduce((carry, command) => apply(carry, command), playing);
    expect(stopped.tracks[0]?.queued).toEqual(O.some({ kind: 'stop' }));
    expect(enterPerformanceBar(stopped, barOf(1)).performance.tracks[0]?.playing).toEqual(O.none);
    const relaunched = apply(stopped, {
      kind: 'launch-clip',
      track: track(0),
      clip: id('lead-b'),
    });
    expect(playingClip(enterPerformanceBar(relaunched, barOf(1)).performance, 0)).toEqual(
      O.some(id('lead-b')),
    );
  });

  it('cancels a queued change and restarts a clip launched onto itself', () => {
    const playing = enterPerformanceBar(
      apply(fresh(), { kind: 'launch-clip', track: track(0), clip: id('lead-a') }),
      ZERO_PERFORMANCE_BAR,
    ).performance;
    const cancelled = apply(
      apply(playing, { kind: 'stop-track', track: track(0) }),
      { kind: 'cancel-queued', track: track(0) },
    );
    expect(enterPerformanceBar(cancelled, barOf(1)).performance).toEqual(playing);
    const restarted = enterPerformanceBar(
      apply(playing, { kind: 'launch-clip', track: track(0), clip: id('lead-a') }),
      barOf(1),
    );
    expect(restarted.switched).toEqual([track(0)]);
    expect(restarted.performance.tracks[0]?.playing).toEqual(
      O.some({ clip: id('lead-a'), bars: bars(2), startedBar: barOf(1) }),
    );
  });

  it('launches a scene atomically, an empty slot stopping its track', () => {
    const playing = enterPerformanceBar(
      apply(fresh(), { kind: 'launch-scene', scene: 0 }),
      ZERO_PERFORMANCE_BAR,
    ).performance;
    expect(playing.tracks.map((_, index) => playingClip(playing, index))).toEqual([
      O.some(id('lead-a')),
      O.some(id('bass')),
      O.none,
      O.none,
      O.none,
      O.none,
      O.none,
      O.some(id('drums')),
    ]);
    const queued = apply(playing, { kind: 'launch-scene', scene: 1 });
    // Every track is queued in the one step, the empty bass slot as a
    // stop, and what plays has not moved.
    expect(queued.tracks.every((entry) => O.isSome(entry.queued))).toBe(true);
    expect(queued.tracks[1]?.queued).toEqual(O.some({ kind: 'stop' }));
    expect(queued.tracks.map((entry) => entry.playing)).toEqual(
      playing.tracks.map((entry) => entry.playing),
    );
    const entered = enterPerformanceBar(queued, barOf(2));
    expect(entered.switched).toHaveLength(8);
    expect(playingClip(entered.performance, 0)).toEqual(O.some(id('lead-b')));
    expect(playingClip(entered.performance, 1)).toEqual(O.none);
    expect(playingClip(entered.performance, 7)).toEqual(O.some(id('drums')));
  });

  it('stops all at the boundary, and refuses what the catalog does not hold', () => {
    const playing = enterPerformanceBar(
      apply(fresh(), { kind: 'launch-scene', scene: 0 }),
      ZERO_PERFORMANCE_BAR,
    ).performance;
    const stopped = apply(playing, { kind: 'stop-all' });
    expect(
      enterPerformanceBar(stopped, barOf(1)).performance.tracks.every((entry) =>
        O.isNone(entry.playing),
      ),
    ).toBe(true);
    expect(
      applyLoopPerformanceCommand(catalog, fresh(), {
        kind: 'launch-clip',
        track: track(1),
        clip: id('lead-a'),
      }),
    ).toEqual(E.left({ kind: 'clip-not-launchable', track: track(1), clip: id('lead-a') }));
    expect(applyLoopPerformanceCommand(catalog, fresh(), { kind: 'launch-scene', scene: 2 })).toEqual(
      E.left({ kind: 'scene-not-found', scene: 2, scenes: 2 }),
    );
    expect(applyLoopPerformanceCommand(catalog, fresh(), { kind: 'launch-scene', scene: -1 })).toEqual(
      E.left({ kind: 'scene-not-found', scene: -1, scenes: 2 }),
    );
  });

  it('keeps a clip phase from its launch bar, at its own length', () => {
    const playing = { clip: id('lead-a'), bars: bars(2), startedBar: barOf(3) };
    expect([3, 4, 5, 6, 11].map((bar) => clipPhaseBar(playing, barOf(bar)))).toEqual([0, 1, 0, 1, 0]);
  });

  it('states performance mute and solo over all eight tracks', () => {
    const muted = apply(fresh(), { kind: 'set-track-state', track: track(0), state: 'muted' });
    expect(isPerformanceTrackAudible(muted, track(0))).toBe(false);
    expect(isPerformanceTrackAudible(muted, track(1))).toBe(true);
    const soloed = apply(muted, { kind: 'set-track-state', track: track(7), state: 'solo' });
    expect(soloed.tracks.map((_, index) => isPerformanceTrackAudible(soloed, track(index)))).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      true,
    ]);
  });

  it('arms what was playing when the transport stops, queued changes winning', () => {
    const playing = enterPerformanceBar(
      apply(fresh(), { kind: 'launch-scene', scene: 0 }),
      ZERO_PERFORMANCE_BAR,
    ).performance;
    const armed = stopLoopPerformance(
      apply(
        apply(playing, { kind: 'launch-clip', track: track(0), clip: id('lead-b') }),
        { kind: 'stop-track', track: track(7) },
      ),
    );
    expect(armed.tracks.every((entry) => O.isNone(entry.playing))).toBe(true);
    expect(armed.tracks[0]?.queued).toEqual(
      O.some({ kind: 'launch', clip: id('lead-b'), bars: bars(1) }),
    );
    expect(armed.tracks[1]?.queued).toEqual(O.some({ kind: 'launch', clip: id('bass'), bars: bars(4) }));
    expect(armed.tracks[7]?.queued).toEqual(O.none);
  });

  it('reconciles an edit: a removed clip stops, a resized clip keeps its launch', () => {
    const playing = enterPerformanceBar(
      apply(fresh(), { kind: 'launch-scene', scene: 0 }),
      barOf(2),
    ).performance;
    const queued = apply(playing, { kind: 'launch-clip', track: track(0), clip: id('lead-b') });
    const edited: LoopCatalog = {
      tracks: [
        [{ clip: id('lead-a'), bars: bars(3) }],
        [],
        [],
        [],
        [],
        [],
        [],
        [{ clip: id('drums'), bars: bars(1) }],
      ],
      scenes: [],
    };
    const done = reconcileLoopPerformance(edited, queued);
    expect(done.removed).toEqual([track(1)]);
    expect(done.performance.tracks[0]?.playing).toEqual(
      O.some({ clip: id('lead-a'), bars: bars(3), startedBar: barOf(2) }),
    );
    // The queued clip is gone, so the queue clears and the clip that
    // survived plays on rather than the track stopping for an edit.
    expect(done.performance.tracks[0]?.queued).toEqual(O.none);
    expect(done.performance.tracks[1]?.playing).toEqual(O.none);
    expect(playingClip(done.performance, 7)).toEqual(O.some(id('drums')));
  });
});

/**
 * One generated step: a command kind and numbers to resolve against
 * the catalog, a bar boundary, a transport stop, or an edit to the
 * second catalog and back. Numbers, not stated commands, so most
 * steps name clips and scenes that exist and a stated minority do not.
 */
type Step = {
  readonly action: number;
  readonly first: number;
  readonly second: number;
};

/** The second catalog an edit can state: lead-b gone, lead-a resized. */
const editedCatalog: LoopCatalog = {
  tracks: [
    [{ clip: id('lead-a'), bars: bars(3) }],
    [{ clip: id('bass'), bars: bars(4) }],
    [],
    [],
    [],
    [],
    [],
    [],
  ],
  scenes: [[O.some(id('lead-a')), O.none, O.none, O.none, O.none, O.none, O.none, O.none]],
};

/** What a stateful run carries: the performance, its catalog, the bar. */
type Run = {
  readonly performance: LoopPerformance;
  readonly against: LoopCatalog;
  readonly bar: PerformanceBar;
  readonly boundaries: number;
  readonly refused: number;
};

/** The command one generated step states, where it states one. */
const commandOf = (step: Step, against: LoopCatalog): O.Option<LoopPerformanceCommand> => {
  const index = step.first % 8;
  const clips = against.tracks[index] ?? [];
  switch (step.action % 12) {
    case 0:
    case 1: {
      const chosen = clips[step.second % Math.max(1, clips.length)];
      return O.some({
        kind: 'launch-clip',
        track: track(index),
        clip: chosen?.clip ?? id('lead-a'),
      });
    }
    case 2:
      return O.some({ kind: 'stop-track', track: track(index) });
    case 3:
      return O.some({ kind: 'cancel-queued', track: track(index) });
    case 4:
      return O.some({ kind: 'launch-scene', scene: step.second % 3 });
    case 5:
      return O.some({ kind: 'stop-all' });
    case 6:
      return O.some({
        kind: 'set-track-state',
        track: track(index),
        state: (['on', 'muted', 'solo'] as const)[step.second % 3] ?? 'on',
      });
    default:
      return O.none;
  }
};

/**
 * The invariants every state of a run must hold, as the violations
 * found: eight tracks, every playing and queued clip in the catalog
 * at the catalog's length, no clip started in the future, and a phase
 * inside its clip.
 */
const violations = (run: Run): readonly string[] =>
  [
    ...(run.performance.tracks.length === 8 ? [] : ['track count']),
    ...run.performance.tracks.flatMap((entry, index) => {
      const clips = run.against.tracks[index] ?? [];
      /** Whether the catalog holds a clip at a length. */
      const known = (clip: Identifier, length: BarCount): boolean =>
        clips.some((candidate) => candidate.clip === clip && candidate.bars === length);
      return [
        ...(O.isSome(entry.playing) && !known(entry.playing.value.clip, entry.playing.value.bars)
          ? [`track ${String(index)} playing an unknown clip`]
          : []),
        ...(O.isSome(entry.playing) && entry.playing.value.startedBar > run.bar
          ? [`track ${String(index)} started in the future`]
          : []),
        ...(O.isSome(entry.playing) &&
        clipPhaseBar(entry.playing.value, run.bar) >= entry.playing.value.bars
          ? [`track ${String(index)} phase outside its clip`]
          : []),
        ...(O.isSome(entry.queued) &&
        entry.queued.value.kind === 'launch' &&
        !known(entry.queued.value.clip, entry.queued.value.bars)
          ? [`track ${String(index)} queued an unknown clip`]
          : []),
      ];
    }),
  ];

/**
 * One step of a run, with the transition propositions judged where
 * they belong: a command never moves what plays, a scene queues every
 * track in the one step or is refused whole, a boundary applies
 * exactly the queue and leaves none, and a refusal changes nothing.
 */
const stepRun = (run: Run, step: Step): Run => {
  const command = commandOf(step, run.against);
  if (O.isSome(command)) {
    const done = applyLoopPerformanceCommand(run.against, run.performance, command.value);
    if (E.isLeft(done)) {
      return { ...run, refused: run.refused + 1 };
    }
    expect(done.right.tracks.map((entry) => entry.playing)).toEqual(
      run.performance.tracks.map((entry) => entry.playing),
    );
    if (command.value.kind === 'launch-scene' || command.value.kind === 'stop-all') {
      expect(done.right.tracks.every((entry) => O.isSome(entry.queued))).toBe(true);
    }
    return { ...run, performance: done.right };
  }
  switch (step.action % 12) {
    case 7:
    case 8:
    case 9: {
      const bar = nextPerformanceBar(run.bar);
      const entered = enterPerformanceBar(run.performance, bar);
      entered.performance.tracks.forEach((entry, index) => {
        const before = run.performance.tracks[index];
        expect(entry.queued).toEqual(O.none);
        if (before !== undefined && O.isSome(before.queued)) {
          expect(entered.switched).toContain(track(index));
          expect(entry.playing).toEqual(
            before.queued.value.kind === 'stop'
              ? O.none
              : O.some({
                  clip: before.queued.value.clip,
                  bars: before.queued.value.bars,
                  startedBar: bar,
                }),
          );
        } else {
          expect(entry.playing).toEqual(before?.playing);
        }
      });
      return { ...run, performance: entered.performance, bar, boundaries: run.boundaries + 1 };
    }
    case 10: {
      const against = run.against === catalog ? editedCatalog : catalog;
      return {
        ...run,
        against,
        performance: reconcileLoopPerformance(against, run.performance).performance,
      };
    }
    default:
      return {
        ...run,
        performance: stopLoopPerformance(run.performance),
        bar: ZERO_PERFORMANCE_BAR,
      };
  }
};

describe('loop performance, stateful', () => {
  it(
    'holds its invariants under generated interleavings of commands, boundaries, stops, and edits',
    async () => {
      const seen = { boundaries: 0, refused: 0 };
      await fc.assert(
        fc.property(
          fc.array(
            fc.record({
              action: fc.integer({ min: 0, max: 19 }),
              first: fc.integer({ min: 0, max: 31 }),
              second: fc.integer({ min: 0, max: 31 }),
            }),
            { minLength: 1, maxLength: 60 },
          ),
          (steps) => {
            const start: Run = {
              performance: fresh(),
              against: catalog,
              bar: ZERO_PERFORMANCE_BAR,
              boundaries: 0,
              refused: 0,
            };
            const run = steps.reduce((carry, step) => {
              const next = stepRun(carry, step);
              expect(violations(next)).toEqual([]);
              return next;
            }, start);
            seen.boundaries += run.boundaries;
            seen.refused += run.refused;
            // The same interleaving again is the same performance.
            expect(steps.reduce(stepRun, start).performance).toEqual(run.performance);
          },
        ),
        { seed: 20261220, numRuns: 200 },
      );
      // The generator judged in the test itself: boundaries were
      // crossed and refusals stated, or the property says little.
      expect(seen.boundaries).toBeGreaterThan(200);
      expect(seen.refused).toBeGreaterThan(0);
    },
    30_000,
  );
});

describe('one track, exhaustively', () => {
  it('states every playing and queued state under every track command and a boundary', () => {
    const playings = [
      O.none,
      O.some({ clip: id('lead-a'), bars: bars(2), startedBar: ZERO_PERFORMANCE_BAR }),
      O.some({ clip: id('lead-b'), bars: bars(1), startedBar: ZERO_PERFORMANCE_BAR }),
    ];
    const queues = [
      O.none,
      O.some({ kind: 'launch' as const, clip: id('lead-a'), bars: bars(2) }),
      O.some({ kind: 'launch' as const, clip: id('lead-b'), bars: bars(1) }),
      O.some({ kind: 'stop' as const }),
    ];
    const asked: readonly LoopPerformanceCommand[] = [
      { kind: 'launch-clip', track: track(0), clip: id('lead-a') },
      { kind: 'launch-clip', track: track(0), clip: id('lead-b') },
      { kind: 'stop-track', track: track(0) },
      { kind: 'cancel-queued', track: track(0) },
      { kind: 'set-track-state', track: track(0), state: 'muted' },
    ];
    const cases = playings.flatMap((playing) =>
      queues.flatMap((queued) => asked.map((command) => ({ playing, queued, command }))),
    );
    // Three playing states, four queues, five commands: the whole
    // finite space of one track but for the bar it was launched on and
    // the mixer, which no launch reads. Tracks do not read one another
    // outside a scene and the mixer rule, and those are the stateful
    // property's.
    expect(cases).toHaveLength(60);
    cases.forEach(({ playing, queued, command }) => {
      const before: LoopPerformance = {
        tracks: fresh().tracks.map((entry, index) =>
          index === 0 ? { ...entry, playing, queued } : entry,
        ),
      };
      const after = apply(before, command);
      expect(after.tracks[0]?.playing).toEqual(playing);
      const entered = enterPerformanceBar(after, barOf(1));
      const queue = after.tracks[0]?.queued ?? O.none;
      expect(entered.performance.tracks[0]?.queued).toEqual(O.none);
      expect(entered.performance.tracks[0]?.playing).toEqual(
        O.isNone(queue)
          ? playing
          : queue.value.kind === 'stop'
            ? O.none
            : O.some({ clip: queue.value.clip, bars: queue.value.bars, startedBar: barOf(1) }),
      );
      expect(entered.switched).toEqual(O.isSome(queue) ? [track(0)] : []);
    });
  });
});
