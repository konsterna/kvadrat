/**
 * Clamps one audio sample to the representable range `-1..1`.
 *
 * This is a safety bound at the edge of the DSP core, not a limiter:
 * musical dynamics are handled before this point. `NaN` becomes silence
 * (0) because a single `NaN` would otherwise poison every later sample
 * in a mix, an effect tail, and an exported WAV file.
 *
 * @param value - A sample in linear amplitude, nominally `-1..1`.
 * @returns The sample inside `-1..1`, or 0 for `NaN`.
 */
export const clampSample = (value: number): number =>
  Number.isNaN(value) ? 0 : Math.min(1, Math.max(-1, value));
