import type { DrumSound } from '@kvadrat/domain/music';
import type { Velocity } from '@kvadrat/domain/primitives';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { SampleRate, Seed } from './dsp-options.js';
import { resampleLinear, synthesizeDrum } from './kernel.js';

/**
 * A pitched drum body: a sine whose frequency falls from `startHz` to
 * `endHz` with the stated time constant, under an exponential decay.
 * The kick, the toms, and the snare shell are this, tuned differently.
 */
export type DrumBody = {
  readonly startHz: number;
  readonly endHz: number;
  readonly pitchDecaySeconds: number;
  readonly decaySeconds: number;
  readonly level: number;
};

/**
 * A filtered noise component from the seeded LFSR: one-pole lowpass
 * or highpass at a cutoff, an exponential decay, an attack (the
 * shaker speaks late on purpose), and optional repeated bursts, which
 * is what makes a clap a clap rather than a snare without a shell.
 */
export type DrumNoise = {
  readonly filter: 'lowpass' | 'highpass';
  readonly cutoffHz: number;
  readonly decaySeconds: number;
  readonly attackSeconds: number;
  readonly level: number;
  readonly bursts: Option<{
    readonly count: number;
    readonly intervalSeconds: number;
    readonly burstDecaySeconds: number;
  }>;
};

/**
 * The metallic component of hats, crash, and ride: inharmonic square
 * partials (ratios of a base frequency, the drum-machine recipe)
 * through a highpass, under an exponential decay.
 */
export type DrumMetal = {
  readonly baseHz: number;
  readonly ratios: readonly number[];
  readonly highpassHz: number;
  readonly decaySeconds: number;
  readonly level: number;
};

/**
 * One synthesized drum sound as data: how long it rings, and which of
 * body, noise, and metal it is made of, plus a short click level for
 * the beater or stick. Recipes are data so a future kit editor tunes
 * numbers, not code. Levels are linear; a recipe's peak stays inside
 * -1 to 1 at full velocity.
 */
export type DrumRecipe = {
  readonly durationSeconds: number;
  readonly body: Option<DrumBody>;
  readonly noise: Option<DrumNoise>;
  readonly metal: Option<DrumMetal>;
  readonly clickLevel: number;
};

/**
 * Decoded sample data for one drum sound, mono or stereo. Reading
 * audio files is shell work and parsing their bytes is the pure WAV
 * decoder's; a kit receives samples and the rate they were recorded
 * at, and the renderer resamples to the render rate.
 */
export type DrumChannels =
  | { readonly kind: 'mono'; readonly samples: Float32Array }
  | { readonly kind: 'stereo'; readonly left: Float32Array; readonly right: Float32Array };

/**
 * Where one kit sound comes from: a synthesized recipe, or decoded
 * sample data. This is the seam the sampled acoustic kit slots into:
 * the renderer, the mixer, and the pattern never know which kind a
 * sound is, so switching kits cannot change anything but the sound.
 */
export type DrumSoundSource =
  | { readonly kind: 'synth'; readonly recipe: DrumRecipe }
  | { readonly kind: 'sample'; readonly sampleRate: SampleRate; readonly channels: DrumChannels };

/**
 * A whole drum kit: every one of the twelve sounds, in the shared
 * layout. The record type makes a missing sound unrepresentable.
 */
export type DrumKitDefinition = {
  readonly sounds: Readonly<Record<DrumSound, DrumSoundSource>>;
};

/**
 * Builds a kit from a source per sound, naming all twelve so a new
 * sound in the domain is a compile error here, not a silent gap.
 */
export const drumKitFrom = (
  sourceFor: (sound: DrumSound) => DrumSoundSource,
): DrumKitDefinition => ({
  sounds: {
    kick: sourceFor('kick'),
    snare: sourceFor('snare'),
    clap: sourceFor('clap'),
    rim: sourceFor('rim'),
    hat: sourceFor('hat'),
    'open-hat': sourceFor('open-hat'),
    'tom-high': sourceFor('tom-high'),
    'tom-mid': sourceFor('tom-mid'),
    'tom-low': sourceFor('tom-low'),
    crash: sourceFor('crash'),
    ride: sourceFor('ride'),
    shaker: sourceFor('shaker'),
  },
});

/**
 * The inharmonic partial ratios the metallic sounds share, in the
 * classic drum-machine family: close enough to fuse, far enough from
 * harmonic to sound like metal rather than a note.
 */
const METAL_RATIOS: readonly number[] = [1, 1.34, 1.67, 2.14, 2.68, 3.36];

/**
 * A tom recipe at a tuning: the same drum, three sizes.
 */
const tom = (startHz: number, endHz: number, durationSeconds: number): DrumRecipe => ({
  durationSeconds,
  body: O.some({
    startHz,
    endHz,
    pitchDecaySeconds: 0.045,
    decaySeconds: durationSeconds / 3.2,
    level: 0.8,
  }),
  noise: O.some({
    filter: 'lowpass',
    cutoffHz: 1200,
    decaySeconds: 0.012,
    attackSeconds: 0,
    level: 0.12,
    bursts: O.none,
  }),
  metal: O.none,
  clickLevel: 0.15,
});

/**
 * A hat recipe at a length: closed and open are one cymbal and two
 * decays, which is why they sit together in a pattern.
 */
const hat = (durationSeconds: number, decaySeconds: number, level: number): DrumRecipe => ({
  durationSeconds,
  body: O.none,
  noise: O.some({
    filter: 'highpass',
    cutoffHz: 8000,
    decaySeconds,
    attackSeconds: 0,
    level: level * 0.5,
    bursts: O.none,
  }),
  metal: O.some({
    baseHz: 3200,
    ratios: METAL_RATIOS,
    highpassHz: 7000,
    decaySeconds,
    level,
  }),
  clickLevel: 0,
});

/**
 * The twelve electronic recipes, original tunings in the drum-machine
 * tradition: a sine-drop kick, a shell-and-noise snare, a burst clap,
 * metallic hats and cymbals, three toms, and a shaker that speaks
 * slightly late. No sample, no imitation of a named machine; the
 * numbers are the instrument.
 */
export const ELECTRONIC_RECIPES: Readonly<Record<DrumSound, DrumRecipe>> = {
  kick: {
    durationSeconds: 0.45,
    body: O.some({
      startHz: 150,
      endHz: 47,
      pitchDecaySeconds: 0.028,
      decaySeconds: 0.13,
      level: 0.95,
    }),
    noise: O.none,
    metal: O.none,
    clickLevel: 0.25,
  },
  snare: {
    durationSeconds: 0.28,
    body: O.some({
      startHz: 196,
      endHz: 168,
      pitchDecaySeconds: 0.02,
      decaySeconds: 0.045,
      level: 0.45,
    }),
    noise: O.some({
      filter: 'highpass',
      cutoffHz: 1600,
      decaySeconds: 0.055,
      attackSeconds: 0,
      level: 0.55,
      bursts: O.none,
    }),
    metal: O.none,
    clickLevel: 0.1,
  },
  clap: {
    durationSeconds: 0.4,
    body: O.none,
    noise: O.some({
      filter: 'highpass',
      cutoffHz: 1100,
      decaySeconds: 0.09,
      attackSeconds: 0,
      level: 0.7,
      bursts: O.some({ count: 4, intervalSeconds: 0.011, burstDecaySeconds: 0.006 }),
    }),
    metal: O.none,
    clickLevel: 0,
  },
  rim: {
    durationSeconds: 0.09,
    body: O.some({
      startHz: 1720,
      endHz: 840,
      pitchDecaySeconds: 0.004,
      decaySeconds: 0.012,
      level: 0.55,
    }),
    noise: O.some({
      filter: 'highpass',
      cutoffHz: 3000,
      decaySeconds: 0.005,
      attackSeconds: 0,
      level: 0.25,
      bursts: O.none,
    }),
    metal: O.none,
    clickLevel: 0.3,
  },
  hat: hat(0.09, 0.018, 0.42),
  'open-hat': hat(0.55, 0.16, 0.42),
  'tom-high': tom(196, 128, 0.4),
  'tom-mid': tom(156, 98, 0.5),
  'tom-low': tom(118, 72, 0.65),
  crash: {
    durationSeconds: 1.6,
    body: O.none,
    noise: O.some({
      filter: 'highpass',
      cutoffHz: 5500,
      decaySeconds: 0.4,
      attackSeconds: 0.002,
      level: 0.4,
      bursts: O.none,
    }),
    metal: O.some({
      baseHz: 2700,
      ratios: METAL_RATIOS,
      highpassHz: 5000,
      decaySeconds: 0.45,
      level: 0.4,
    }),
    clickLevel: 0,
  },
  ride: {
    durationSeconds: 1.1,
    body: O.none,
    noise: O.some({
      filter: 'highpass',
      cutoffHz: 7500,
      decaySeconds: 0.18,
      attackSeconds: 0,
      level: 0.16,
      bursts: O.none,
    }),
    metal: O.some({
      baseHz: 3900,
      ratios: METAL_RATIOS,
      highpassHz: 6500,
      decaySeconds: 0.3,
      level: 0.34,
    }),
    clickLevel: 0.08,
  },
  shaker: {
    durationSeconds: 0.16,
    body: O.none,
    noise: O.some({
      filter: 'highpass',
      cutoffHz: 6500,
      decaySeconds: 0.035,
      attackSeconds: 0.012,
      level: 0.3,
      bursts: O.none,
    }),
    metal: O.none,
    clickLevel: 0,
  },
};

/**
 * The synthesized electronic kit, ready to render: deterministic,
 * sample-rate independent, and free of assets.
 */
export const electronicKit = (): DrumKitDefinition =>
  drumKitFrom((sound) => ({ kind: 'synth', recipe: ELECTRONIC_RECIPES[sound] }));

/**
 * One drum hit to render: the kit, the sound, how hard, at what rate,
 * and the seed its noise derives from. The renderer states a per-hit
 * seed, so repeated snares are not the same noise twice and the song
 * is still deterministic.
 */
export type DrumHitInput = {
  readonly kit: DrumKitDefinition;
  readonly sound: DrumSound;
  readonly velocity: Velocity;
  readonly sampleRate: SampleRate;
  readonly seed: Seed;
};

/**
 * Velocity as a linear drum gain: a gentle curve, so a ghost at 55
 * sits well under a normal hit and an accent still has somewhere to
 * go. Accent and ghost are velocities, not separate sounds.
 */
export const drumVelocityGain = (velocity: Velocity): number => (velocity / 127) ** 1.2;

/**
 * Renders one drum hit to samples at the render rate, velocity
 * applied: a recipe synthesized, or sample data resampled linearly
 * from its recorded rate. The hit rings its whole length; where it
 * sits and what truncates it (nothing does) are the renderer's.
 */
export const renderDrumHit = (input: DrumHitInput): DrumChannels => {
  const source = input.kit.sounds[input.sound];
  const gain = drumVelocityGain(input.velocity);
  if (source.kind === 'synth') {
    return {
      kind: 'mono',
      samples: synthesizeDrum(source.recipe, input.sampleRate, input.seed, gain),
    };
  }
  /** One sampled channel at the render rate, velocity applied. */
  const channel = (samples: Float32Array): Float32Array =>
    resampleLinear(samples, source.sampleRate, input.sampleRate, gain);
  return source.channels.kind === 'mono'
    ? { kind: 'mono', samples: channel(source.channels.samples) }
    : {
        kind: 'stereo',
        left: channel(source.channels.left),
        right: channel(source.channels.right),
      };
};

/**
 * One electronic kit sound on its own, for audition and a kit
 * showcase: the same synthesis a song render uses, at a stated
 * velocity, rate, and seed, with no kit to assemble first.
 */
export const renderElectronicDrum = (
  sound: DrumSound,
  velocity: Velocity,
  sampleRate: SampleRate,
  seed: Seed,
): Float32Array => {
  const hit = renderDrumHit({ kit: electronicKit(), sound, velocity, sampleRate, seed });
  return hit.kind === 'mono' ? hit.samples : hit.left;
};
