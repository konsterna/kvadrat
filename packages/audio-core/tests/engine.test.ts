import { parsePitch, parseTick, parseVelocity } from '@kvadrat/domain/primitives';
import type { Project, ProjectData } from '@kvadrat/domain/project';
import * as fc from 'fast-check';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import { DEFAULT_DSP_CHARACTER, DEFAULT_SEED } from '../src/dsp-options.ts';
import { electronicKit, renderElectronicDrum } from '../src/drums.ts';
import type { EngineAssets, EngineNotice, EngineState } from '../src/engine.ts';
import {
  createEngine,
  engineCommand,
  engineTick,
  renderEngineBlock,
  replacePlan,
  setEngineAssets,
} from '../src/engine.ts';
import type { PlanOptions, RenderPlan } from '../src/plan.ts';
import { compilePlan, defaultPlanOptions } from '../src/plan.ts';
import { defaultRenderOptions, renderChipNote, renderProject } from '../src/render.ts';
import { parsePlanRevision } from '../src/protocol.ts';
import { loopRange } from '../src/transport.ts';
import { fixtureDefaults, peak, rateOf, songOf, squarePreset, unwrap } from './audio-fixtures.ts';
import { denseSong, hashSamples, noiseSong, sampledKit, sampledSong } from './engine-fixtures.ts';

/** The rate most checks run at. */
const RATE = rateOf(48000);

/** The assets a shell supplies once: recipes built, no samples. */
const electronicOnly: EngineAssets = { acoustic: O.none, electronic: O.some(electronicKit()) };

/** A tick fixture. */
const tick = (value: number) => unwrap(parseTick(value));

/** A plan for a song, with stated options over the defaults. */
const planOf = (project: Project, over: Partial<PlanOptions> = {}): RenderPlan =>
  unwrap(compilePlan(project, { ...defaultPlanOptions(RATE), ...over }));

/** An engine already playing a song from the start. */
const playing = (
  project: Project,
  over: Partial<PlanOptions> = {},
  assets: EngineAssets = electronicOnly,
): EngineState =>
  unwrap(engineCommand(unwrap(createEngine(planOf(project, over), assets)), { kind: 'play' }));

/** What running an engine for a stated number of frames gives. */
type Run = {
  readonly state: EngineState;
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly notices: readonly EngineNotice[];
};

/**
 * Runs an engine in blocks of one size into fresh buffers, the way a
 * worklet drives it a quantum at a time and the offline render drives
 * it in larger blocks.
 */
const runBlocks = (initial: EngineState, frames: number, block: number): Run => {
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  const blocks = Math.ceil(frames / block);
  const done = Array.from({ length: blocks }, (_, index) => index * block).reduce<{
    readonly state: EngineState;
    readonly notices: readonly EngineNotice[];
  }>(
    (carry, at) => {
      const stepped = unwrap(
        renderEngineBlock(
          carry.state,
          left.subarray(at, Math.min(frames, at + block)),
          right.subarray(at, Math.min(frames, at + block)),
        ),
      );
      return { state: stepped.state, notices: [...carry.notices, ...stepped.notices] };
    },
    { state: initial, notices: [] },
  );
  return { ...done, left, right };
};

/** The first index two buffers differ at, or -1 when they are identical. */
const firstDifference = (a: Float32Array, b: Float32Array): number =>
  a.length !== b.length ? Math.min(a.length, b.length) : a.findIndex((sample, i) => sample !== b[i]);

/** A dry one-bar song at 120 BPM: one tick is exactly 50 samples. */
const drySong = (notes: readonly { start: number; duration: number; pitch: number; velocity: number }[]) =>
  songOf({ ...fixtureDefaults(), notes: [...notes] });

/** Edits one track's mixer state in a fixture. */
const stateOf =
  (index: number, state: 'on' | 'muted' | 'solo') =>
  (data: ProjectData): ProjectData => ({
    ...data,
    tracks: data.tracks.map((track, at) =>
      at === index ? { ...track, mixer: { ...track.mixer, state } } : track,
    ),
  });

describe('the auditioned sound, pinned before the block refactor', () => {
  // Hashes captured from the whole-buffer renderer on 2026-12-20,
  // before any block code existed, over the exact float bits. The
  // block kernel is allowed to change how a render is driven, never
  // what it sounds like; a changed hash here is a sound change and is
  // reviewed as one, with the reason written beside the new value.
  it('renders the dense, noise, and sampled songs bit for bit as before', () => {
    const dense = unwrap(renderProject(denseSong(), defaultRenderOptions(RATE)));
    expect([dense.left.length, hashSamples(dense.left), hashSamples(dense.right)]).toEqual([
      264175,
      '028f5d95',
      'd1dee95f',
    ]);
    const noise = unwrap(renderProject(noiseSong(), defaultRenderOptions(RATE)));
    expect([noise.left.length, hashSamples(noise.left), hashSamples(noise.right)]).toEqual([
      172291,
      '667e299f',
      'fc7c44c9',
    ]);
    const sampled = unwrap(
      renderProject(sampledSong(), {
        ...defaultRenderOptions(RATE),
        kits: { acoustic: O.some(sampledKit()), electronic: O.none },
      }),
    );
    expect([sampled.left.length, hashSamples(sampled.left), hashSamples(sampled.right)]).toEqual([
      180088,
      'd773c87b',
      'fa7b623b',
    ]);
    expect(
      hashSamples(
        renderChipNote({
          preset: squarePreset(),
          pitch: unwrap(parsePitch(69)),
          velocity: unwrap(parseVelocity(127)),
          durationSamples: 24000,
          sampleRate: RATE,
          character: DEFAULT_DSP_CHARACTER,
          seed: DEFAULT_SEED,
        }),
      ),
    ).toBe('5c512cd4');
    expect(
      hashSamples(renderElectronicDrum('crash', unwrap(parseVelocity(127)), RATE, DEFAULT_SEED)),
    ).toBe('37fbabf2');
  });
});

describe('block rendering is the offline rendering', () => {
  // One test per size, so no unit test needs the timeout only
  // property and fuzz checks carry.
  [128, 127, 1000, 4096, 65536].forEach((block) => {
    it(`is sample-exact in blocks of ${String(block)} frames`, () => {
      const project = denseSong();
      const offline = unwrap(renderProject(project, defaultRenderOptions(RATE)));
      const run = runBlocks(playing(project), offline.left.length, block);
      expect(firstDifference(run.left, offline.left)).toBe(-1);
      expect(firstDifference(run.right, offline.right)).toBe(-1);
    });
  });

  it('is sample-exact in one block the whole song long', () => {
    const project = denseSong();
    const offline = unwrap(renderProject(project, defaultRenderOptions(RATE)));
    const run = runBlocks(playing(project), offline.left.length, offline.left.length);
    expect(hashSamples(run.left)).toBe(hashSamples(offline.left));
    expect(hashSamples(run.right)).toBe(hashSamples(offline.right));
  });

  it('is sample-exact for noise voices and for a resampled stereo kit', () => {
    const noise = unwrap(renderProject(noiseSong(), defaultRenderOptions(RATE)));
    const noiseRun = runBlocks(playing(noiseSong()), noise.left.length, 128);
    expect(hashSamples(noiseRun.left)).toBe(hashSamples(noise.left));
    expect(hashSamples(noiseRun.right)).toBe(hashSamples(noise.right));
    const assets: EngineAssets = { acoustic: O.some(sampledKit()), electronic: O.none };
    const sampled = unwrap(
      renderProject(sampledSong(), { ...defaultRenderOptions(RATE), kits: assets }),
    );
    const sampledRun = runBlocks(playing(sampledSong(), {}, assets), sampled.left.length, 129);
    expect(firstDifference(sampledRun.left, sampled.left)).toBe(-1);
    expect(firstDifference(sampledRun.right, sampled.right)).toBe(-1);
  });

  it('is sample-exact at a generated block size and tempo', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5000 }),
        fc.integer({ min: 40, max: 240 }),
        fc.integer({ min: 0, max: 100 }),
        (block, tempo, swing) => {
          const project = songOf({
            ...fixtureDefaults(),
            tempo,
            swing,
            notes: [
              { start: 0, duration: 960, pitch: 69, velocity: 127 },
              { start: 120, duration: 480, pitch: 76, velocity: 110 },
              { start: 140, duration: 480, pitch: 81, velocity: 127 },
            ],
            hits: [
              ['kick', 0, 127],
              ['snare', 480, 127],
            ],
          });
          const options = { sampleRate: rateOf(8000), tail: { kind: 'none' } as const };
          const offline = unwrap(
            renderProject(project, { ...defaultRenderOptions(rateOf(8000)), tail: { kind: 'none' } }),
          );
          const run = runBlocks(playing(project, options), offline.left.length, block);
          expect(hashSamples(run.left)).toBe(hashSamples(offline.left));
          expect(hashSamples(run.right)).toBe(hashSamples(offline.right));
        },
      ),
      { seed: 20261220, numRuns: 25 },
    );
  }, 30_000);

  it('refuses a block whose channels disagree or that has no frames', () => {
    const engine = playing(drySong([]));
    expect(renderEngineBlock(engine, new Float32Array(128), new Float32Array(64))).toEqual(
      E.left({ kind: 'invalid-block', leftFrames: 128, rightFrames: 64 }),
    );
    expect(E.isLeft(renderEngineBlock(engine, new Float32Array(0), new Float32Array(0)))).toBe(true);
  });

  it('refuses a sounding kit nobody supplied, at creation and at replacement', () => {
    expect(createEngine(planOf(sampledSong()), electronicOnly)).toEqual(
      E.left({ kind: 'drum-kit-not-supplied', kit: 'acoustic' }),
    );
    const engine = playing(drySong([{ start: 0, duration: 480, pitch: 69, velocity: 127 }]));
    expect(replacePlan(engine, planOf(sampledSong()))).toEqual(
      E.left({ kind: 'drum-kit-not-supplied', kit: 'acoustic' }),
    );
  });

  it('keeps mute and solo in the plan, so no driver re-decides them', () => {
    /** One note and one hit, under a stated mixer edit. */
    const song = (edit: (data: ProjectData) => ProjectData) =>
      songOf({
        ...fixtureDefaults(),
        notes: [{ start: 0, duration: 480, pitch: 69, velocity: 127 }],
        hits: [['kick', 0, 127]],
        edit,
      });
    expect(planOf(song(stateOf(0, 'muted'))).events.map((event) => event.kind)).toEqual(['drum']);
    expect(planOf(song(stateOf(0, 'solo'))).events.map((event) => event.kind)).toEqual(['chip']);
    expect(planOf(song((data) => data)).events).toHaveLength(2);
  });

  it('survives structured clone, which is how a plan reaches a worklet', () => {
    const plan = planOf(denseSong());
    const cloned = structuredClone(plan);
    const offline = unwrap(renderProject(denseSong(), defaultRenderOptions(RATE)));
    const engine = unwrap(
      engineCommand(unwrap(createEngine(cloned, electronicOnly)), { kind: 'play' }),
    );
    expect(hashSamples(runBlocks(engine, 60000, 128).left)).toBe(
      hashSamples(offline.left.subarray(0, 60000)),
    );
  });
});

describe('transport over the engine', () => {
  it('outputs silence while stopped, and pause freezes the exact sample', () => {
    const project = denseSong();
    const stopped = unwrap(createEngine(planOf(project), electronicOnly));
    expect(peak(runBlocks(stopped, 4096, 128).left)).toBe(0);
    const whole = runBlocks(playing(project), 60000, 128);
    const first = runBlocks(playing(project), 20000, 128);
    const paused = runBlocks(unwrap(engineCommand(first.state, { kind: 'pause' })), 5000, 128);
    expect(peak(paused.left)).toBe(0);
    const rest = runBlocks(unwrap(engineCommand(paused.state, { kind: 'play' })), 40000, 128);
    // Voices, effect lines, and the limiter were frozen, not rebuilt:
    // the resumed render is the uninterrupted one, sample for sample.
    expect(hashSamples(first.left)).toBe(hashSamples(whole.left.subarray(0, 20000)));
    expect(firstDifference(rest.left, whole.left.subarray(20000))).toBe(-1);
    expect(firstDifference(rest.right, whole.right.subarray(20000))).toBe(-1);
  });

  it('ends at the song plus its stated tail, stops at the cue, and says so once', () => {
    const project = drySong([{ start: 0, duration: 480, pitch: 69, velocity: 127 }]);
    const run = runBlocks(playing(project, { tail: { kind: 'none' } }), 96000 + 4096, 128);
    expect(run.notices.filter((notice) => notice.kind === 'ended')).toHaveLength(1);
    expect(run.state.transport).toEqual({ kind: 'stopped', cue: 0, loop: { kind: 'off' } });
    expect(peak(run.left.subarray(96000))).toBe(0);
  });

  it('loops sample-accurately inside a block, cutting voices and keeping the range', () => {
    const project = drySong([
      { start: 0, duration: 240, pitch: 69, velocity: 127 },
      { start: 960, duration: 960, pitch: 76, velocity: 127 },
    ]);
    const engine = playing(project, { tail: { kind: 'none' } });
    const looped = unwrap(
      engineCommand(engine, {
        kind: 'set-loop',
        loop: unwrap(loopRange(tick(0), tick(1000), engine.plan)),
      }),
    );
    // 1000 ticks is 50000 samples, which no 128-frame quantum divides.
    const run = runBlocks(looped, 150000, 128);
    const offline = unwrap(
      renderProject(project, { ...defaultRenderOptions(RATE), tail: { kind: 'none' } }),
    );
    expect(firstDifference(run.left.subarray(0, 50000), offline.left.subarray(0, 50000))).toBe(-1);
    // Dry, so each pass is the same samples: the note ringing across
    // the loop end was cut there rather than carried into the next pass.
    expect(hashSamples(run.left.subarray(50000, 100000))).toBe(
      hashSamples(run.left.subarray(0, 50000)),
    );
    expect(hashSamples(run.left.subarray(100000, 150000))).toBe(
      hashSamples(run.left.subarray(0, 50000)),
    );
    expect(run.notices.filter((notice) => notice.kind === 'looped').length).toBeGreaterThanOrEqual(2);
    expect(run.state.transport.kind).toBe('playing');
  });

  it('does not loop from past the range: playback runs on to the end', () => {
    const project = drySong([{ start: 1200, duration: 240, pitch: 69, velocity: 127 }]);
    const engine = playing(project, { tail: { kind: 'none' } });
    const sought = unwrap(
      engineCommand(
        unwrap(
          engineCommand(engine, {
            kind: 'set-loop',
            loop: unwrap(loopRange(tick(0), tick(960), engine.plan)),
          }),
        ),
        { kind: 'seek', tick: tick(960) },
      ),
    );
    const run = runBlocks(sought, 48000 + 1024, 128);
    expect(run.notices.some((notice) => notice.kind === 'ended')).toBe(true);
    expect(run.notices.some((notice) => notice.kind === 'looped')).toBe(false);
  });

  it('seeks without retriggering what started earlier, and sounds what starts there', () => {
    const long = drySong([
      { start: 0, duration: 1920, pitch: 45, velocity: 127 },
      { start: 960, duration: 480, pitch: 76, velocity: 127 },
    ]);
    const reference = drySong([{ start: 960, duration: 480, pitch: 76, velocity: 127 }]);
    /** An engine playing a song, sought to the second note. */
    const seekTo = (project: Project) =>
      unwrap(
        engineCommand(playing(project, { tail: { kind: 'none' } }), {
          kind: 'seek',
          tick: tick(960),
        }),
      );
    const run = runBlocks(seekTo(long), 30000, 128);
    const expected = runBlocks(seekTo(reference), 30000, 128);
    expect(peak(run.left)).toBeGreaterThan(0);
    expect(firstDifference(run.left, expected.left)).toBe(-1);
    expect(engineTick(run.state)).toBe(960 + 600);
  });

  it('stop clears voices and tails, so playing again is the render from the cue', () => {
    const project = denseSong();
    const first = runBlocks(playing(project), 30000, 128);
    const stopped = unwrap(engineCommand(first.state, { kind: 'stop' }));
    const again = runBlocks(unwrap(engineCommand(stopped, { kind: 'play' })), 30000, 128);
    expect(firstDifference(again.left, first.left)).toBe(-1);
  });
});

describe('replacing the project while playing', () => {
  it('applies at the next block boundary, lets sounding notes finish, and sounds new events', () => {
    const before = drySong([{ start: 0, duration: 1920, pitch: 45, velocity: 127 }]);
    const after = drySong([{ start: 480, duration: 480, pitch: 81, velocity: 127 }]);
    const first = runBlocks(playing(before, { tail: { kind: 'none' } }), 10000, 128);
    const pending = unwrap(replacePlan(first.state, planOf(after, { tail: { kind: 'none' } })));
    // Nothing has changed until a block is rendered: the boundary is
    // the block, not the message.
    expect(pending.plan).toBe(first.state.plan);
    expect(engineTick(pending)).toBe(engineTick(first.state));
    const rest = runBlocks(pending, 40000, 128);
    expect(rest.notices.filter((notice) => notice.kind === 'plan-applied')).toHaveLength(1);
    const uninterrupted = runBlocks(playing(before, { tail: { kind: 'none' } }), 50000, 128);
    // Until the new note starts at sample 24000, the old long note is
    // exactly what it would have been; from there the new song sounds.
    expect(
      firstDifference(rest.left.subarray(0, 14000), uninterrupted.left.subarray(10000, 24000)),
    ).toBe(-1);
    expect(firstDifference(rest.left.subarray(14000), uninterrupted.left.subarray(24000))).not.toBe(-1);
    expect(peak(rest.left.subarray(14000, 38000))).toBeGreaterThan(0);
  });

  it('does not retrigger events the new plan states behind the playhead', () => {
    const silent = drySong([]);
    const behind = drySong([{ start: 0, duration: 1920, pitch: 69, velocity: 127 }]);
    const first = runBlocks(playing(silent, { tail: { kind: 'none' } }), 10000, 128);
    const rest = runBlocks(
      unwrap(replacePlan(first.state, planOf(behind, { tail: { kind: 'none' } }))),
      20000,
      128,
    );
    expect(peak(rest.left)).toBe(0);
  });

  it('keeps the musical position when the tempo changes', () => {
    const fast = drySong([{ start: 0, duration: 1920, pitch: 69, velocity: 127 }]);
    const slow = songOf({
      ...fixtureDefaults(),
      tempo: 60,
      notes: [{ start: 960, duration: 480, pitch: 76, velocity: 127 }],
    });
    const first = runBlocks(playing(fast, { tail: { kind: 'none' } }), 24000, 128);
    expect(engineTick(first.state)).toBe(480);
    const next = runBlocks(
      unwrap(replacePlan(first.state, planOf(slow, { tail: { kind: 'none' } }))),
      128,
      128,
    );
    // 128 samples at 60 BPM is 1.28 ticks, from the same tick 480.
    expect(engineTick(next.state)).toBeCloseTo(481.28, 6);
    expect(next.state.plan.tempo).toBe(60);
  });

  it('stops plainly when the new song ends behind the playhead, and drops a stale loop', () => {
    const long = songOf({
      ...fixtureDefaults(),
      bars: 2,
      notes: [{ start: 0, duration: 3840, pitch: 69, velocity: 127 }],
    });
    const short = drySong([{ start: 0, duration: 480, pitch: 69, velocity: 127 }]);
    const engine = playing(long, { tail: { kind: 'none' } });
    const looped = unwrap(
      engineCommand(engine, {
        kind: 'set-loop',
        loop: unwrap(loopRange(tick(1920), tick(3840), engine.plan)),
      }),
    );
    const first = runBlocks(
      unwrap(engineCommand(looped, { kind: 'seek', tick: tick(3000) })),
      128,
      128,
    );
    const next = runBlocks(
      unwrap(replacePlan(first.state, planOf(short, { tail: { kind: 'none' } }))),
      1024,
      128,
    );
    expect(next.state.transport.kind).toBe('stopped');
    expect(next.state.transport.loop).toEqual({ kind: 'off' });
    expect(peak(next.left)).toBe(0);
  });

  it('a mute edit silences the events not yet started', () => {
    const before = drySong([{ start: 960, duration: 480, pitch: 69, velocity: 127 }]);
    const muted = songOf({
      ...fixtureDefaults(),
      notes: [{ start: 960, duration: 480, pitch: 69, velocity: 127 }],
      edit: stateOf(0, 'muted'),
    });
    const first = runBlocks(playing(before, { tail: { kind: 'none' } }), 10000, 128);
    const rest = runBlocks(
      unwrap(replacePlan(first.state, planOf(muted, { tail: { kind: 'none' } }))),
      60000,
      128,
    );
    expect(peak(rest.left)).toBe(0);
  });
});
describe('the protocol and the assets beside the plan', () => {
  it('states a plan revision only as a whole number from zero', () => {
    expect(parsePlanRevision(0)).toEqual(E.right(0));
    expect(parsePlanRevision(7)).toEqual(E.right(7));
    expect(parsePlanRevision(-1)).toEqual(
      E.left({ kind: 'invalid-plan-revision', value: -1 }),
    );
    expect(E.isLeft(parsePlanRevision(1.5))).toBe(true);
  });

  it('refuses a replacement compiled at another rate, by both rates', () => {
    const engine = playing(drySong([]));
    expect(replacePlan(engine, planOf(drySong([]), { sampleRate: rateOf(44100) }))).toEqual(
      E.left({ kind: 'sample-rate-mismatch', engineRate: 48000, planRate: 44100 }),
    );
  });

  it('takes the sampled kit when it arrives, and never loses a sounding one', () => {
    const engine = unwrap(createEngine(planOf(drySong([])), electronicOnly));
    const withKit = unwrap(
      setEngineAssets(engine, { acoustic: O.some(sampledKit()), electronic: O.some(electronicKit()) }),
    );
    expect(E.isRight(replacePlan(withKit, planOf(sampledSong())))).toBe(true);
    const sounding = runBlocks(
      unwrap(engineCommand(unwrap(replacePlan(withKit, planOf(sampledSong()))), { kind: 'play' })),
      128,
      128,
    ).state;
    expect(setEngineAssets(sounding, electronicOnly)).toEqual(
      E.left({ kind: 'drum-kit-not-supplied', kit: 'acoustic' }),
    );
  });
});
