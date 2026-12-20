import type { SampleRate } from '@kvadrat/audio-core/dsp-options';
import { DEFAULT_DSP_CHARACTER, DEFAULT_SEED } from '@kvadrat/audio-core/dsp-options';
import { renderChipNote } from '@kvadrat/audio-core/render';
import type { Preset } from '@kvadrat/domain/preset';
import type { Pitch, Velocity } from '@kvadrat/domain/primitives';

/**
 * One auditioned note, purely: the core's own chip voice rendered
 * whole, so what a key press hears is the voice the song will play,
 * not a second synthesizer beside it. No mixer, sends, or limiter -
 * an audition is the preset alone, stated plainly - and the shell
 * only wraps these samples in a buffer and plays them. The worklet
 * protocol gains no one-shot for this (ADR 0019).
 */

/** How long an audition sounds, in seconds: long enough to hear an envelope move. */
export const AUDITION_SECONDS = 0.7;

/**
 * The linear gain an audition plays at: under one, so a full-scale
 * voice never clips the destination, and well over one voice's share
 * of a mix, because a preview is heard alone.
 */
export const AUDITION_GAIN = 0.5;

/**
 * The mono samples of one auditioned note at the stated rate,
 * deterministic in preset, pitch, and velocity, bounded from -1
 * to 1 by the voice itself.
 */
export const auditionSamples = (
  preset: Preset,
  pitch: Pitch,
  velocity: Velocity,
  sampleRate: SampleRate,
): Float32Array =>
  renderChipNote({
    preset,
    pitch,
    velocity,
    durationSamples: Math.round(AUDITION_SECONDS * sampleRate),
    sampleRate,
    character: DEFAULT_DSP_CHARACTER,
    seed: DEFAULT_SEED,
  });
