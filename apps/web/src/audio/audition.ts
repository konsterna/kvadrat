import { AUDITION_GAIN } from '@kvadrat/audio-core/audition';
import type { SampleRate } from '@kvadrat/audio-core/dsp-options';
import { DEFAULT_DSP_CHARACTER, DEFAULT_SEED } from '@kvadrat/audio-core/dsp-options';
import type { DrumChannels, DrumKitDefinition } from '@kvadrat/audio-core/drums';
import { renderDrumHit } from '@kvadrat/audio-core/drums';
import { renderChipNote } from '@kvadrat/audio-core/render';
import type { DrumSound } from '@kvadrat/domain/music';
import type { Preset } from '@kvadrat/domain/preset';
import type { Pitch, Velocity } from '@kvadrat/domain/primitives';

/**
 * One auditioned note, purely: the core's own chip voice rendered
 * whole, so what a click hears is the voice the song will play,
 * not a second synthesizer beside it. No mixer, sends, or limiter -
 * an audition is the preset alone, stated plainly - and the shell
 * only wraps these samples in a buffer and plays them (ADR 0019).
 * A note held by hand is the core's own held voice in the worklet
 * instead (ADR 0034); this buffer stays for the one-shot click,
 * which needs no release to account for, at the one gain the core
 * states for both.
 */

/** How long an audition sounds, in seconds: long enough to hear an envelope move. */
export const AUDITION_SECONDS = 0.7;

export { AUDITION_GAIN };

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

/**
 * The channels of one auditioned drum hit at the stated rate: the
 * core's own hit from the kit given - the synthesized recipe or the
 * decoded sample the song itself sounds, resampled by the same rule,
 * velocity applied by the same curve - at the default seed, where a
 * song states a per-hit seed so repeated snares differ. No mixer,
 * sends, or limiter: an audition is the sound alone, and which kit
 * stands, or why the sampled one was refused, is the shell's to say.
 */
export const drumAuditionChannels = (
  kit: DrumKitDefinition,
  sound: DrumSound,
  velocity: Velocity,
  sampleRate: SampleRate,
): DrumChannels =>
  renderDrumHit({ kit, sound, velocity, sampleRate, seed: DEFAULT_SEED });
