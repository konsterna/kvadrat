import type { PresetVoice, Vibrato } from '@kvadrat/domain/preset';
import { DUTY_CYCLES } from '@kvadrat/domain/preset';
import { isPitch } from '@kvadrat/domain/primitives';

import type { EnvelopeKind } from './presets';

/**
 * The synth panel's readings, purely (ADR 0033): what a waveform
 * draws, the axes an envelope stands against, the arpeggio surface,
 * the vibrato curve the oscillator states, the audition keyboard's
 * layout, and the bounds every slider stands at. The bounds are the
 * domain's own, proven through the domain parsers in the tests
 * rather than copied on trust, so a slider can state nothing the
 * model would refuse; exact values a slider step cannot state - one
 * cent of pitch - stay a numeric field beside it.
 *
 * Nothing here is decoration pretending to be data. The pulse drawing
 * holds its high share for exactly the duty, the vibrato curve stands
 * flat through the delay and leaves phase zero the way the oscillator
 * states it, and the one reading that cannot be exact - noise, whose
 * register state no preset carries - is a fixed step shape named as a
 * shape where it stands.
 */

/** One point of a drawn reading, in the surface's own units. */
export type PanelPoint = { readonly x: number; readonly y: number };

/** One slider's bound and step, in the parameter's own unit. */
export type PanelRange = {
  readonly min: number;
  readonly max: number;
  readonly step: number;
};

/**
 * Every slider bound on the panel. Vibrato and arpeggio bounds are
 * the domain parsers' (delay 0 to 240 frames, rate 0.5 to 12 hertz,
 * depth 1 to 200 cents, semitones -24 to 24, 1 to 30 frames a step);
 * velocity is the domain's 1 to 127. A rate step of a tenth of a
 * hertz is what a hand states; a rate a file carries between steps
 * stands until the slider is actually moved.
 */
export const PANEL_RANGES: {
  readonly vibratoDelay: PanelRange;
  readonly vibratoRate: PanelRange;
  readonly vibratoDepth: PanelRange;
  readonly arpeggioSemitone: PanelRange;
  readonly arpeggioFrames: PanelRange;
  readonly velocity: PanelRange;
} = {
  vibratoDelay: { min: 0, max: 240, step: 1 },
  vibratoRate: { min: 0.5, max: 12, step: 0.1 },
  vibratoDepth: { min: 1, max: 200, step: 1 },
  arpeggioSemitone: { min: -24, max: 24, step: 1 },
  arpeggioFrames: { min: 1, max: 30, step: 1 },
  velocity: { min: 1, max: 127, step: 1 },
};

/** A number held inside a bound, for pointer and track readings. */
const clamped = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/**
 * How much of a slider track stands filled, in percent: the standing
 * value's share of the bound, held at the edges, nothing where the
 * bound is a point.
 */
export const sliderFillPercent = (value: number, min: number, max: number): number =>
  max <= min ? 0 : clamped(((value - min) / (max - min)) * 100, 0, 100);

/** The held levels the noise shape steps through: a shape, not a state. */
const NOISE_LEVELS: readonly number[] = [
  0.15, 0.8, 0.35, 0.95, 0.55, 0.05, 0.7, 0.25, 0.9, 0.45, 0.1, 0.65, 0.3, 1, 0.5, 0.2, 0.85,
  0.4, 0.08, 0.75, 0.6, 0.18, 0.92, 0.38, 0.68,
];

/**
 * One voice drawn two cycles wide in the stated frame, top the high
 * level. A pulse holds high for exactly its duty share of each cycle,
 * so 12.5 percent reads as the narrow spike it is; a triangle runs
 * peak to trough; noise is one fixed held-step shape, because a
 * preset carries no register state to draw and a fresh random shape
 * a render would claim a sound nobody stored.
 */
export const waveformPoints = (
  voice: PresetVoice,
  width: number,
  height: number,
): readonly PanelPoint[] => {
  const cycle = width / 2;
  switch (voice.kind) {
    case 'pulse': {
      const high = (voice.duty / 100) * cycle;
      return [0, 1].flatMap((at) => [
        { x: at * cycle, y: 0 },
        { x: at * cycle + high, y: 0 },
        { x: at * cycle + high, y: height },
        { x: (at + 1) * cycle, y: height },
      ]);
    }
    case 'triangle':
      return [0, 1].flatMap((at) => [
        { x: at * cycle, y: height },
        { x: at * cycle + cycle / 2, y: 0 },
        { x: (at + 1) * cycle, y: height },
      ]);
    case 'noise': {
      const step = width / NOISE_LEVELS.length;
      return NOISE_LEVELS.flatMap((level, index) => [
        { x: index * step, y: (1 - level) * height },
        { x: (index + 1) * step, y: (1 - level) * height },
      ]);
    }
  }
};

/** A signed number in words: the plus stated, zero bare. */
export const signedLabel = (value: number): string =>
  value > 0 ? `+${String(value)}` : String(value);

/** Frames as the duration they are: a frame is 1/60 second, any tempo. */
export const framesSecondsLabel = (frames: number): string =>
  `${(frames / 60).toFixed(2)} s`;

/** A vibrato rate without float dust: hundredths at most, unit stated. */
export const rateLabel = (rateHz: number): string =>
  `${String(Number(rateHz.toFixed(2)))} Hz`;

/** One envelope value in its own unit, the way the readout states it. */
export const envelopeValueLabel = (kind: EnvelopeKind, value: number): string => {
  switch (kind) {
    case 'volume':
      return String(value);
    case 'pitch':
      return `${signedLabel(value)} cents`;
    case 'duty':
      return `${String(value)}%`;
  }
};

/** One horizontal line an envelope stands against, and its word. */
export type EnvelopeGridLine = {
  readonly value: number;
  readonly label: string;
  readonly standing: 'axis' | 'grid';
};

/**
 * The lines worth reading against, per kind: volume at the levels a
 * 4-bit hand counts in, pitch at octaves of cents with zero the axis
 * the bars grow from, duty at the four real cycles and nothing
 * between them, because no frame can stand between them.
 */
export const envelopeGridLines = (kind: EnvelopeKind): readonly EnvelopeGridLine[] => {
  switch (kind) {
    case 'volume':
      return [0, 5, 10, 15].map((value) => ({
        value,
        label: String(value),
        standing: value === 0 ? 'axis' : 'grid',
      }));
    case 'pitch':
      return [-2400, -1200, 0, 1200, 2400].map((value) => ({
        value,
        label: signedLabel(value),
        standing: value === 0 ? 'axis' : 'grid',
      }));
    case 'duty':
      return DUTY_CYCLES.map((value) => ({
        value,
        label: `${String(value)}%`,
        standing: 'grid',
      }));
  }
};

/** One time tick under an envelope: the frame, and its seconds. */
export type FrameTick = { readonly frame: number; readonly label: string };

/** The tick steps a frame count can stand at, sparsest last. */
const TICK_STEPS: readonly number[] = [2, 5, 10, 15, 30, 60];

/** One tick's word: whole seconds carry the unit, parts stand bare. */
const tickLabel = (frame: number): string => {
  const seconds = frame / 60;
  return frame === 0
    ? '0'
    : Number.isInteger(seconds)
      ? `${String(seconds)}s`
      : String(Number(seconds.toFixed(2)));
};

/**
 * The time ticks under an envelope of the stated length: the finest
 * step that leaves at most six ticks, so a four-frame decay and a
 * 128-frame swell both read without a ruler of numbers. A short
 * envelope ticks in frames - hundredths of a second are numbers
 * nobody edits by - and a long one in seconds, because that is what
 * a swell is; {@link frameTickUnit} says which, so the axis can.
 */
export const frameTicks = (count: number): readonly FrameTick[] => {
  const step = TICK_STEPS.find((candidate) => Math.ceil(count / candidate) <= 6) ?? 60;
  const frames = Array.from({ length: Math.ceil(Math.max(1, count) / step) }, (_, at) => at * step)
    .filter((frame) => frame < count);
  return (frames.length === 0 ? [0] : frames).map((frame) => ({
    frame,
    label: count <= 32 ? String(frame) : tickLabel(frame),
  }));
};

/**
 * The semitone a pointer height states on the arpeggio surface: whole
 * semitones, zero in the middle, held at the domain's two octaves.
 */
export const arpeggioSemitoneAtPixels = (y: number, height: number): number =>
  height <= 0
    ? 0
    : clamped(Math.round(24 - (y / height) * 48), -24, 24);

/** Where a semitone stands in the arpeggio surface's height. */
export const pixelsForSemitone = (semitones: number, height: number): number =>
  ((24 - clamped(semitones, -24, 24)) / 48) * height;

/**
 * The vibrato drawn over the stated seconds, the oscillator's own
 * reading: flat through the delay, then a sine from phase zero at
 * the rate, its swing the depth's share of the 200 cents the frame
 * holds. A shallow vibrato draws shallow, which is the point of
 * drawing it beside the sliders at all.
 */
export const vibratoPoints = (
  vibrato: Vibrato,
  width: number,
  height: number,
  seconds: number,
): readonly PanelPoint[] => {
  const samples = 240;
  const delaySeconds = vibrato.delayFrames / 60;
  const swing = (clamped(vibrato.depthCents, 0, 200) / 200) * (height / 2);
  return Array.from({ length: samples + 1 }, (_, at) => {
    const time = (at / samples) * seconds;
    const moved =
      time <= delaySeconds
        ? 0
        : Math.sin(2 * Math.PI * vibrato.rateHz * (time - delaySeconds)) * swing;
    return { x: (at / samples) * width, y: height / 2 - moved };
  });
};

/** The twelve pitch classes, sharps spelled, as the keyboard states them. */
const PITCH_CLASSES: readonly string[] = [
  'C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B',
];

/** One pitch in words: middle C is C4, the domain's floor C0. */
export const pitchLabel = (pitch: number): string =>
  `${PITCH_CLASSES[((pitch % 12) + 12) % 12] ?? 'C'}${String(Math.floor(pitch / 12) - 1)}`;

/**
 * One key of the audition keyboard: its pitch, its word, its color,
 * and where it stands in white-key units - a white key at its own
 * left edge, a black key at the boundary it straddles, so the shell
 * places both from one number and no layout rule lives in CSS.
 */
export type PianoKey = {
  readonly pitch: number;
  readonly label: string;
  readonly color: 'white' | 'black';
  readonly position: number;
};

/** The pitch classes that stand black. */
const BLACK_CLASSES: ReadonlySet<number> = new Set([1, 3, 6, 8, 10]);

/**
 * A keyboard from the stated C, the stated octaves and the C over
 * them, keys past the domain's pitch range dropped rather than
 * stating pitches that do not stand. Positions count white keys from
 * the first key, so a shell can size the whole keyboard from the
 * last white key alone.
 */
export const pianoKeys = (basePitch: number, octaves: number): readonly PianoKey[] => {
  const pitches = Array.from(
    { length: octaves * 12 + 1 },
    (_, at) => basePitch + at,
  ).filter((pitch) => isPitch(pitch));
  return pitches.reduce<readonly PianoKey[]>((keys, pitch) => {
    const whites = keys.filter((key) => key.color === 'white').length;
    const black = BLACK_CLASSES.has(((pitch % 12) + 12) % 12);
    return [
      ...keys,
      {
        pitch,
        label: pitchLabel(pitch),
        color: black ? 'black' : 'white',
        position: whites,
      },
    ];
  }, []);
};

/** The unit an envelope's ticks stand in: frames short, seconds long. */
export const frameTickUnit = (count: number): 'frames' | 's' => (count <= 32 ? 'frames' : 's');
