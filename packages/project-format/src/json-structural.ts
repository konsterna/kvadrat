import type {
  ChipRole,
  DrumKit,
  DrumSound,
  Key,
  TimeSignature,
  TrackRole,
} from '@kvadrat/domain/music';
import { DEFAULT_TIME_SIGNATURE, DRUM_SOUNDS } from '@kvadrat/domain/music';
import type {
  DelayDivision,
  DutyCycle,
  Effects,
  Envelope,
  MixerSettings,
  MixerState,
  Preset,
} from '@kvadrat/domain/preset';
import { defaultEffects, defaultMixer, isDutyCycle } from '@kvadrat/domain/preset';
import type {
  BarCount,
  BarNumber,
  Identifier,
  Pan,
  Percent,
  Swing,
  Tempo,
} from '@kvadrat/domain/primitives';
import {
  codePointLength,
  isBarCount,
  isBarNumber,
  isIdentifier,
  isPan,
  isPercent,
  isSwing,
  isTempo,
} from '@kvadrat/domain/primitives';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import { parseJsonFormatVersion } from './json-format-version.ts';
import type { ErrorPath, ParseResult } from './json-errors.ts';
import { fieldPath, indexPath, namedIndexPath, sequenceResults } from './json-errors.ts';
import { isRecord } from './json-syntax.ts';
import { parseKeyName, parseTimeSignatureString } from './musical-names.ts';
import type { SongError } from './song-errors.ts';
import { jsonTypeName, semanticError, structuralError } from './song-errors.ts';

/**
 * A structural parse: the strict value, or every independent error found.
 */
type R<Value> = ParseResult<SongError, Value>;

/**
 * One track as JSON states it: a chip track with a role and a preset name
 * not yet resolved to a slot, or the drum track. Mixer defaults are
 * already applied; the track's index is its place in the array.
 */
export type DocumentTrack = {
  readonly id: Identifier;
  readonly name: Option<string>;
  readonly mixer: MixerSettings;
  readonly voice:
    | { readonly kind: 'chip'; readonly role: ChipRole; readonly preset: Identifier }
    | { readonly kind: 'drums' };
};

/**
 * One clip as JSON states it, its notation still text. Notation is read
 * in the next layer, where the meter is known and a token error can be
 * told from a bar that does not add up.
 */
export type DocumentClip = {
  readonly id: Identifier;
  readonly bars: BarCount;
  readonly content:
    | { readonly kind: 'note'; readonly notes: string }
    | {
        readonly kind: 'drum';
        readonly lanes: readonly {
          readonly sound: DrumSound;
          readonly lane: string | readonly string[];
        }[];
      };
};

/**
 * A clip named for a track, in a section or a scene. Whether either name
 * exists is a whole-song rule.
 */
export type DocumentAssignment = { readonly track: Identifier; readonly clip: Identifier };

/**
 * One per-bar override as JSON states it: a 1-based bar within its
 * section, a track, and a clip, absent for the `null` that silences
 * exactly one bar.
 */
export type DocumentOverride = {
  readonly bar: BarNumber;
  readonly track: Identifier;
  readonly clip: Option<Identifier>;
};

/**
 * One section as JSON states it, before import expands its base clips and
 * overrides into placements. `path` is where errors about it live, with
 * the author's name already in it.
 */
export type DocumentSection = {
  readonly path: ErrorPath;
  readonly name: string;
  readonly bars: BarCount;
  readonly chords: Option<readonly string[]>;
  readonly clips: readonly DocumentAssignment[];
  readonly overrides: readonly DocumentOverride[];
};

/**
 * One sequence instance as JSON states it: a section name, an optional
 * label for this appearance, per-bar overrides, and whole tracks
 * silenced for this instance only. A bare string in the sequence is this
 * with no exceptions.
 */
export type DocumentInstance = {
  readonly path: ErrorPath;
  readonly section: string;
  readonly name: Option<string>;
  readonly overrides: readonly DocumentOverride[];
  readonly silencedTracks: readonly Identifier[];
};

/**
 * One Loop mode scene as JSON states it.
 */
export type DocumentScene = {
  readonly path: ErrorPath;
  readonly name: string;
  readonly clips: readonly DocumentAssignment[];
};

/**
 * A whole song that passed the structural layer: every type, field, enum,
 * range, identifier, length, and count the schema states, defaults
 * applied, notation still text, and no reference yet resolved. Custom
 * presets are domain presets already, except that an envelope loop may
 * still point past its frames, which is a semantic rule.
 */
export type SongDocument = {
  readonly title: string;
  readonly author: Option<string>;
  readonly comment: Option<string>;
  readonly tempo: Tempo;
  readonly timeSignature: TimeSignature;
  readonly key: Option<Key>;
  readonly swing: Swing;
  readonly drumKit: DrumKit;
  readonly tracks: readonly DocumentTrack[];
  readonly presets: readonly Preset[];
  readonly clips: readonly DocumentClip[];
  readonly sections: readonly DocumentSection[];
  readonly sequence: Option<readonly DocumentInstance[]>;
  readonly scenes: readonly DocumentScene[];
  readonly effects: Effects;
};

/**
 * The errors of the failures among some results, in order.
 */
const errorsOf = (...results: readonly R<unknown>[]): readonly SongError[] =>
  results.flatMap((result) => (E.isLeft(result) ? result.left : []));

/**
 * The value of a result whose errors were already collected, absent when
 * it failed.
 */
const valueOf = <Value>(result: R<Value>): Option<Value> =>
  E.isRight(result) ? O.some(result.right) : O.none;

/**
 * A value a parser has already proven present by collecting no errors.
 * Reaching the throw is a programmer bug, not bad input.
 */
const proven = <Value>(value: Option<Value>): Value => {
  if (O.isNone(value)) {
    throw new Error('A proven structural value was absent');
  }
  return value.value;
};

/**
 * Collected errors as a result: any error is all of them, and the value is
 * built only when there are none, so building may use proven parts.
 */
const build = <Value>(errors: readonly SongError[], make: () => Value): R<Value> => {
  const first = errors[0];
  return first === undefined ? E.right(make()) : E.left([first, ...errors.slice(1)]);
};

/**
 * One structural failure.
 */
const fail = <Value>(error: SongError): R<Value> => E.left([error]);

/**
 * A field's path. The root's path is empty, so a root field is its own
 * name: `tempo`, never `document.tempo`.
 */
const at = (parent: ErrorPath, field: string): ErrorPath =>
  parent === '' ? field : fieldPath(parent, field);

/**
 * Fields an object states that the schema does not know, each with the
 * whole known vocabulary, because unknown fields are errors everywhere.
 */
const unknownFields = (
  path: ErrorPath,
  record: Readonly<Record<string, unknown>>,
  known: readonly string[],
): readonly SongError[] =>
  Object.keys(record)
    .filter((field) => !known.includes(field))
    .map((field) => structuralError(at(path, field), { kind: 'unknown-field', field, known }));

/**
 * A required field, parsed where it lives.
 */
const required = <Value>(
  path: ErrorPath,
  record: Readonly<Record<string, unknown>>,
  field: string,
  parse: (path: ErrorPath, value: unknown) => R<Value>,
): R<Value> =>
  Object.hasOwn(record, field)
    ? parse(at(path, field), record[field])
    : fail(structuralError(path, { kind: 'missing-field', field }));

/**
 * An optional field: absent, or parsed where it lives.
 */
const optional = <Value>(
  path: ErrorPath,
  record: Readonly<Record<string, unknown>>,
  field: string,
  parse: (path: ErrorPath, value: unknown) => R<Value>,
): R<Option<Value>> => {
  if (!Object.hasOwn(record, field)) {
    return E.right(O.none);
  }
  const parsed = parse(at(path, field), record[field]);
  return E.isRight(parsed) ? E.right(O.some(parsed.right)) : parsed;
};

/**
 * A value that must be an object.
 */
const recordValue = (path: ErrorPath, value: unknown): R<Readonly<Record<string, unknown>>> =>
  isRecord(value)
    ? E.right(value)
    : fail(
        structuralError(path, { kind: 'wrong-type', expected: 'an object', found: jsonTypeName(value) }),
      );

/**
 * A count against the schema's limit, judged before anything is built
 * from the counted things, so a hostile count costs a length check.
 */
const countError = (
  path: ErrorPath,
  unit: string,
  count: number,
  min: number,
  max: number,
): readonly SongError[] =>
  count >= min && count <= max
    ? []
    : [structuralError(path, { kind: 'count-out-of-range', unit, count, min, max })];

/**
 * An array within a count limit, each element parsed at its index. Over
 * the limit, the count is the one error and no element is read.
 */
const arrayOf = <Value>(
  unit: string,
  min: number,
  max: number,
  parse: (path: ErrorPath, value: unknown, index: number) => R<Value>,
) => (path: ErrorPath, value: unknown): R<readonly Value[]> => {
  if (!Array.isArray(value)) {
    return fail(
      structuralError(path, { kind: 'wrong-type', expected: 'an array', found: jsonTypeName(value) }),
    );
  }
  const counted = countError(path, unit, value.length, min, max);
  return counted.length > 0
    ? build(counted, () => [])
    : sequenceResults(value.map((item, index) => parse(indexPath(path, index), item, index)));
};

/**
 * A string within a length, counted in Unicode code points, as JSON
 * Schema `minLength` and `maxLength` count it and as the domain counts
 * its own text limits. JavaScript's `.length` would count an
 * astral-plane character twice and refuse a title the schema accepts.
 */
const boundedString =
  (min: number, max: number) =>
  (path: ErrorPath, value: unknown): R<string> => {
    if (typeof value !== 'string') {
      return fail(
        structuralError(path, { kind: 'wrong-type', expected: 'a string', found: jsonTypeName(value) }),
      );
    }
    const length = codePointLength(value);
    return length >= min && length <= max
      ? E.right(value)
      : fail(structuralError(path, { kind: 'string-length', length, min, max }));
  };

/**
 * Any string, where a pattern parser judges it next.
 */
const stringValue = (path: ErrorPath, value: unknown): R<string> =>
  typeof value === 'string'
    ? E.right(value)
    : fail(
        structuralError(path, { kind: 'wrong-type', expected: 'a string', found: jsonTypeName(value) }),
      );

/**
 * A whole number in a range. A fractional number and an out-of-range one
 * are different errors, because the fixes differ.
 */
const integerIn =
  (min: number, max: number) =>
  (path: ErrorPath, value: unknown): R<number> => {
    if (typeof value !== 'number') {
      return fail(
        structuralError(path, { kind: 'wrong-type', expected: 'a number', found: jsonTypeName(value) }),
      );
    }
    if (!Number.isInteger(value)) {
      return fail(structuralError(path, { kind: 'not-an-integer', value }));
    }
    return value >= min && value <= max
      ? E.right(value)
      : fail(structuralError(path, { kind: 'number-out-of-range', value, min, max }));
  };

/**
 * A branded whole number: the range is the schema's, the brand the
 * domain's own guard, so the two are checked against each other.
 */
const brandedInteger =
  <Value extends number>(min: number, max: number, isValue: (value: number) => value is Value) =>
  (path: ErrorPath, value: unknown): R<Value> => {
    const parsed = integerIn(min, max)(path, value);
    if (E.isLeft(parsed)) {
      return parsed;
    }
    if (!isValue(parsed.right)) {
      throw new Error(`Schema range ${String(min)} to ${String(max)} disagrees with the domain`);
    }
    return E.right(parsed.right);
  };

/**
 * One of a fixed vocabulary of strings.
 */
const enumValue =
  <Value extends string>(allowed: readonly Value[]) =>
  (path: ErrorPath, value: unknown): R<Value> => {
    const text = stringValue(path, value);
    if (E.isLeft(text)) {
      return text;
    }
    const found = allowed.find((candidate) => candidate === text.right);
    return found === undefined
      ? fail(structuralError(path, { kind: 'invalid-value', value: text.right, allowed }))
      : E.right(found);
  };

/**
 * An identifier: a track id, a clip name, a preset name, or a reference to
 * one, all the one pattern.
 */
const identifierValue = (path: ErrorPath, value: unknown): R<Identifier> => {
  const text = stringValue(path, value);
  if (E.isLeft(text)) {
    return text;
  }
  return isIdentifier(text.right)
    ? E.right(text.right)
    : fail(structuralError(path, { kind: 'invalid-identifier', value: text.right }));
};

/**
 * The name an element's path carries, when the author stated one as a
 * string: `sections[2] ("chorus")`, because an index alone makes the
 * author count.
 */
const elementPath = (path: ErrorPath, value: unknown, field: string): ErrorPath => {
  const name = isRecord(value) ? value[field] : undefined;
  const parent = path.slice(0, path.lastIndexOf('['));
  const index = Number(path.slice(path.lastIndexOf('[') + 1, -1));
  return typeof name === 'string' && name !== '' ? namedIndexPath(parent, index, name) : path;
};

/**
 * An object keyed by identifier within a count limit, each entry parsed
 * at its own name. Over the limit, nothing is read.
 */
const namedRecord = <Value>(
  unit: string,
  min: number,
  max: number,
  parse: (path: ErrorPath, name: Identifier, value: unknown) => R<Value>,
) => (path: ErrorPath, value: unknown): R<readonly Value[]> => {
  const record = recordValue(path, value);
  if (E.isLeft(record)) {
    return record;
  }
  const keys = Object.keys(record.right);
  const counted = countError(path, unit, keys.length, min, max);
  if (counted.length > 0) {
    return build(counted, () => []);
  }
  return sequenceResults(
    keys.map((key) =>
      isIdentifier(key)
        ? parse(at(path, key), key, record.right[key])
        : fail<Value>(structuralError(path, { kind: 'invalid-identifier', value: key })),
    ),
  );
};

/**
 * Clip assignments: track id to clip name, at most one per track because
 * an object states a field once, and at most eight tracks.
 */
const assignments = namedRecord<DocumentAssignment>('clip assignments', 0, 8, (path, track, value) => {
  const clip = identifierValue(path, value);
  return E.isRight(clip) ? E.right({ track, clip: clip.right }) : clip;
});

/**
 * A percent field with a default, as mixer and effects state them.
 */
const percentField = (
  path: ErrorPath,
  record: Readonly<Record<string, unknown>>,
  field: string,
  fallback: Percent,
): R<Percent> => {
  const parsed = optional(path, record, field, brandedInteger(0, 100, isPercent));
  return E.isRight(parsed) ? E.right(O.getOrElse(() => fallback)(parsed.right)) : parsed;
};

/**
 * Mixer settings, every field defaulted as `docs/json-format.md` section 3
 * states.
 */
const mixer = (path: ErrorPath, value: unknown): R<MixerSettings> => {
  const record = recordValue(path, value);
  if (E.isLeft(record)) {
    return record;
  }
  const defaults = defaultMixer();
  const volume = percentField(path, record.right, 'volume', defaults.volume);
  const pan = optional(path, record.right, 'pan', brandedInteger(-100, 100, isPan));
  const state = optional(
    path,
    record.right,
    'state',
    enumValue<MixerState>(['on', 'muted', 'solo']),
  );
  const delaySend = percentField(path, record.right, 'delaySend', defaults.delaySend);
  const reverbSend = percentField(path, record.right, 'reverbSend', defaults.reverbSend);
  return build(
    [
      ...unknownFields(path, record.right, ['volume', 'pan', 'state', 'delaySend', 'reverbSend']),
      ...errorsOf(volume, pan, state, delaySend, reverbSend),
    ],
    () => ({
      volume: proven(valueOf(volume)),
      pan: O.getOrElse((): Pan => defaults.pan)(proven(valueOf(pan))),
      state: O.getOrElse((): MixerState => defaults.state)(proven(valueOf(state))),
      delaySend: proven(valueOf(delaySend)),
      reverbSend: proven(valueOf(reverbSend)),
    }),
  );
};

const CHIP_ROLES: readonly ChipRole[] = ['lead', 'harmony', 'arp', 'bass', 'pad', 'noise', 'other'];

/**
 * One track. Only `drums` changes behavior: a preset on the drum track
 * and a chip track without one are each their own error, exactly as the
 * schema's conditional states them.
 */
const track = (rawPath: ErrorPath, value: unknown): R<DocumentTrack> => {
  const path = elementPath(rawPath, value, 'id');
  const record = recordValue(path, value);
  if (E.isLeft(record)) {
    return record;
  }
  const id = required(path, record.right, 'id', identifierValue);
  const role = required(
    path,
    record.right,
    'role',
    enumValue<TrackRole>([...CHIP_ROLES, 'drums']),
  );
  const name = optional(path, record.right, 'name', boundedString(1, 60));
  const settings = optional(path, record.right, 'mixer', mixer);
  const preset = optional(path, record.right, 'preset', identifierValue);
  const statedRole = valueOf(role);
  const voiceErrors: readonly SongError[] = O.isNone(statedRole)
    ? []
    : statedRole.value === 'drums'
      ? Object.hasOwn(record.right, 'preset')
        ? [structuralError(path, { kind: 'preset-on-drum-track' })]
        : []
      : Object.hasOwn(record.right, 'preset')
        ? []
        : [structuralError(path, { kind: 'chip-track-missing-preset' })];
  return build(
    [
      ...unknownFields(path, record.right, ['id', 'role', 'name', 'mixer', 'preset']),
      ...errorsOf(id, role, name, settings, preset),
      ...voiceErrors,
    ],
    () => {
      const stated = proven(statedRole);
      return {
        id: proven(valueOf(id)),
        name: proven(valueOf(name)),
        mixer: O.getOrElse(defaultMixer)(proven(valueOf(settings))),
        voice:
          stated === 'drums'
            ? { kind: 'drums' as const }
            : {
                kind: 'chip' as const,
                role: stated,
                preset: proven(proven(valueOf(preset))),
              },
      };
    },
  );
};

/**
 * One drum lane: a step string, or one string per bar. Length against the
 * meter is semantic; the schema's 2 to 512 characters is here.
 */
const drumLane = (path: ErrorPath, value: unknown): R<string | readonly string[]> =>
  Array.isArray(value)
    ? arrayOf('step strings', 1, 32, (itemPath, item) => boundedString(2, 512)(itemPath, item))(
        path,
        value,
      )
    : typeof value === 'string'
      ? boundedString(2, 512)(path, value)
      : fail(
          structuralError(path, {
            kind: 'wrong-type',
            expected: 'a step string or an array of them',
            found: jsonTypeName(value),
          }),
        );


/**
 * The lanes of a drum clip: at least one of the twelve sounds, each lane
 * read at its sound's name. Over the count, nothing is read.
 */
const drumLanes = (
  path: ErrorPath,
  value: unknown,
): R<readonly { readonly sound: DrumSound; readonly lane: string | readonly string[] }[]> => {
  const stepsPath = at(path, 'steps');
  const record = recordValue(stepsPath, value);
  if (E.isLeft(record)) {
    return record;
  }
  const sounds = Object.keys(record.right);
  const counted = countError(stepsPath, 'drum lanes', sounds.length, 1, 12);
  if (counted.length > 0) {
    return build(counted, () => []);
  }
  return sequenceResults(
    sounds.map((sound) => {
      const known = DRUM_SOUNDS.find((candidate) => candidate === sound);
      if (known === undefined) {
        return fail<{ readonly sound: DrumSound; readonly lane: string | readonly string[] }>(
          structuralError(at(stepsPath, sound), { kind: 'unknown-drum-sound', sound }),
        );
      }
      const lane = drumLane(at(stepsPath, sound), record.right[sound]);
      return E.isRight(lane) ? E.right({ sound: known, lane: lane.right }) : lane;
    }),
  );
};

/**
 * One clip: bars, and notes or steps, never both and never neither. An
 * unknown drum sound is named as one, with the twelve sounds in the
 * message, rather than as a generic unknown field.
 */
const clip = (path: ErrorPath, id: Identifier, value: unknown): R<DocumentClip> => {
  const record = recordValue(path, value);
  if (E.isLeft(record)) {
    return record;
  }
  const bars = required(path, record.right, 'bars', brandedInteger(1, 32, isBarCount));
  const hasNotes = Object.hasOwn(record.right, 'notes');
  const hasSteps = Object.hasOwn(record.right, 'steps');
  const kindErrors: readonly SongError[] =
    hasNotes === hasSteps
      ? [structuralError(path, { kind: hasNotes ? 'clip-both-kinds' : 'clip-no-kind' })]
      : [];
  const notes = hasNotes && !hasSteps
    ? optional(path, record.right, 'notes', boundedString(1, 10000))
    : E.right(O.none);
  const lanes = hasSteps && !hasNotes ? drumLanes(path, record.right['steps']) : E.right([]);
  return build(
    [
      ...unknownFields(path, record.right, ['bars', 'notes', 'steps']),
      ...errorsOf(bars, notes, lanes),
      ...kindErrors,
    ],
    () => ({
      id,
      bars: proven(valueOf(bars)),
      content: hasNotes
        ? { kind: 'note' as const, notes: proven(proven(valueOf(notes))) }
        : { kind: 'drum' as const, lanes: proven(valueOf(lanes)) },
    }),
  );
};

/**
 * An envelope: values within their range, at most 128 frames, and an
 * optional loop start. Whether the loop stays inside the values is a
 * semantic rule, so it is not judged here.
 */
const envelope = <Value>(
  parseValue: (path: ErrorPath, value: unknown) => R<Value>,
) => (path: ErrorPath, value: unknown): R<Envelope<Value>> => {
  const record = recordValue(path, value);
  if (E.isLeft(record)) {
    return record;
  }
  const values = required(
    path,
    record.right,
    'values',
    arrayOf('envelope frames', 1, 128, (itemPath, item) => parseValue(itemPath, item)),
  );
  const loopStart = optional(path, record.right, 'loopStart', integerIn(0, 127));
  return build(
    [...unknownFields(path, record.right, ['values', 'loopStart']), ...errorsOf(values, loopStart)],
    () => ({ values: proven(valueOf(values)), loopStart: proven(valueOf(loopStart)) }),
  );
};

/**
 * A duty cycle: one of the four, as a number.
 */
const duty = (path: ErrorPath, value: unknown): R<DutyCycle> => {
  if (typeof value !== 'number') {
    return fail(
      structuralError(path, { kind: 'wrong-type', expected: 'a number', found: jsonTypeName(value) }),
    );
  }
  return isDutyCycle(value)
    ? E.right(value)
    : fail(structuralError(path, { kind: 'invalid-duty', value }));
};

/**
 * One custom preset, defaults applied: pulse duty 50, arpeggio two frames
 * per step, vibrato as section 7 states. Duty and its envelope are pulse
 * only.
 */
const preset = (path: ErrorPath, name: Identifier, value: unknown): R<Preset> => {
  const record = recordValue(path, value);
  if (E.isLeft(record)) {
    return record;
  }
  const waveform = required(
    path,
    record.right,
    'waveform',
    enumValue(['pulse', 'triangle', 'noise'] as const),
  );
  const stated = valueOf(waveform);
  /** The error a pulse-only field earns on another waveform. */
  const pulseOnly = (field: string): readonly SongError[] =>
    O.isSome(stated) && stated.value !== 'pulse' && Object.hasOwn(record.right, field)
      ? [structuralError(at(path, field), { kind: 'duty-on-non-pulse', field, waveform: stated.value })]
      : [];
  const isPulse = O.isSome(stated) && stated.value === 'pulse';
  const dutyValue = isPulse ? optional(path, record.right, 'duty', duty) : E.right(O.none);
  const dutyEnvelope = isPulse
    ? optional(path, record.right, 'dutyEnvelope', envelope(duty))
    : E.right(O.none);
  const volumeEnvelope = optional(
    path,
    record.right,
    'volumeEnvelope',
    envelope(integerIn(0, 15)),
  );
  const pitchEnvelope = optional(
    path,
    record.right,
    'pitchEnvelope',
    envelope(integerIn(-2400, 2400)),
  );
  const arpeggio = optional(path, record.right, 'arpeggio', (itemPath, item) => {
    const inner = recordValue(itemPath, item);
    if (E.isLeft(inner)) {
      return inner;
    }
    const semitones = required(
      itemPath,
      inner.right,
      'semitones',
      arrayOf('arpeggio offsets', 2, 16, (p, v) => integerIn(-24, 24)(p, v)),
    );
    const frames = optional(itemPath, inner.right, 'framesPerStep', integerIn(1, 30));
    return build(
      [...unknownFields(itemPath, inner.right, ['semitones', 'framesPerStep']), ...errorsOf(semitones, frames)],
      () => ({
        semitones: proven(valueOf(semitones)),
        framesPerStep: O.getOrElse(() => 2)(proven(valueOf(frames))),
      }),
    );
  });
  const vibrato = optional(path, record.right, 'vibrato', (itemPath, item) => {
    const inner = recordValue(itemPath, item);
    if (E.isLeft(inner)) {
      return inner;
    }
    const delay = optional(itemPath, inner.right, 'delayFrames', integerIn(0, 240));
    const rate = optional(itemPath, inner.right, 'rateHz', (p, v): R<number> =>
      typeof v !== 'number'
        ? fail(structuralError(p, { kind: 'wrong-type', expected: 'a number', found: jsonTypeName(v) }))
        : Number.isFinite(v) && v >= 0.5 && v <= 12
          ? E.right(v)
          : fail(structuralError(p, { kind: 'number-out-of-range', value: v, min: 0.5, max: 12 })),
    );
    const depth = optional(itemPath, inner.right, 'depthCents', integerIn(1, 200));
    return build(
      [
        ...unknownFields(itemPath, inner.right, ['delayFrames', 'rateHz', 'depthCents']),
        ...errorsOf(delay, rate, depth),
      ],
      () => ({
        delayFrames: O.getOrElse(() => 12)(proven(valueOf(delay))),
        rateHz: O.getOrElse(() => 5.5)(proven(valueOf(rate))),
        depthCents: O.getOrElse(() => 35)(proven(valueOf(depth))),
      }),
    );
  });
  return build(
    [
      ...unknownFields(path, record.right, [
        'waveform', 'duty', 'volumeEnvelope', 'pitchEnvelope', 'dutyEnvelope', 'arpeggio', 'vibrato',
      ]),
      ...errorsOf(waveform, dutyValue, dutyEnvelope, volumeEnvelope, pitchEnvelope, arpeggio, vibrato),
      ...pulseOnly('duty'),
      ...pulseOnly('dutyEnvelope'),
    ],
    () => {
      const kind = proven(stated);
      return {
        name,
        voice:
          kind === 'pulse'
            ? {
                kind: 'pulse' as const,
                duty: O.getOrElse((): DutyCycle => 50)(proven(valueOf(dutyValue))),
                dutyEnvelope: proven(valueOf(dutyEnvelope)),
              }
            : { kind },
        volumeEnvelope: proven(valueOf(volumeEnvelope)),
        pitchEnvelope: proven(valueOf(pitchEnvelope)),
        arpeggio: proven(valueOf(arpeggio)),
        vibrato: proven(valueOf(vibrato)),
      };
    },
  );
};

/**
 * One override: a bar, a track, and a clip or `null`.
 */
const override = (path: ErrorPath, value: unknown): R<DocumentOverride> => {
  const record = recordValue(path, value);
  if (E.isLeft(record)) {
    return record;
  }
  const bar = required(path, record.right, 'bar', brandedInteger(1, 64, isBarNumber));
  const trackId = required(path, record.right, 'track', identifierValue);
  const clipName = required(path, record.right, 'clip', (p, v): R<Option<Identifier>> => {
    if (v === null) {
      return E.right(O.none);
    }
    const parsed = identifierValue(p, v);
    return E.isRight(parsed) ? E.right(O.some(parsed.right)) : parsed;
  });
  return build(
    [...unknownFields(path, record.right, ['bar', 'track', 'clip']), ...errorsOf(bar, trackId, clipName)],
    () => ({
      bar: proven(valueOf(bar)),
      track: proven(valueOf(trackId)),
      clip: proven(valueOf(clipName)),
    }),
  );
};

/**
 * One section, its path carrying the author's name.
 */
const section = (rawPath: ErrorPath, value: unknown): R<DocumentSection> => {
  const path = elementPath(rawPath, value, 'name');
  const record = recordValue(path, value);
  if (E.isLeft(record)) {
    return record;
  }
  const name = required(path, record.right, 'name', boundedString(1, 60));
  const bars = required(path, record.right, 'bars', brandedInteger(1, 64, isBarCount));
  const chords = optional(
    path,
    record.right,
    'chords',
    arrayOf('chord bars', 1, 64, (p, v) => stringValue(p, v)),
  );
  const clips = optional(path, record.right, 'clips', assignments);
  const overrides = optional(
    path,
    record.right,
    'overrides',
    arrayOf('overrides', 0, 128, (p, v) => override(p, v)),
  );
  return build(
    [
      ...unknownFields(path, record.right, ['name', 'bars', 'chords', 'clips', 'overrides']),
      ...errorsOf(name, bars, chords, clips, overrides),
    ],
    () => ({
      path,
      name: proven(valueOf(name)),
      bars: proven(valueOf(bars)),
      chords: proven(valueOf(chords)),
      clips: O.getOrElse((): readonly DocumentAssignment[] => [])(proven(valueOf(clips))),
      overrides: O.getOrElse((): readonly DocumentOverride[] => [])(proven(valueOf(overrides))),
    }),
  );
};


/**
 * One sequence instance: a bare section name, or an object stating the
 * section and this appearance's exceptions.
 */
const instance = (path: ErrorPath, value: unknown): R<DocumentInstance> => {
  if (typeof value === 'string') {
    const name = boundedString(1, 60)(path, value);
    return E.isRight(name)
      ? E.right({ path, section: name.right, name: O.none, overrides: [], silencedTracks: [] })
      : name;
  }
  const record = recordValue(path, value);
  if (E.isLeft(record)) {
    return record;
  }
  const sectionName = required(path, record.right, 'section', boundedString(1, 60));
  const name = optional(path, record.right, 'name', boundedString(1, 60));
  const overrides = optional(
    path,
    record.right,
    'overrides',
    arrayOf('overrides', 0, 128, (p, v) => override(p, v)),
  );
  const silenced = optional(
    path,
    record.right,
    'silencedTracks',
    arrayOf('silenced tracks', 0, 8, (p, v) => identifierValue(p, v)),
  );
  return build(
    [
      ...unknownFields(path, record.right, ['section', 'name', 'overrides', 'silencedTracks']),
      ...errorsOf(sectionName, name, overrides, silenced),
    ],
    () => ({
      path,
      section: proven(valueOf(sectionName)),
      name: proven(valueOf(name)),
      overrides: O.getOrElse((): readonly DocumentOverride[] => [])(proven(valueOf(overrides))),
      silencedTracks: O.getOrElse((): readonly Identifier[] => [])(proven(valueOf(silenced))),
    }),
  );
};

/**
 * One scene, its path carrying the author's name.
 */
const scene = (rawPath: ErrorPath, value: unknown): R<DocumentScene> => {
  const path = elementPath(rawPath, value, 'name');
  const record = recordValue(path, value);
  if (E.isLeft(record)) {
    return record;
  }
  const name = required(path, record.right, 'name', boundedString(1, 60));
  const clips = required(path, record.right, 'clips', assignments);
  return build(
    [...unknownFields(path, record.right, ['name', 'clips']), ...errorsOf(name, clips)],
    () => ({ path, name: proven(valueOf(name)), clips: proven(valueOf(clips)) }),
  );
};

/**
 * Send delay and reverb, defaulted as section 7 states. The master
 * limiter is always on and has no field.
 */
const effects = (path: ErrorPath, value: unknown): R<Effects> => {
  const record = recordValue(path, value);
  if (E.isLeft(record)) {
    return record;
  }
  const defaults = defaultEffects();
  const delay = optional(path, record.right, 'delay', (itemPath, item) => {
    const inner = recordValue(itemPath, item);
    if (E.isLeft(inner)) {
      return inner;
    }
    const division = optional(
      itemPath,
      inner.right,
      'division',
      enumValue<DelayDivision>(['4n', '8n', '8n.', '16n', '8t']),
    );
    const feedback = percentField(itemPath, inner.right, 'feedback', defaults.delay.feedback);
    const level = percentField(itemPath, inner.right, 'level', defaults.delay.level);
    return build(
      [...unknownFields(itemPath, inner.right, ['division', 'feedback', 'level']), ...errorsOf(division, feedback, level)],
      () => ({
        division: O.getOrElse((): DelayDivision => defaults.delay.division)(proven(valueOf(division))),
        feedback: proven(valueOf(feedback)),
        level: proven(valueOf(level)),
      }),
    );
  });
  const reverb = optional(path, record.right, 'reverb', (itemPath, item) => {
    const inner = recordValue(itemPath, item);
    if (E.isLeft(inner)) {
      return inner;
    }
    const size = percentField(itemPath, inner.right, 'size', defaults.reverb.size);
    const level = percentField(itemPath, inner.right, 'level', defaults.reverb.level);
    return build(
      [...unknownFields(itemPath, inner.right, ['size', 'level']), ...errorsOf(size, level)],
      () => ({ size: proven(valueOf(size)), level: proven(valueOf(level)) }),
    );
  });
  return build(
    [...unknownFields(path, record.right, ['delay', 'reverb']), ...errorsOf(delay, reverb)],
    () => ({
      delay: O.getOrElse(() => defaults.delay)(proven(valueOf(delay))),
      reverb: O.getOrElse(() => defaults.reverb)(proven(valueOf(reverb))),
    }),
  );
};

const ROOT_FIELDS: readonly string[] = [
  '$schema', 'format', 'formatVersion', 'title', 'author', 'comment', 'tempo', 'timeSignature', 'key',
  'swing', 'drumKit', 'tracks', 'presets', 'clips', 'sections', 'sequence', 'scenes', 'effects',
];

/**
 * The gate before the shape: this is a Kvadrat song, of a version this
 * build reads. A newer file is refused here, naming both versions, rather
 * than judged field by field against a schema it was never written to;
 * that is why the version error is semantic (section 9, rule 1) where the
 * schema can only state a constant.
 */
const formatGate = (record: Readonly<Record<string, unknown>>): readonly SongError[] => {
  const format = required('', record, 'format', stringValue);
  const formatErrors =
    E.isRight(format) && format.right !== 'kvadrat'
      ? [structuralError('format', { kind: 'invalid-format', value: format.right })]
      : [];
  return [...errorsOf(format), ...formatErrors, ...versionGate(record)];
};

/**
 * The stated `formatVersion` judged before the shape, as its semantic
 * error, absent when this build reads it. A document stating the
 * pre-semver integer `version` instead gets the legacy error naming
 * the migration, because that is the author's actual situation; a
 * document stating neither gets the ordinary missing-field error.
 */
const versionGate = (record: Readonly<Record<string, unknown>>): readonly SongError[] => {
  if ('formatVersion' in record) {
    const parsed = parseJsonFormatVersion(record['formatVersion']);
    return E.isLeft(parsed) ? [semanticError('formatVersion', parsed.left)] : [];
  }
  const legacy = record['version'];
  return typeof legacy === 'number'
    ? [semanticError('formatVersion', { kind: 'json-format-version-legacy', found: legacy })]
    : errorsOf(required('', record, 'formatVersion', stringValue));
};

/**
 * Layer 2 of `docs/json-format.md` section 8, whole: the schema mirrored
 * by hand (ADR 0012), independent errors collected, count limits judged
 * before anything large is built, defaults applied, and notation left as
 * text for the layer that knows the meter. The time signature and key are
 * read here because they are patterns, and everything bar-shaped waits
 * for the meter they establish.
 */
export const parseSongDocument = (
  record: Readonly<Record<string, unknown>>,
): R<SongDocument> => {
  const gate = formatGate(record);
  if (gate.length > 0) {
    return build(gate, () => {
      throw new Error('A refused format gate built a document');
    });
  }
  // An editor hint pointing at the schema: judged as the schema states
  // it, then ignored, because which schema an editor fetched is not
  // part of the song.
  const editorHint = optional('', record, '$schema', boundedString(0, 512));
  const title = required('', record, 'title', boundedString(1, 120));
  const author = optional('', record, 'author', boundedString(1, 120));
  const comment = optional('', record, 'comment', boundedString(0, 2000));
  const tempo = required('', record, 'tempo', brandedInteger(40, 240, isTempo));
  const timeSignature = optional('', record, 'timeSignature', (path, value) => {
    const text = stringValue(path, value);
    return E.isRight(text) ? parseTimeSignatureString(path, text.right) : text;
  });
  const key = optional('', record, 'key', (path, value) => {
    const text = stringValue(path, value);
    return E.isRight(text) ? parseKeyName(path, text.right) : text;
  });
  const swing = optional('', record, 'swing', brandedInteger(0, 100, isSwing));
  const drumKit = optional('', record, 'drumKit', enumValue<DrumKit>(['acoustic', 'electronic']));
  const tracks = required('', record, 'tracks', arrayOf('tracks', 1, 8, (p, v) => track(p, v)));
  const presets = optional(
    '',
    record,
    'presets',
    namedRecord('custom presets', 0, 192, (p, name, v) => preset(p, name, v)),
  );
  const clips = required(
    '',
    record,
    'clips',
    namedRecord('clips', 1, 256, (p, id, v) => clip(p, id, v)),
  );
  const sections = required(
    '',
    record,
    'sections',
    arrayOf('sections', 1, 64, (p, v) => section(p, v)),
  );
  const sequence = optional('', record, 'sequence', arrayOf('sequence instances', 1, 512, (p, v) => instance(p, v)));
  const scenes = optional('', record, 'scenes', arrayOf('scenes', 0, 32, (p, v) => scene(p, v)));
  const statedEffects = optional('', record, 'effects', effects);
  return build(
    [
      ...unknownFields('', record, ROOT_FIELDS),
      ...errorsOf(
        editorHint, title, author, comment, tempo, timeSignature, key, swing, drumKit, tracks,
        presets, clips, sections, sequence, scenes, statedEffects,
      ),
    ],
    () => ({
      title: proven(valueOf(title)),
      author: proven(valueOf(author)),
      comment: proven(valueOf(comment)),
      tempo: proven(valueOf(tempo)),
      timeSignature: O.getOrElse(() => DEFAULT_TIME_SIGNATURE)(proven(valueOf(timeSignature))),
      key: proven(valueOf(key)),
      swing: O.getOrElse((): Swing => provenSwingZero())(proven(valueOf(swing))),
      drumKit: O.getOrElse((): DrumKit => 'acoustic')(proven(valueOf(drumKit))),
      tracks: proven(valueOf(tracks)),
      presets: O.getOrElse((): readonly Preset[] => [])(proven(valueOf(presets))),
      clips: proven(valueOf(clips)),
      sections: proven(valueOf(sections)),
      sequence: proven(valueOf(sequence)),
      scenes: O.getOrElse((): readonly DocumentScene[] => [])(proven(valueOf(scenes))),
      effects: O.getOrElse(defaultEffects)(proven(valueOf(statedEffects))),
    }),
  );
};

/**
 * Straight sixteenths, the swing a song that states none has.
 */
const provenSwingZero = (): Swing => {
  const zero = 0;
  if (!isSwing(zero)) {
    throw new Error('Zero was not a swing');
  }
  return zero;
};
