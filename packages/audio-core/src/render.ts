import type { Preset } from '@kvadrat/domain/preset';
import type { Pitch, Velocity } from '@kvadrat/domain/primitives';
import type { Project } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import { pipe } from 'fp-ts/lib/function.js';
import * as O from 'fp-ts/lib/Option.js';

import type { DspCharacter, SampleRate, Seed } from './dsp-options.ts';
import { electronicKit } from './drums.ts';
import type { EngineAssets, EngineState } from './engine.ts';
import { createEngine, engineCommand, renderEngineBlock } from './engine.ts';
import { synthesizeChipVoice } from './kernel.ts';
import type { PlanOptions, RenderError } from './plan.ts';
import { compilePlan, defaultPlanOptions } from './plan.ts';

/**
 * Everything an offline render needs besides the project: the plan
 * options, and the drum kits by name. A kit is an option because the
 * sampled kit's decoded data is the shell's to supply; a project that
 * sounds a kit nobody supplied is refused by name rather than played
 * with a different kit quietly.
 */
export type RenderOptions = PlanOptions & { readonly kits: EngineAssets };

/**
 * The default render: the middle DSP character, the fixed seed, a
 * two-second tail for delays, reverb, and the last cymbal, the
 * synthesized electronic kit, and no acoustic kit until a shell
 * supplies its decoded samples.
 */
export const defaultRenderOptions = (sampleRate: SampleRate): RenderOptions => ({
  ...defaultPlanOptions(sampleRate),
  kits: { acoustic: O.none, electronic: O.some(electronicKit()) },
});

/**
 * A rendered song: stereo samples from -1 to 1 at the stated rate,
 * and where the song ends and the tail begins, in samples, so a
 * caller never re-derives the length it asked for.
 */
export type RenderedAudio = {
  readonly sampleRate: SampleRate;
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly songSamples: number;
  readonly tailSamples: number;
};

/**
 * One chip note to render on its own - audition, a preset preview, a
 * test - through exactly the voice the song render uses.
 */
export type ChipNoteInput = {
  readonly preset: Preset;
  readonly pitch: Pitch;
  readonly velocity: Velocity;
  readonly durationSamples: number;
  readonly sampleRate: SampleRate;
  readonly character: DspCharacter;
  readonly seed: Seed;
};

/**
 * Renders one chip note to mono samples from -1 to 1. The same voice
 * code as the song render, so an audition is what the song will do.
 */
export const renderChipNote = (input: ChipNoteInput): Float32Array =>
  synthesizeChipVoice(
    input.preset,
    input.pitch,
    input.velocity,
    input.durationSamples,
    input.sampleRate,
    input.character,
    input.seed,
  );

/**
 * The block an offline render drives the engine in, in frames. Any
 * size renders the same samples - the tests pin that from one frame
 * to the whole song - so this is only where the per-block bookkeeping
 * stops mattering offline, not a sound decision.
 */
const OFFLINE_BLOCK_FRAMES = 4096;

/**
 * Drives an engine from where it stands to the end of its buffers, a
 * block at a time into spans of those buffers. The engine was built
 * and started by this module, so a refusal here is a programmer bug.
 */
const renderInto = (engine: EngineState, left: Float32Array, right: Float32Array): void => {
  Array.from(
    { length: Math.ceil(left.length / OFFLINE_BLOCK_FRAMES) },
    (_, index) => index * OFFLINE_BLOCK_FRAMES,
  ).reduce((standing, at) => {
    const end = Math.min(left.length, at + OFFLINE_BLOCK_FRAMES);
    const stepped = renderEngineBlock(standing, left.subarray(at, end), right.subarray(at, end));
    if (E.isLeft(stepped)) {
      throw new Error(`An offline block was refused: ${JSON.stringify(stepped.left)}`);
    }
    return stepped.right.state;
  }, engine);
};

/**
 * Renders a whole project offline to stereo samples: the plan the
 * project compiles to, driven through the same engine and the same
 * block kernel playback runs, in larger blocks and without a clock.
 * There is no second renderer to drift - a WAV export is what playback
 * sounds like because it is the playback code, and the tests hold
 * every block size sample-identical, the auditioned sound from before
 * blocks existed included. Deterministic in project, rate, seed, and
 * character; bounded from -1 to 1 with no `NaN` for any valid
 * project; silence in, silence out. Refused, as data, only when a
 * sounding drum kit was not supplied or the tail is not a length.
 */
export const renderProject = (
  project: Project,
  options: RenderOptions,
): Either<RenderError, RenderedAudio> =>
  pipe(
    compilePlan(project, options),
    E.chain((plan) =>
      pipe(
        createEngine(plan, options.kits),
        E.map((engine): RenderedAudio => {
          const left = new Float32Array(plan.songSamples + plan.tailSamples);
          const right = new Float32Array(plan.songSamples + plan.tailSamples);
          const playing = engineCommand(engine, { kind: 'play' });
          if (E.isLeft(playing)) {
            throw new Error('A fresh engine refused to play');
          }
          renderInto(playing.right, left, right);
          return {
            sampleRate: options.sampleRate,
            left,
            right,
            songSamples: plan.songSamples,
            tailSamples: plan.tailSamples,
          };
        }),
      ),
    ),
  );
