import type {
  FactoryPresetCategory,
  FactoryPresetEntry,
} from '@kvadrat/audio-core/factory-presets';
import type { Command } from '@kvadrat/domain/commands';
import type { DomainError } from '@kvadrat/domain/errors';
import type {
  Arpeggio,
  DutyCycle,
  Envelope,
  Preset,
  PresetSlotState,
  Vibrato,
} from '@kvadrat/domain/preset';
import {
  DUTY_CYCLES,
  parseArpeggio,
  parseDutyEnvelope,
  parsePitchEnvelope,
  parseVibrato,
  parseVolumeEnvelope,
} from '@kvadrat/domain/preset';
import type { Identifier, PresetSlot } from '@kvadrat/domain/primitives';
import { isPresetSlot, parseIdentifier } from '@kvadrat/domain/primitives';
import type { Project } from '@kvadrat/domain/project';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import { pipe } from 'fp-ts/lib/function.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

/**
 * The preset browser and editor, purely: the 256 slots read for a
 * screen, envelope geometry over the domain's exact frame arrays, and
 * every edit stated as a whole preset for the domain's own
 * `set-preset-slot` command. Nothing here invents a second model: an
 * envelope is one value per 1/60-second frame with an optional loop
 * start, exactly as the domain stores it, so a drag paints frames and
 * never fits a curve the song would not play. Values a gesture states
 * go back through the domain parsers, and a refusal is the domain's
 * error as data, never a value quietly repaired here.
 *
 * A category is catalog metadata, not project data (the factory
 * module states so): a slot carries one only while its preset is a
 * factory preset whole, name and numbers alike. Editing a factory
 * slot - allowed, slots are not protected - drops the filing rather
 * than claiming a category for a sound nobody filed.
 */

/** Which envelope an editor surface stands on. */
export type EnvelopeKind = 'volume' | 'pitch' | 'duty';

/** How the browser files the slots: every slot, a state, or a category. */
export type SlotFilter =
  | 'all'
  | 'occupied'
  | 'empty'
  | 'custom'
  | FactoryPresetCategory;

/**
 * One slot as the browser states it: its number, what it holds, the
 * factory category while it holds a factory preset whole, and the
 * chip tracks naming it, so clearing a referenced slot can say what
 * falls silent.
 */
export type PresetSlotView = {
  readonly slot: PresetSlot;
  readonly state: PresetSlotState;
  readonly category: Option<FactoryPresetCategory>;
  readonly usedBy: readonly TrackIndex[];
};

/** One frame a drag painted: which frame, and the value stated there. */
export type FrameEdit = {
  readonly frame: number;
  readonly value: number;
};

/** Why a duplicate cannot be stated, as data a screen can word. */
export type DuplicateRefusal =
  | { readonly kind: 'empty-slot'; readonly slot: PresetSlot }
  | { readonly kind: 'no-empty-slot' };

/**
 * Brands a slot a list position here has already proven: a project
 * carries exactly the 256 slots, in order. Reaching the throw is a
 * programmer bug.
 */
const slotOfProven = (value: number): PresetSlot => {
  if (!isPresetSlot(value)) {
    throw new Error(`Proven preset slot was not a slot: ${String(value)}`);
  }
  return value;
};

/** Whether two options of plain data state the same thing. */
const sameOption = <T>(same: (a: T, b: T) => boolean) =>
  (a: Option<T>, b: Option<T>): boolean =>
    O.isNone(a) ? O.isNone(b) : O.isSome(b) && same(a.value, b.value);

/** Whether two envelopes hold the same frames and the same loop. */
const sameEnvelope = (a: Envelope<number>, b: Envelope<number>): boolean =>
  a.values.length === b.values.length &&
  a.values.every((value, index) => value === b.values[index]) &&
  sameOption<number>((x, y) => x === y)(a.loopStart, b.loopStart);

/**
 * Whether two presets are the same preset whole. Written out field by
 * field rather than serialized, so a new preset field is a compile
 * question here instead of a silent omission in a string.
 */
const samePreset = (a: Preset, b: Preset): boolean =>
  a.name === b.name &&
  a.voice.kind === b.voice.kind &&
  (a.voice.kind !== 'pulse' ||
    (b.voice.kind === 'pulse' &&
      a.voice.duty === b.voice.duty &&
      sameOption(sameEnvelope)(a.voice.dutyEnvelope, b.voice.dutyEnvelope))) &&
  sameOption(sameEnvelope)(a.volumeEnvelope, b.volumeEnvelope) &&
  sameOption(sameEnvelope)(a.pitchEnvelope, b.pitchEnvelope) &&
  sameOption<Arpeggio>(
    (x, y) =>
      x.framesPerStep === y.framesPerStep &&
      x.semitones.length === y.semitones.length &&
      x.semitones.every((value, index) => value === y.semitones[index]),
  )(a.arpeggio, b.arpeggio) &&
  sameOption<Vibrato>(
    (x, y) =>
      x.delayFrames === y.delayFrames && x.rateHz === y.rateHz && x.depthCents === y.depthCents,
  )(a.vibrato, b.vibrato);

/** All 256 slots of a project, in slot order, filed and referenced. */
export const presetSlotViews = (
  project: Project,
  entries: readonly FactoryPresetEntry[],
): readonly PresetSlotView[] =>
  project.presets.map((state, index) => ({
    slot: slotOfProven(index),
    state,
    category:
      state.kind === 'occupied'
        ? pipe(
            O.fromNullable(entries.find((entry) => samePreset(entry.preset, state.preset))),
            O.map((entry) => entry.category),
          )
        : O.none,
    usedBy: project.tracks.flatMap((track) =>
      track.kind === 'chip' && track.preset === index ? [track.index] : [],
    ),
  }));

/** A preset's voice in words: the duty stated only where duty exists. */
export const voiceLabel = (preset: Preset): string =>
  preset.voice.kind === 'pulse'
    ? `pulse ${String(preset.voice.duty)}%`
    : preset.voice.kind;

/** Whether a slot stands under one filing. */
const underFilter = (view: PresetSlotView, filter: SlotFilter): boolean => {
  switch (filter) {
    case 'all':
      return true;
    case 'occupied':
      return view.state.kind === 'occupied';
    case 'empty':
      return view.state.kind === 'empty';
    case 'custom':
      return view.state.kind === 'occupied' && O.isNone(view.category);
    case 'lead':
    case 'arp':
    case 'bass':
    case 'pad':
    case 'pluck':
    case 'fx':
    case 'percussion':
      return O.isSome(view.category) && view.category.value === filter;
  }
};

/**
 * The slots a search and a filing leave standing. The search reads
 * the slot number, the name, the voice, and the category, case
 * folded, as one substring: a browser over 256 slots, not a query
 * language. An empty search states no search.
 */
export const filterPresetSlots = (
  views: readonly PresetSlotView[],
  query: string,
  filter: SlotFilter,
): readonly PresetSlotView[] => {
  const wanted = query.trim().toLowerCase();
  return views.filter((view) => {
    if (!underFilter(view, filter)) {
      return false;
    }
    if (wanted === '') {
      return true;
    }
    const words =
      view.state.kind === 'occupied'
        ? `${String(view.slot)} ${view.state.preset.name} ${voiceLabel(view.state.preset)} ${
            O.isSome(view.category) ? view.category.value : 'custom'
          }`
        : `${String(view.slot)} empty`;
    // A stated number names its slot exactly, so 20 never also
    // returns 200; anything else is a substring over the words.
    return Number.isInteger(Number(wanted)) && wanted !== '' && String(Number(wanted)) === wanted
      ? view.slot === Number(wanted)
      : words.toLowerCase().includes(wanted);
  });
};

/** The envelopes a voice can carry: duty belongs to the pulse alone. */
export const envelopeKindsFor = (preset: Preset): readonly EnvelopeKind[] =>
  preset.voice.kind === 'pulse' ? ['volume', 'pitch', 'duty'] : ['volume', 'pitch'];

/**
 * One envelope of a preset as plain frames, absent where the preset
 * states none or the voice cannot carry the kind. Duty frames are
 * their percent numbers here; stating them back goes through the
 * domain parser, which accepts the four cycles and nothing else.
 */
export const envelopeOf = (preset: Preset, kind: EnvelopeKind): Option<Envelope<number>> => {
  switch (kind) {
    case 'volume':
      return preset.volumeEnvelope;
    case 'pitch':
      return preset.pitchEnvelope;
    case 'duty':
      return preset.voice.kind === 'pulse' ? preset.voice.dutyEnvelope : O.none;
  }
};

/** The domain's bound for one envelope kind, with its unit in words. */
export const envelopeRange = (
  kind: EnvelopeKind,
): { readonly min: number; readonly max: number; readonly unit: string } => {
  switch (kind) {
    case 'volume':
      return { min: 0, max: 15, unit: 'level' };
    case 'pitch':
      return { min: -2400, max: 2400, unit: 'cents' };
    case 'duty':
      return { min: 12.5, max: 75, unit: 'percent' };
  }
};

/** A number held inside a bound, for pointer readings alone. */
const clamped = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/**
 * The frame a pointer stands in: frames tile the width evenly,
 * whatever their count, and a pointer past either edge names the
 * frame at that edge rather than a frame that does not stand.
 */
export const frameAtPixels = (x: number, width: number, count: number): number =>
  width <= 0 || count <= 0
    ? 0
    : clamped(Math.floor((x / width) * count), 0, count - 1);

/**
 * The value a pointer height states. Volume is a whole 4-bit level,
 * duty one of the four real cycles (the nearest band, never a duty
 * between them), and pitch ten cents a drag step: a drag is a shape,
 * and the numeric field beside it states one cent exactly.
 */
export const valueAtPixels = (kind: EnvelopeKind, y: number, height: number): number => {
  const range = envelopeRange(kind);
  const fraction = height <= 0 ? 0 : clamped(1 - y / height, 0, 1);
  const raw = range.min + fraction * (range.max - range.min);
  switch (kind) {
    case 'volume':
      return Math.round(raw);
    case 'pitch':
      return clamped(Math.round(raw / 10) * 10, range.min, range.max);
    case 'duty': {
      const band = clamped(Math.floor(fraction * DUTY_CYCLES.length), 0, DUTY_CYCLES.length - 1);
      return DUTY_CYCLES[band] ?? 50;
    }
  }
};

/** Where a value stands in the editor's height, top the maximum. */
export const pixelsForValue = (kind: EnvelopeKind, value: number, height: number): number => {
  const range = envelopeRange(kind);
  return (1 - (clamped(value, range.min, range.max) - range.min) / (range.max - range.min)) *
    height;
};

/**
 * A drag's frames over the standing ones: stated frames take their
 * last stated value, frames that do not stand are ignored, and every
 * other frame and the length are exactly what they were. One gesture
 * is read whole here and committed as one command by the shell.
 */
export const paintFrames = (
  values: readonly number[],
  edits: readonly FrameEdit[],
): readonly number[] =>
  edits.reduce<readonly number[]>(
    (standing, edit) =>
      edit.frame < 0 || edit.frame >= standing.length
        ? standing
        : standing.map((value, index) => (index === edit.frame ? edit.value : value)),
    values,
  );

/**
 * A preset with one envelope stated or removed, judged by the domain
 * parser for the kind. A duty envelope on a triangle or noise preset
 * is refused in the domain's error shape, because the type has
 * nowhere to put one and dropping it quietly would lose an edit.
 */
export const withEnvelope = (
  preset: Preset,
  kind: EnvelopeKind,
  envelope: Option<Envelope<number>>,
): Either<DomainError, Preset> => {
  switch (kind) {
    case 'volume':
      return O.isNone(envelope)
        ? E.right({ ...preset, volumeEnvelope: O.none })
        : pipe(
            parseVolumeEnvelope(envelope.value.values, envelope.value.loopStart),
            E.map((parsed) => ({ ...preset, volumeEnvelope: O.some(parsed) })),
          );
    case 'pitch':
      return O.isNone(envelope)
        ? E.right({ ...preset, pitchEnvelope: O.none })
        : pipe(
            parsePitchEnvelope(envelope.value.values, envelope.value.loopStart),
            E.map((parsed) => ({ ...preset, pitchEnvelope: O.some(parsed) })),
          );
    case 'duty': {
      if (preset.voice.kind !== 'pulse') {
        return E.left({ kind: 'invalid-envelope', reason: 'duty belongs to a pulse preset' });
      }
      const voice = preset.voice;
      return O.isNone(envelope)
        ? E.right({ ...preset, voice: { ...voice, dutyEnvelope: O.none } })
        : pipe(
            parseDutyEnvelope(envelope.value.values, envelope.value.loopStart),
            E.map((parsed) => ({
              ...preset,
              voice: { ...voice, dutyEnvelope: O.some(parsed) },
            })),
          );
    }
  }
};

/**
 * The envelope adding one states: a firm volume that settles, a
 * pitch that stands still, a duty at the base duty. A starting
 * point to edit, never a neutral envelope pretending the author
 * wrote it - it stands only once the user asks for it.
 */
export const defaultEnvelope = (preset: Preset, kind: EnvelopeKind): Envelope<number> => {
  switch (kind) {
    case 'volume':
      return { values: [15, 13, 11, 10], loopStart: O.none };
    case 'pitch':
      return { values: [0], loopStart: O.none };
    case 'duty':
      return {
        values: [preset.voice.kind === 'pulse' ? preset.voice.duty : 50],
        loopStart: O.none,
      };
  }
};

/**
 * One more frame after the frame named, copying its value, the loop
 * start following its frame where the insert lands before it. Past
 * the domain's frame bound the parser refuses the result by name;
 * nothing is trimmed here.
 */
export const insertFrame = (envelope: Envelope<number>, after: number): Envelope<number> => {
  const at = clamped(after, 0, envelope.values.length - 1);
  const position = at + 1;
  return {
    values: [
      ...envelope.values.slice(0, position),
      envelope.values[at] ?? 0,
      ...envelope.values.slice(position),
    ],
    loopStart: pipe(
      envelope.loopStart,
      O.map((loop) => (loop >= position ? loop + 1 : loop)),
    ),
  };
};

/**
 * The frame named removed. The loop start follows its frame; deleting
 * the loop frame itself loops from the frame that takes its place, or
 * the new last frame where none does. An envelope emptied whole is
 * refused by the domain parser, not repaired here.
 */
export const deleteFrame = (envelope: Envelope<number>, frame: number): Envelope<number> => {
  const at = clamped(frame, 0, envelope.values.length - 1);
  const values = envelope.values.filter((_, index) => index !== at);
  return {
    values,
    loopStart: pipe(
      envelope.loopStart,
      O.map((loop) =>
        loop > at ? loop - 1 : loop === at ? Math.min(at, values.length - 1) : loop,
      ),
    ),
  };
};

/** An envelope with its loop start stated or removed. */
export const withLoopStart = (
  envelope: Envelope<number>,
  loopStart: Option<number>,
): Envelope<number> => ({ ...envelope, loopStart });

/**
 * A preset on another waveform, whole. Leaving the pulse drops the
 * duty and its envelope, because the type has nowhere to keep them -
 * the screen states that before the gesture, and undo holds the
 * preset that stood. Arriving at the pulse states a square with no
 * duty envelope. The standing kind changes nothing.
 */
export const withVoiceKind = (
  preset: Preset,
  kind: 'pulse' | 'triangle' | 'noise',
): Preset => {
  if (preset.voice.kind === kind) {
    return preset;
  }
  switch (kind) {
    case 'pulse':
      return { ...preset, voice: { kind: 'pulse', duty: 50, dutyEnvelope: O.none } };
    case 'triangle':
      return { ...preset, voice: { kind: 'triangle' } };
    case 'noise':
      return { ...preset, voice: { kind: 'noise' } };
  }
};

/** A pulse preset's base duty stated; another voice has no duty to state. */
export const withBaseDuty = (preset: Preset, duty: DutyCycle): Preset =>
  preset.voice.kind === 'pulse'
    ? { ...preset, voice: { ...preset.voice, duty } }
    : preset;

/** A preset with its arpeggio stated or removed, through the domain parser. */
export const withArpeggio = (
  preset: Preset,
  arpeggio: Option<Arpeggio>,
): Either<DomainError, Preset> =>
  O.isNone(arpeggio)
    ? E.right({ ...preset, arpeggio: O.none })
    : pipe(
        parseArpeggio(arpeggio.value.semitones, arpeggio.value.framesPerStep),
        E.map((parsed) => ({ ...preset, arpeggio: O.some(parsed) })),
      );

/** A preset with its vibrato stated or removed, through the domain parser. */
export const withVibrato = (
  preset: Preset,
  vibrato: Option<Vibrato>,
): Either<DomainError, Preset> =>
  O.isNone(vibrato)
    ? E.right({ ...preset, vibrato: O.none })
    : pipe(
        parseVibrato(
          vibrato.value.delayFrames,
          vibrato.value.rateHz,
          vibrato.value.depthCents,
        ),
        E.map((parsed) => ({ ...preset, vibrato: O.some(parsed) })),
      );

/**
 * A preset renamed through the identifier parser: lowercase,
 * hyphenated, at most 32 characters. A name another slot holds is
 * the domain command's refusal, with the domain's words.
 */
export const renamedPreset = (preset: Preset, name: string): Either<DomainError, Preset> =>
  pipe(
    parseIdentifier(name),
    E.map((parsed) => ({ ...preset, name: parsed })),
  );

/**
 * A preset name no slot holds: the prefix itself where it stands
 * free, numbered from two where it does not, shortened to the
 * identifier bound before numbering. A prefix that is not
 * identifier-shaped falls back to `preset`, stated here.
 */
export const freshPresetName = (project: Project, prefix: string): Identifier => {
  const taken = new Set<string>(
    project.presets.flatMap((state) => (state.kind === 'occupied' ? [state.preset.name] : [])),
  );
  const trimmed = prefix.slice(0, 32);
  const base = E.isRight(parseIdentifier(trimmed)) ? trimmed : 'preset';
  /** The candidate an attempt states: the base, then numbered inside the bound. */
  const candidate = (attempt: number): string =>
    attempt === 1
      ? base
      : `${base.slice(0, 32 - String(attempt).length - 1)}-${String(attempt)}`;
  /** The first candidate that is legal and free. */
  const seek = (attempt: number): Identifier => {
    const parsed = parseIdentifier(candidate(attempt));
    return E.isRight(parsed) && !taken.has(parsed.right) ? parsed.right : seek(attempt + 1);
  };
  return seek(1);
};

/** A plain square with no expression: what a new preset in an empty slot is. */
export const newPreset = (name: Identifier): Preset => ({
  name,
  voice: { kind: 'pulse', duty: 50, dutyEnvelope: O.none },
  volumeEnvelope: O.none,
  pitchEnvelope: O.none,
  arpeggio: O.none,
  vibrato: O.none,
});

/** The one command a preset edit states: the slot, whole. */
export const presetCommand = (slot: PresetSlot, preset: Preset): Command => ({
  kind: 'set-preset-slot',
  slot,
  state: { kind: 'occupied', preset },
});

/**
 * The command clearing a slot. The domain allows a track to name an
 * empty slot - silence by the model - so a referenced slot is a
 * warning the screen states, never a refusal invented here.
 */
export const clearPresetCommand = (slot: PresetSlot): Command => ({
  kind: 'set-preset-slot',
  slot,
  state: { kind: 'empty' },
});

/**
 * A preset copied whole into the first empty slot, under a fresh
 * copy name, as the one command that states it and the slot it lands
 * in. An empty source and a full project are refusals as data.
 */
export const duplicatePreset = (
  project: Project,
  slot: PresetSlot,
): Either<DuplicateRefusal, { readonly slot: PresetSlot; readonly command: Command }> => {
  const source = project.presets[slot];
  if (source?.kind !== 'occupied') {
    return E.left({ kind: 'empty-slot', slot });
  }
  const empty = project.presets.findIndex((state) => state.kind === 'empty');
  if (empty < 0) {
    return E.left({ kind: 'no-empty-slot' });
  }
  const target = slotOfProven(empty);
  return E.right({
    slot: target,
    command: presetCommand(target, {
      ...source.preset,
      name: freshPresetName(project, `${source.preset.name}-copy`),
    }),
  });
};
