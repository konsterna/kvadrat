import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { DomainError } from './errors.ts';
import type { Identifier, Pan, Percent } from './primitives.ts';
import { isPan, isPercent } from './primitives.ts';

/**
 * A pulse duty cycle in percent. Only the four chip duty cycles exist;
 * a duty between them is not a quieter version of the same sound, it
 * is a different instrument this product does not have.
 */
export type DutyCycle = 12.5 | 25 | 50 | 75;

/**
 * The four duty cycles, narrowest first.
 */
export const DUTY_CYCLES: readonly DutyCycle[] = [12.5, 25, 50, 75];

/**
 * Type predicate for the four duty cycles.
 */
export const isDutyCycle = (value: number): value is DutyCycle =>
  value === 12.5 || value === 25 || value === 50 || value === 75;

/**
 * Parses untrusted input into a {@link DutyCycle}. Nothing is snapped
 * to the nearest cycle.
 */
export const parseDutyCycle = (value: number): Either<DomainError, DutyCycle> =>
  isDutyCycle(value) ? E.right(value) : E.left({ kind: 'invalid-duty-cycle', value });

/**
 * The most frames an envelope can hold. A frame is 1/60 second,
 * independent of tempo, so 128 frames is a little over two seconds.
 */
export const ENVELOPE_MAX_FRAMES = 128;

/**
 * Values over the life of a held note, one per 1/60-second frame, at
 * most {@link ENVELOPE_MAX_FRAMES} and never empty. Without a loop
 * start the last value holds while the note is held; with one, playback
 * returns to that index after the last value. The loop start is always
 * an index into the values. Construct envelopes through their parsers.
 */
export type Envelope<T> = {
  readonly values: readonly T[];
  readonly loopStart: Option<number>;
};

/**
 * 4-bit volume per frame, 0 to 15, as part of the chip sound rather
 * than a smooth gain.
 */
export type VolumeEnvelope = Envelope<number>;

/**
 * Pitch offset per frame in cents, -2400 to 2400. 100 cents is one
 * semitone, so the bound is two octaves either way.
 */
export type PitchEnvelope = Envelope<number>;

/**
 * Pulse duty cycle per frame. Pulse voices only, which the preset type
 * enforces: there is nowhere to put one on a triangle or noise preset.
 */
export type DutyEnvelope = Envelope<DutyCycle>;

/**
 * The error one integer field value earns: non-integers are rejected,
 * never rounded, and integers outside the bound keep the bound.
 */
const integerError = (field: string, value: number, min: number, max: number): DomainError =>
  Number.isInteger(value)
    ? { kind: 'out-of-range', field, value, min, max }
    : { kind: 'not-an-integer', field, value };

/**
 * Checks one integer field against an inclusive bound.
 */
const checkInteger = (
  field: string,
  value: number,
  min: number,
  max: number,
): Either<DomainError, number> =>
  Number.isSafeInteger(value) && value >= min && value <= max
    ? E.right(value)
    : E.left(integerError(field, value, min, max));

/**
 * Checks every value of an integer list against one bound, reporting
 * the first offender, and copies the list so later caller mutation
 * cannot reach into the domain.
 */
const checkIntegers = (
  field: string,
  values: readonly number[],
  min: number,
  max: number,
): Either<DomainError, readonly number[]> => {
  const bad = values.find(
    (value) => !(Number.isSafeInteger(value) && value >= min && value <= max),
  );
  return bad === undefined ? E.right([...values]) : E.left(integerError(field, bad, min, max));
};

/**
 * The envelope rules every kind shares: never empty, at most
 * {@link ENVELOPE_MAX_FRAMES} frames, values checked by the kind, and a
 * loop start that is an index into the values. Length is judged before
 * values, so an over-long envelope is reported as over-long even if a
 * late frame is also wrong.
 */
const parseEnvelope = <T>(
  field: string,
  count: number,
  checked: () => Either<DomainError, readonly T[]>,
  loopStart: Option<number>,
): Either<DomainError, Envelope<T>> => {
  if (count === 0) {
    return E.left({ kind: 'empty', field });
  }
  if (count > ENVELOPE_MAX_FRAMES) {
    return E.left({ kind: 'too-long', field, length: count, max: ENVELOPE_MAX_FRAMES });
  }
  if (
    O.isSome(loopStart) &&
    !(Number.isSafeInteger(loopStart.value) && loopStart.value >= 0 && loopStart.value < count)
  ) {
    return E.left({
      kind: 'envelope-loop-out-of-range',
      loopStart: loopStart.value,
      length: count,
    });
  }
  const values = checked();
  return E.isLeft(values) ? values : E.right({ values: values.right, loopStart });
};

/**
 * Parses a {@link VolumeEnvelope} from 4-bit values and an optional
 * loop start index.
 */
export const parseVolumeEnvelope = (
  values: readonly number[],
  loopStart: Option<number>,
): Either<DomainError, VolumeEnvelope> =>
  parseEnvelope(
    'volumeEnvelope.values',
    values.length,
    () => checkIntegers('volumeEnvelope.values', values, 0, 15),
    loopStart,
  );

/**
 * Parses a {@link PitchEnvelope} from cent offsets and an optional
 * loop start index.
 */
export const parsePitchEnvelope = (
  values: readonly number[],
  loopStart: Option<number>,
): Either<DomainError, PitchEnvelope> =>
  parseEnvelope(
    'pitchEnvelope.values',
    values.length,
    () => checkIntegers('pitchEnvelope.values', values, -2400, 2400),
    loopStart,
  );

/**
 * Parses a {@link DutyEnvelope}. Every frame must be one of the four
 * duty cycles; the first frame that is not is the error.
 */
export const parseDutyEnvelope = (
  values: readonly number[],
  loopStart: Option<number>,
): Either<DomainError, DutyEnvelope> =>
  parseEnvelope(
    'dutyEnvelope.values',
    values.length,
    () => E.traverseArray(parseDutyCycle)(values),
    loopStart,
  );

/**
 * Semitone offsets from the written note, cycled while the note is
 * held: 2 to 16 offsets from -24 to 24, one step every 1 to 30 frames
 * of 1/60 second. The first offset is normally 0, but the domain does
 * not insist.
 */
export type Arpeggio = {
  readonly semitones: readonly number[];
  readonly framesPerStep: number;
};

/**
 * Parses an {@link Arpeggio}, judging the offset count before the
 * offsets and the step length last.
 */
export const parseArpeggio = (
  semitones: readonly number[],
  framesPerStep: number,
): Either<DomainError, Arpeggio> => {
  const count = checkInteger('arpeggio.semitones.length', semitones.length, 2, 16);
  if (E.isLeft(count)) {
    return count;
  }
  const offsets = checkIntegers('arpeggio.semitones', semitones, -24, 24);
  if (E.isLeft(offsets)) {
    return offsets;
  }
  const step = checkInteger('arpeggio.framesPerStep', framesPerStep, 1, 30);
  return E.isLeft(step)
    ? step
    : E.right({ semitones: offsets.right, framesPerStep: step.right });
};

/**
 * Pitch vibrato on a held note: a delay of 0 to 240 frames before it
 * starts, a rate of 0.5 to 12 hertz, and a depth of 1 to 200 cents.
 * The rate is the one fractional preset value, because 5.5 hertz is a
 * musical fact an integer would falsify.
 */
export type Vibrato = {
  readonly delayFrames: number;
  readonly rateHz: number;
  readonly depthCents: number;
};

/**
 * Parses a {@link Vibrato}. A non-finite rate is out of range like any
 * other rate outside 0.5 to 12 hertz.
 */
export const parseVibrato = (
  delayFrames: number,
  rateHz: number,
  depthCents: number,
): Either<DomainError, Vibrato> => {
  const delay = checkInteger('vibrato.delayFrames', delayFrames, 0, 240);
  if (E.isLeft(delay)) {
    return delay;
  }
  if (!(Number.isFinite(rateHz) && rateHz >= 0.5 && rateHz <= 12)) {
    return E.left({
      kind: 'out-of-range',
      field: 'vibrato.rateHz',
      value: rateHz,
      min: 0.5,
      max: 12,
    });
  }
  const depth = checkInteger('vibrato.depthCents', depthCents, 1, 200);
  return E.isLeft(depth)
    ? depth
    : E.right({ delayFrames: delay.right, rateHz, depthCents: depth.right });
};

/**
 * The waveform a preset sounds. Duty belongs to the pulse variant
 * alone, so a duty cycle or duty envelope on triangle or noise is
 * unrepresentable rather than merely rejected.
 */
export type PresetVoice =
  | {
      readonly kind: 'pulse';
      readonly duty: DutyCycle;
      readonly dutyEnvelope: Option<DutyEnvelope>;
    }
  | { readonly kind: 'triangle' }
  | { readonly kind: 'noise' };

/**
 * One chip instrument: a name, a voice, and the expression a held note
 * carries. Presets are data in the project, carried identically by
 * binary and JSON, so a song sounds the same wherever it is opened.
 * Absent expression is `none`, never a neutral envelope pretending to
 * be one the author wrote.
 */
export type Preset = {
  readonly name: Identifier;
  readonly voice: PresetVoice;
  readonly volumeEnvelope: Option<VolumeEnvelope>;
  readonly pitchEnvelope: Option<PitchEnvelope>;
  readonly arpeggio: Option<Arpeggio>;
  readonly vibrato: Option<Vibrato>;
};

/**
 * One of the 256 preset slots: empty, or holding a preset. Factory
 * presets are a starting point in a new project, not protected
 * content, so no slot state records where a preset came from.
 */
export type PresetSlotState =
  | { readonly kind: 'empty' }
  | { readonly kind: 'occupied'; readonly preset: Preset };

/**
 * Send delay time as a note value at the song tempo, so the echo stays
 * musical when the tempo moves.
 */
export type DelayDivision = '4n' | '8n' | '8n.' | '16n' | '8t';

/**
 * The project send effects: one delay and one reverb, fed by per-track
 * sends. The master limiter is always on and has no setting.
 */
export type Effects = {
  readonly delay: {
    readonly division: DelayDivision;
    readonly feedback: Percent;
    readonly level: Percent;
  };
  readonly reverb: { readonly size: Percent; readonly level: Percent };
};

/**
 * Whether a track sounds. If any track is solo, only solo tracks sound;
 * that is a project rule over all eight states, not a property of one.
 */
export type MixerState = 'on' | 'muted' | 'solo';

/**
 * One track in the mixer: volume, pan, state, and sends to the delay
 * and reverb. No per-track plug-in chain and no automation in v1.
 */
export type MixerSettings = {
  readonly volume: Percent;
  readonly pan: Pan;
  readonly state: MixerState;
  readonly delaySend: Percent;
  readonly reverbSend: Percent;
};

/**
 * Brands a percent this module states as a documented default.
 * Reaching the throw is a programmer bug, not bad input.
 */
const percentOfProven = (value: number): Percent => {
  if (!isPercent(value)) {
    throw new Error(`Proven percent was not a percent: ${String(value)}`);
  }
  return value;
};

/**
 * Brands a pan this module states as a documented default. Reaching
 * the throw is a programmer bug, not bad input.
 */
const panOfProven = (value: number): Pan => {
  if (!isPan(value)) {
    throw new Error(`Proven pan was not a pan: ${String(value)}`);
  }
  return value;
};

/**
 * The documented effect defaults: dotted-eighth delay at 35 percent
 * feedback, both effects at half level, reverb at half size. Sends
 * default to zero, so a new project is dry until a track asks.
 */
export const defaultEffects = (): Effects => ({
  delay: { division: '8n.', feedback: percentOfProven(35), level: percentOfProven(50) },
  reverb: { size: percentOfProven(50), level: percentOfProven(50) },
});

/**
 * The documented mixer defaults for one track: volume 80, centered,
 * on, and no sends.
 */
export const defaultMixer = (): MixerSettings => ({
  volume: percentOfProven(80),
  pan: panOfProven(0),
  state: 'on',
  delaySend: percentOfProven(0),
  reverbSend: percentOfProven(0),
});
