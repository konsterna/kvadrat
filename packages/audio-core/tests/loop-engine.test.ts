import {
  parseBarCount,
  parseDurationTicks,
  parseIdentifier,
  parsePercent,
  parsePitch,
  parsePresetSlot,
  parseSwing,
  parseTempo,
  parseTick,
  parseVelocity,
} from '@kvadrat/domain/primitives';
import type { Project, ProjectData } from '@kvadrat/domain/project';
import { createEmptyProject, createProject } from '@kvadrat/domain/project';
import { parseTrackIndex } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { electronicKit } from '../src/drums.ts';
import type { EngineAssets } from '../src/engine.ts';
import type { LoopEngineCommand, LoopEngineState, LoopNotice } from '../src/loop-engine.ts';
import {
  createLoopEngine,
  loopEngineCommand,
  loopPosition,
  renderLoopBlock,
  replaceLoopPlan,
} from '../src/loop-engine.ts';
import type { LoopPlan } from '../src/loop-plan.ts';
import { compileLoopPlan, defaultLoopPlanOptions } from '../src/loop-plan.ts';
import { tickToSample } from '../src/timing.ts';
import { peak, rateOf, squarePreset, unwrap } from './audio-fixtures.ts';

/**
 * The loop engine over sound (verification A16 to A19): a boundary is
 * a sample, a clip loops at its own length from its launch, voices at
 * a switch are accounted for, performance mute is a gain stage, an
 * edit lands on a bar, and a scripted performance is the same samples
 * at any block size. Dry by default, so silence means silence and a
 * segment can be compared with a reference segment exactly; the one
 * wet case states its sends.
 */

/** What a fixture project may state differently. */
type Fixture = {
  readonly tempo: number;
  readonly leadBPitch: number;
  readonly kit: ProjectData['drumKit'];
  readonly sends: number;
  readonly heldInScenes: 'held' | 'gone';
  readonly swing: number;
};

/** The default fixture: 240 BPM, dry, electronic, held launchable. */
const defaults = (): Fixture => ({
  tempo: 240,
  leadBPitch: 60,
  kit: 'electronic',
  sends: 0,
  heldInScenes: 'held',
  swing: 0,
});

/** One note fixture. */
const note = (start: number, duration: number, pitch: number) => ({
  pitch: unwrap(parsePitch(pitch)),
  start: unwrap(parseTick(start)),
  duration: unwrap(parseDurationTicks(duration)),
  velocity: unwrap(parseVelocity(110)),
});

/** One scene assignment fixture. */
const at = (track: number, clip: string) => ({
  track: unwrap(parseTrackIndex(track)),
  clip: unwrap(parseIdentifier(clip)),
});

/**
 * A validated project for the loop machine: a two-bar lead whose bars
 * state different pitches, a one-bar lead, a four-bar held note, a
 * bass, drums with a crash late in the bar, a clip in no scene, and
 * three scenes. One bar of 4/4 is 1920 ticks; at 240 BPM and 8000
 * hertz it is 8000 samples.
 */
const projectOf = (fixture: Fixture = defaults()): Project => {
  const empty: ProjectData = unwrap(createEmptyProject('Loop Test'));
  return unwrap(
    createProject({
      ...empty,
      tempo: unwrap(parseTempo(fixture.tempo)),
      swing: unwrap(parseSwing(fixture.swing)),
      drumKit: fixture.kit,
      presets: empty.presets.map((slot, index) =>
        index === 0 ? { kind: 'occupied' as const, preset: squarePreset() } : slot,
      ),
      tracks: empty.tracks.map((track, index) => ({
        ...(track.kind === 'chip' ? { ...track, preset: unwrap(parsePresetSlot(0)) } : track),
        mixer:
          index === 0
            ? {
                ...track.mixer,
                delaySend: unwrap(parsePercent(fixture.sends)),
                reverbSend: unwrap(parsePercent(fixture.sends)),
              }
            : track.mixer,
      })),
      clips: [
        {
          kind: 'note',
          id: unwrap(parseIdentifier('lead-a')),
          bars: unwrap(parseBarCount(2)),
          notes: [note(0, 480, 69), note(1920, 480, 76)],
        },
        {
          kind: 'note',
          id: unwrap(parseIdentifier('lead-b')),
          bars: unwrap(parseBarCount(1)),
          notes: [note(0, 480, fixture.leadBPitch), note(1800, 100, fixture.leadBPitch)],
        },
        {
          kind: 'note',
          id: unwrap(parseIdentifier('held')),
          bars: unwrap(parseBarCount(4)),
          notes: [note(0, 7680, 69)],
        },
        {
          kind: 'note',
          id: unwrap(parseIdentifier('bass')),
          bars: unwrap(parseBarCount(1)),
          notes: [note(0, 480, 45)],
        },
        {
          kind: 'note',
          id: unwrap(parseIdentifier('unplaced')),
          bars: unwrap(parseBarCount(1)),
          notes: [note(0, 480, 72)],
        },
        {
          kind: 'drum',
          id: unwrap(parseIdentifier('drums')),
          bars: unwrap(parseBarCount(1)),
          hits: [
            { sound: 'kick' as const, start: unwrap(parseTick(0)), velocity: unwrap(parseVelocity(120)) },
            {
              sound: 'crash' as const,
              start: unwrap(parseTick(1440)),
              velocity: unwrap(parseVelocity(120)),
            },
          ],
        },
      ],
      scenes: [
        { name: 'Full', clips: [at(0, 'lead-a'), at(1, 'bass'), at(7, 'drums')] },
        { name: 'Thin', clips: [at(0, 'lead-b'), at(7, 'drums')] },
        {
          name: 'Held',
          clips: fixture.heldInScenes === 'held' ? [at(0, 'held')] : [at(0, 'lead-b')],
        },
      ],
    }),
  );
};

/** The kits a driver supplies: electronic built, acoustic absent. */
const assets = (): EngineAssets => ({ acoustic: O.none, electronic: O.some(electronicKit()) });

/** A compiled loop plan fixture at a rate in hertz. */
const planOf = (fixture: Fixture = defaults(), hertz = 8000): LoopPlan =>
  unwrap(compileLoopPlan(projectOf(fixture), defaultLoopPlanOptions(rateOf(hertz))));

/** A loop engine at rest on the fixture project. */
const engineOf = (fixture: Fixture = defaults(), hertz = 8000): LoopEngineState =>
  unwrap(createLoopEngine(planOf(fixture, hertz), assets()));

/** A command that must stand, failing loudly where it does not. */
const command = (state: LoopEngineState, asked: LoopEngineCommand): LoopEngineState =>
  unwrap(loopEngineCommand(state, asked));

/** Commands in order, each of which must stand. */
const commands = (
  state: LoopEngineState,
  asked: readonly LoopEngineCommand[],
): LoopEngineState => asked.reduce(command, state);

/** A track index fixture. */
const track = (index: number) => unwrap(parseTrackIndex(index));

/** A clip identifier fixture. */
const id = (name: string) => unwrap(parseIdentifier(name));

/** What rendering a span carries: the engine, the samples, the notices. */
type Rendered = {
  readonly state: LoopEngineState;
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly notices: readonly LoopNotice[];
};

/**
 * Renders a stated number of frames in blocks of a stated size, the
 * last block short where the span is, into buffers of exactly the span.
 */
const render = (state: LoopEngineState, frames: number, block = 128): Rendered => {
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  const starts = Array.from({ length: Math.ceil(frames / block) }, (_, index) => index * block);
  const done = starts.reduce<{ readonly state: LoopEngineState; readonly notices: readonly LoopNotice[] }>(
    (carry, start) => {
      const end = Math.min(frames, start + block);
      const step = unwrap(
        renderLoopBlock(carry.state, left.subarray(start, end), right.subarray(start, end)),
      );
      return { state: step.state, notices: [...carry.notices, ...step.notices] };
    },
    { state, notices: [] },
  );
  return { ...done, left, right };
};

/** A slice of samples as a plain list, for exact comparison. */
const slice = (samples: Float32Array, from: number, to: number): readonly number[] =>
  Array.from(samples.subarray(from, to));

/** Whether every sample of a slice is exactly silence. */
const silent = (samples: Float32Array, from: number, to: number): boolean =>
  samples.subarray(from, to).every((sample) => sample === 0);

describe('the loop plan', () => {
  it('holds the clips the scenes assign, eight tracks, and the project mixer as a seed', () => {
    const plan = planOf();
    expect(plan.tracks).toHaveLength(8);
    expect(plan.tracks[0]?.clips.map((clip) => clip.clip)).toEqual(['lead-a', 'lead-b', 'held']);
    expect(plan.tracks[1]?.clips.map((clip) => clip.clip)).toEqual(['bass']);
    expect(plan.tracks[7]?.clips.map((clip) => clip.clip)).toEqual(['drums']);
    expect(plan.scenes[1]).toEqual([
      O.some(id('lead-b')),
      O.none,
      O.none,
      O.none,
      O.none,
      O.none,
      O.none,
      O.some(id('drums')),
    ]);
    expect(plan.initialMixer).toEqual(Array.from({ length: 8 }, () => 'on'));
    expect(plan.tracks[0]?.clips[0]?.barEvents.map((events) => events.length)).toEqual([1, 1]);
  });

  it('survives structured clone and renders the same samples', () => {
    /** The fixture scene played from a stated plan. */
    const played = (plan: LoopPlan): Float32Array =>
      render(
        commands(unwrap(createLoopEngine(plan, assets())), [
          { kind: 'launch-scene', scene: 0 },
          { kind: 'play' },
        ]),
        9000,
      ).left;
    expect(slice(played(structuredClone(planOf())), 0, 9000)).toEqual(slice(played(planOf()), 0, 9000));
  });

  it('refuses a sounding kit nobody supplied, an invalid block, and another rate', () => {
    expect(createLoopEngine(planOf({ ...defaults(), kit: 'acoustic' }), assets())).toEqual(
      E.left({ kind: 'drum-kit-not-supplied', kit: 'acoustic' }),
    );
    expect(renderLoopBlock(engineOf(), new Float32Array(3), new Float32Array(4))).toEqual(
      E.left({ kind: 'invalid-block', leftFrames: 3, rightFrames: 4 }),
    );
    expect(replaceLoopPlan(engineOf(), planOf(defaults(), 11025))).toEqual(
      E.left({ kind: 'sample-rate-mismatch', engineRate: 8000, planRate: 11025 }),
    );
    expect(
      loopEngineCommand(engineOf(), { kind: 'launch-clip', track: track(0), clip: id('unplaced') }),
    ).toEqual(E.left({ kind: 'clip-not-launchable', track: track(0), clip: id('unplaced') }));
  });
});

describe('bar-quantized launching', () => {
  it('is silent stopped and silent playing nothing, the bars still passing', () => {
    const stopped = render(engineOf(), 1000);
    expect(silent(stopped.left, 0, 1000)).toBe(true);
    expect(loopPosition(stopped.state).bar).toBe(0);
    const playing = render(command(engineOf(), { kind: 'play' }), 20000);
    expect(silent(playing.left, 0, 20000)).toBe(true);
    expect(loopPosition(playing.state).bar).toBe(2);
    expect(playing.notices).toEqual([
      { kind: 'bar-entered', bar: 0 },
      { kind: 'bar-entered', bar: 1 },
      { kind: 'bar-entered', bar: 2 },
    ]);
  });

  it('lands a launch on the exact boundary sample at an awkward tempo', () => {
    const fixture = { ...defaults(), tempo: 137 };
    const boundary = tickToSample(1920, unwrap(parseTempo(137)), rateOf(11025));
    const before = render(command(engineOf(fixture, 11025), { kind: 'play' }), 1000, 127);
    const queued = command(before.state, { kind: 'launch-clip', track: track(0), clip: id('lead-b') });
    const after = render(queued, boundary - 1000 + 4000, 127);
    expect(silent(after.left, 0, boundary - 1000)).toBe(true);
    expect(peak(after.left.subarray(boundary - 1000, boundary - 1000 + 4000))).toBeGreaterThan(0);
    // The clip from the boundary is the clip from bar zero, sample for
    // sample: the launch tore nothing and started nothing early.
    const reference = render(
      commands(engineOf(fixture, 11025), [
        { kind: 'launch-clip', track: track(0), clip: id('lead-b') },
        { kind: 'play' },
      ]),
      4000,
      127,
    );
    expect(slice(after.left, boundary - 1000, boundary - 1000 + 4000)).toEqual(
      slice(reference.left, 0, 4000),
    );
  });

  it('sounds the same whatever moment of the bar a launch was queued at', () => {
    /** The performance queued at a stated sample, in stated blocks. */
    const queuedAt = (moment: number, block: number): Float32Array => {
      const before = render(command(engineOf(), { kind: 'play' }), moment, block);
      const after = render(
        command(before.state, { kind: 'launch-scene', scene: 0 }),
        20000 - moment,
        block,
      );
      const whole = new Float32Array(20000);
      whole.set(before.left, 0);
      whole.set(after.left, moment);
      return whole;
    };
    expect(slice(queuedAt(10, 128), 0, 20000)).toEqual(slice(queuedAt(7999, 1000), 0, 20000));
    expect(slice(queuedAt(8000, 128), 0, 20000)).toEqual(slice(queuedAt(10, 128), 0, 20000));
  });

  it('loops a clip at its own length from its launch bar', () => {
    const played = render(
      commands(engineOf(), [{ kind: 'launch-clip', track: track(0), clip: id('lead-a') }, { kind: 'play' }]),
      32000,
    );
    expect(slice(played.left, 16000, 24000)).toEqual(slice(played.left, 0, 8000));
    expect(slice(played.left, 8000, 16000)).not.toEqual(slice(played.left, 0, 8000));
    expect(loopPosition(played.state).tracks[0]?.playing).toEqual(
      O.some({ clip: id('lead-a'), bars: 2, startedBar: 0, phaseBar: 0 }),
    );
  });

  it('switches a scene atomically, the empty slot stopping its track', () => {
    const playing = render(
      commands(engineOf(), [{ kind: 'launch-scene', scene: 0 }, { kind: 'play' }]),
      9000,
    );
    const queued = command(playing.state, { kind: 'launch-scene', scene: 1 });
    expect(loopPosition(queued).tracks[1]?.queued).toEqual(O.some({ kind: 'stop' }));
    const upTo = render(queued, 7000);
    // Standing on the boundary, nothing has switched: it is not yet
    // rendered, and a command now would still land on it.
    expect(O.isSome(loopPosition(upTo.state).tracks[1]?.playing ?? O.none)).toBe(true);
    const entered = render(upTo.state, 1);
    const position = loopPosition(entered.state);
    expect(position.bar).toBe(2);
    expect(position.tracks[0]?.playing).toEqual(
      O.some({ clip: id('lead-b'), bars: 1, startedBar: 2, phaseBar: 0 }),
    );
    expect(position.tracks[1]?.playing).toEqual(O.none);
    expect(O.isSome(position.tracks[7]?.playing ?? O.none)).toBe(true);
    expect(position.tracks.every((entry) => O.isNone(entry.queued))).toBe(true);
  });

  it('swings a clip as the arrangement swings it, inside its bar', () => {
    const played = render(
      commands(engineOf({ ...defaults(), swing: 100 }), [
        { kind: 'launch-clip', track: track(0), clip: id('lead-b') },
        { kind: 'play' },
      ]),
      8000,
    );
    // The odd sixteenth at tick 1800 stands forty ticks late: sample
    // 7667 here, not 7500, and still inside the bar it was written in.
    expect(silent(played.left, 7100, 7667)).toBe(true);
    expect(peak(played.left.subarray(7667, 8000))).toBeGreaterThan(0);
  });

  it('ramps a mute in the same samples at any block size', () => {
    /** A held note muted at a stated sample, in stated blocks. */
    const mutedAt = (block: number): Float32Array => {
      const playing = render(
        commands(engineOf(defaults(), 48000), [
          { kind: 'launch-clip', track: track(0), clip: id('held') },
          { kind: 'play' },
        ]),
        5000,
        block,
      );
      return render(
        command(playing.state, { kind: 'set-track-state', track: track(0), state: 'muted' }),
        2000,
        block,
      ).left;
    };
    expect(slice(mutedAt(1), 0, 2000)).toEqual(slice(mutedAt(999), 0, 2000));
    expect(silent(mutedAt(128), 300, 2000)).toBe(true);
  });

  it('states the position a screen draws and interpolates from', () => {
    const playing = render(
      commands(engineOf(), [{ kind: 'launch-scene', scene: 0 }, { kind: 'play' }]),
      10000,
    );
    const position = loopPosition(playing.state);
    expect(position.kind).toBe('playing');
    expect(position.sample).toBe(10000);
    expect(position.barStartSample).toBe(8000);
    expect(position.nextBarSample).toBe(16000);
    expect(position.barTicks).toBe(1920);
    expect(position.tickInBar).toBeCloseTo(480, 6);
    expect(position.pendingPlan).toEqual({ kind: 'none' });
    expect(position.tracks[0]?.playing).toEqual(
      O.some({ clip: id('lead-a'), bars: 2, startedBar: 0, phaseBar: 1 }),
    );
  });
});

describe('voices at a switch', () => {
  it('releases a held chip note at the boundary instead of cutting or ringing it', () => {
    const playing = render(
      commands(engineOf(), [{ kind: 'launch-clip', track: track(0), clip: id('held') }, { kind: 'play' }]),
      1000,
    );
    const stopped = render(command(playing.state, { kind: 'stop-track', track: track(0) }), 15000);
    expect(peak(stopped.left.subarray(6000, 7000))).toBeGreaterThan(0);
    // The boundary stands 7000 frames into this span. The note fades
    // over the kernel's three milliseconds - 24 samples here - and a
    // dry track is silent after it, not ringing into the next clip.
    expect(silent(stopped.left, 7100, 15000)).toBe(true);
  });

  it('lets a drum hit and the effect tails ring past a stop', () => {
    const drums = render(
      commands(engineOf(), [{ kind: 'launch-clip', track: track(7), clip: id('drums') }, { kind: 'play' }]),
      1000,
    );
    const stopped = render(command(drums.state, { kind: 'stop-track', track: track(7) }), 15000);
    // The crash started inside the bar and rings out past the
    // boundary, as a placement already decided a drum hit does.
    expect(peak(stopped.left.subarray(7100, 9000))).toBeGreaterThan(0);

    const wet = { ...defaults(), sends: 60 };
    const held = render(
      commands(engineOf(wet), [{ kind: 'launch-clip', track: track(0), clip: id('held') }, { kind: 'play' }]),
      1000,
    );
    const tail = render(command(held.state, { kind: 'stop-track', track: track(0) }), 15000);
    expect(peak(tail.left.subarray(8000, 14000))).toBeGreaterThan(0);
  });

  it('mutes and solos as a ramped gain stage, the clip playing on underneath', () => {
    const playing = render(
      commands(engineOf(), [{ kind: 'launch-clip', track: track(0), clip: id('held') }, { kind: 'play' }]),
      4000,
    );
    const muted = render(
      command(playing.state, { kind: 'set-track-state', track: track(0), state: 'muted' }),
      4000,
    );
    // Immediate, not quantized: silent after the five-millisecond ramp,
    // in the same bar, and the clip still playing.
    expect(silent(muted.left, 200, 4000)).toBe(true);
    expect(O.isSome(loopPosition(muted.state).tracks[0]?.playing ?? O.none)).toBe(true);
    const back = render(
      command(muted.state, { kind: 'set-track-state', track: track(0), state: 'on' }),
      4000,
    );
    expect(peak(back.left.subarray(200, 4000))).toBeGreaterThan(0);
    const soloed = render(
      command(back.state, { kind: 'set-track-state', track: track(1), state: 'solo' }),
      4000,
    );
    expect(silent(soloed.left, 200, 4000)).toBe(true);
  });
});

describe('transport and edits', () => {
  it('freezes on pause, sample for sample, and arms the band on stop', () => {
    /** The engine at the start of this case. */
    const start = (): LoopEngineState =>
      commands(engineOf(), [{ kind: 'launch-scene', scene: 0 }, { kind: 'play' }]);
    const whole = render(start(), 20000);
    const first = render(start(), 9000);
    const paused = render(command(first.state, { kind: 'pause' }), 5000);
    expect(silent(paused.left, 0, 5000)).toBe(true);
    const rest = render(command(paused.state, { kind: 'play' }), 11000);
    expect(slice(rest.left, 0, 11000)).toEqual(slice(whole.left, 9000, 20000));

    const stopped = command(whole.state, { kind: 'stop' });
    expect(loopPosition(stopped).kind).toBe('stopped');
    expect(loopPosition(stopped).tracks[0]?.queued).toEqual(
      O.some({ kind: 'launch', clip: id('lead-a'), bars: 2 }),
    );
    const again = render(command(stopped, { kind: 'play' }), 20000);
    expect(slice(again.left, 0, 20000)).toEqual(slice(whole.left, 0, 20000));
  });

  it('lands an edit on the next bar, never inside the bar it arrived in', () => {
    /** The engine at the start of this case. */
    const start = (): LoopEngineState =>
      commands(engineOf(), [{ kind: 'launch-clip', track: track(0), clip: id('lead-b') }, { kind: 'play' }]);
    const whole = render(start(), 20000);
    const first = render(start(), 4000);
    const waiting = unwrap(replaceLoopPlan(first.state, planOf({ ...defaults(), leadBPitch: 72 })));
    expect(loopPosition(waiting).pendingPlan).toEqual({ kind: 'waiting' });
    const rest = render(waiting, 16000);
    expect(slice(rest.left, 0, 4000)).toEqual(slice(whole.left, 4000, 8000));
    expect(slice(rest.left, 4000, 12000)).not.toEqual(slice(whole.left, 8000, 16000));
    expect(rest.notices).toContainEqual({ kind: 'plan-applied' });
    expect(loopPosition(rest.state).pendingPlan).toEqual({ kind: 'none' });
  });

  it('stops a clip an edit removed, and re-anchors a tempo change on its boundary', () => {
    const held = render(
      commands(engineOf(), [{ kind: 'launch-clip', track: track(0), clip: id('held') }, { kind: 'play' }]),
      4000,
    );
    const gone = render(
      unwrap(replaceLoopPlan(held.state, planOf({ ...defaults(), heldInScenes: 'gone' }))),
      12000,
    );
    expect(loopPosition(gone.state).tracks[0]?.playing).toEqual(O.none);
    expect(silent(gone.left, 4100, 12000)).toBe(true);

    const playing = render(command(engineOf(), { kind: 'play' }), 4000);
    const slower = render(unwrap(replaceLoopPlan(playing.state, planOf({ ...defaults(), tempo: 120 }))), 4001);
    // The boundary the edit landed on is the old tempo's sample; the
    // bar after it is the new tempo's length, from that sample.
    expect(loopPosition(slower.state).barStartSample).toBe(8000);
    expect(loopPosition(slower.state).nextBarSample).toBe(24000);
  });

  it('applies an edit at once while stopped, the armed clips judged against it', () => {
    const armed = command(engineOf(), { kind: 'launch-clip', track: track(0), clip: id('held') });
    const edited = unwrap(replaceLoopPlan(armed, planOf({ ...defaults(), heldInScenes: 'gone' })));
    expect(loopPosition(edited).pendingPlan).toEqual({ kind: 'none' });
    expect(loopPosition(edited).tracks[0]?.queued).toEqual(O.none);
  });
});

/**
 * One scripted performance at a stated block size: a scene, a launch
 * and a mute at moments no quantum divides, a stop of everything, and
 * the thin scene. Commands stand at stated samples, so the block size
 * is the only thing that differs between runs.
 */
const perform = (block: number): Float32Array => {
  const total = 34000;
  const whole = new Float32Array(total);
  const script: readonly {
    readonly at: number;
    readonly asked: readonly LoopEngineCommand[];
  }[] = [
    { at: 0, asked: [{ kind: 'launch-scene', scene: 0 }, { kind: 'play' }] },
    { at: 9001, asked: [{ kind: 'launch-clip', track: track(0), clip: id('held') }] },
    { at: 17333, asked: [{ kind: 'set-track-state', track: track(7), state: 'muted' }] },
    { at: 21007, asked: [{ kind: 'stop-all' }] },
    {
      at: 25555,
      asked: [
        { kind: 'set-track-state', track: track(7), state: 'on' },
        { kind: 'launch-scene', scene: 1 },
      ],
    },
  ];
  const done = script.reduce(
    (carry, step) => {
      const span = render(carry.state, step.at - carry.at, block);
      whole.set(span.left, carry.at);
      return { state: commands(span.state, step.asked), at: step.at };
    },
    { state: engineOf(), at: 0 },
  );
  whole.set(render(done.state, total - done.at, block).left, done.at);
  return whole;
};

describe('a scripted performance', () => {
  it('is the same samples at any block size, bounded and finite', () => {
    const reference = perform(128);
    [127, 129, 1000, 65536].forEach((block) => {
      expect(slice(perform(block), 0, 34000)).toEqual(slice(reference, 0, 34000));
    });
    expect(reference.every((sample) => Number.isFinite(sample) && Math.abs(sample) <= 1)).toBe(true);
    expect(peak(reference)).toBeGreaterThan(0);
  });

  it('is the same samples one frame at a time', () => {
    expect(slice(perform(1), 0, 34000)).toEqual(slice(perform(128), 0, 34000));
  });
});

/** One generated engine step: an action and numbers to resolve it with. */
type Step = { readonly action: number; readonly first: number; readonly second: number };

/** What a stateful engine run carries, and what its generator reached. */
type Run = {
  readonly state: LoopEngineState;
  readonly boundaries: number;
  readonly edits: number;
  readonly refusals: number;
};

/**
 * One generated step over the engine, judged where it stands: a
 * command other than stop never moves what plays, a render that
 * entered no bar never moves what plays either, samples stay finite
 * and bounded, and a playing engine always stands inside a bar with a
 * next boundary ahead of it.
 */
const stepRun = (run: Run, step: Step): Run => {
  const before = loopPosition(run.state);
  const playing = before.tracks.map((entry) => entry.playing);
  /** Judges a state inside its bar, and returns it. */
  const judged = (state: LoopEngineState): LoopEngineState => {
    const position = loopPosition(state);
    expect(position.tracks).toHaveLength(8);
    if (position.kind === 'playing') {
      expect(position.sample).toBeGreaterThanOrEqual(position.barStartSample);
      expect(position.sample).toBeLessThanOrEqual(position.nextBarSample);
      expect(position.nextBarSample).toBeGreaterThan(position.barStartSample);
    }
    return state;
  };
  switch (step.action % 12) {
    case 0:
    case 1:
    case 2: {
      const done = render(run.state, 1 + ((step.first * 977) % 17000), 1 + (step.second % 700));
      expect(done.left.every((sample) => Number.isFinite(sample) && Math.abs(sample) <= 1)).toBe(true);
      const entered = done.notices.filter((notice) => notice.kind === 'bar-entered').length;
      if (entered === 0) {
        expect(loopPosition(done.state).tracks.map((entry) => entry.playing)).toEqual(playing);
      }
      return { ...run, state: judged(done.state), boundaries: run.boundaries + entered };
    }
    case 3: {
      const plans = [
        planOf(),
        planOf({ ...defaults(), tempo: 200, leadBPitch: 72 }),
        planOf({ ...defaults(), heldInScenes: 'gone' }),
      ];
      const done = replaceLoopPlan(run.state, plans[step.second % 3] ?? planOf());
      return E.isLeft(done)
        ? { ...run, refusals: run.refusals + 1 }
        : { ...run, state: judged(done.right), edits: run.edits + 1 };
    }
    case 4:
      return { ...run, state: judged(command(run.state, { kind: 'stop' })) };
    default: {
      const index = [0, 1, 7, 3][step.first % 4] ?? 0;
      const clips = ['lead-a', 'lead-b', 'held', 'bass', 'drums'];
      const asked: LoopEngineCommand =
        step.action % 12 === 5
          ? { kind: 'play' }
          : step.action % 12 === 6
            ? { kind: 'pause' }
            : step.action % 12 === 7
              ? { kind: 'launch-scene', scene: step.second % 4 }
              : step.action % 12 === 8
                ? { kind: 'stop-all' }
                : step.action % 12 === 9
                  ? { kind: 'stop-track', track: track(index) }
                  : step.action % 12 === 10
                    ? {
                        kind: 'set-track-state',
                        track: track(index),
                        state: (['on', 'muted', 'solo'] as const)[step.second % 3] ?? 'on',
                      }
                    : {
                        kind: 'launch-clip',
                        track: track(index),
                        clip: id(clips[step.second % clips.length] ?? 'lead-a'),
                      };
      const done = loopEngineCommand(run.state, asked);
      if (E.isLeft(done)) {
        return { ...run, refusals: run.refusals + 1 };
      }
      expect(loopPosition(done.right).tracks.map((entry) => entry.playing)).toEqual(playing);
      return { ...run, state: judged(done.right) };
    }
  }
};

describe('the loop engine, stateful', () => {
  it(
    'never tears a bar under generated interleavings of transport, launches, and edits',
    async () => {
      const seen = { boundaries: 0, edits: 0, refusals: 0 };
      await fc.assert(
        fc.property(
          fc.array(
            fc.record({
              action: fc.integer({ min: 0, max: 23 }),
              first: fc.integer({ min: 0, max: 63 }),
              second: fc.integer({ min: 0, max: 63 }),
            }),
            { minLength: 20, maxLength: 40 },
          ),
          (steps) => {
            const run = steps.reduce(stepRun, {
              state: command(engineOf(), { kind: 'play' }),
              boundaries: 0,
              edits: 0,
              refusals: 0,
            });
            seen.boundaries += run.boundaries;
            seen.edits += run.edits;
            seen.refusals += run.refusals;
          },
        ),
        { seed: 20261220, numRuns: 80 },
      );
      expect(seen.boundaries).toBeGreaterThan(100);
      expect(seen.edits).toBeGreaterThan(0);
      expect(seen.refusals).toBeGreaterThan(0);
    },
    30_000,
  );
});
