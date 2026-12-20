import { barTicks } from '@kvadrat/domain/music';
import type { Envelope, Preset, PresetSlotState } from '@kvadrat/domain/preset';
import { defaultMixer } from '@kvadrat/domain/preset';
import type { DurationTicks, Tick, Velocity } from '@kvadrat/domain/primitives';
import { isDurationTicks, isPresetSlot, isTick, isVelocity } from '@kvadrat/domain/primitives';
import type { Clip, DrumHit, Note, Placement, Project, Track } from '@kvadrat/domain/project';
import { createProject } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { FactoryPresetCatalog } from './factory-catalog.ts';
import { CURRENT_FORMAT_VERSION } from './format-version.ts';
import type { ParseErrors } from './json-errors.ts';
import { fieldPath, namedIndexPath, resultOrErrors } from './json-errors.ts';
import type {
  JsonExportChange,
  JsonExportError,
  NoteDropReason,
  PlacementDropReason,
} from './json-export-errors.ts';
import type { BarPiece, FoldedTrack } from './json-export-fold.ts';
import { foldTrack } from './json-export-fold.ts';
import {
  compareNumbers,
  renderChords,
  renderDrumClip,
  renderKey,
  renderNoteClip,
} from './json-export-notation.ts';
import { MAX_JSON_BYTES } from './json-syntax.ts';

/**
 * JSON export: a project as the composition document of
 * `docs/json-format.md`, exact or refused by default, lossy only on
 * explicit request. Representability is exact placement equivalence
 * (ADR 0014), not same sound: importing a default export gives the same
 * song in the stated sense of section 11, placement ids, preset slot
 * numbers, array order JSON does not carry, the injected factory
 * catalog, and chord continuation spelling excepted. Pure: a project
 * and an injected catalog in, text or every reason out.
 */

/** The most overrides one JSON section states, as the schema caps them. */
const MAX_OVERRIDES = 128;

/** The most custom presets JSON states beyond the factory set. */
const MAX_CUSTOM_PRESETS = 192;

/** A lossy export: the document, and every change making it cost. */
export type LossyJsonExport = {
  readonly text: string;
  readonly changes: readonly JsonExportChange[];
};

/** One section's place in the song, in bars and ticks. */
type SectionRange = {
  readonly index: number;
  readonly startBar: number;
  readonly startTicks: number;
  readonly endTicks: number;
};

/** The sections in song order with their starts, derived as the domain derives them. */
const sectionRanges = (project: Project): readonly SectionRange[] => {
  const bar = barTicks(project.timeSignature);
  return project.sectionDefinitions.reduce<readonly SectionRange[]>((ranges, section, index) => {
    const startBar = ranges.reduce(
      (total, range) => total + (project.sectionDefinitions[range.index]?.bars ?? 0),
      0,
    );
    return [
      ...ranges,
      {
        index,
        startBar,
        startTicks: startBar * bar,
        endTicks: (startBar + section.bars) * bar,
      },
    ];
  }, []);
};


/**
 * Every definition placement, at the tick its definition's range gives it
 * when the parts are laid end to end. Export folds parts, never the
 * expanded song, so a chorus sequenced three times is stated once; the
 * ranges are only this module's way of keeping parts apart.
 */
const definitionPlacements = (project: Project): readonly Placement[] => {
  const ranges = sectionRanges(project);
  return project.sectionDefinitions.flatMap((section, index) =>
    section.placements.map((placement) => ({
      ...placement,
      start: tickOfRange((ranges[index]?.startTicks ?? 0) + placement.start),
    })),
  );
};

/** Brands a range tick. */
const tickOfRange = (value: number): Tick => {
  if (!isTick(value)) {
    throw new Error(`Proven tick was not a tick: ${String(value)}`);
  }
  return value;
};

/** The eight tracks by index, whatever order the project states them in. */
const tracksByIndex = (project: Project): readonly Track[] =>
  [...project.tracks].toSorted((a, b) => a.index - b.index);

/**
 * The id import gives a padded track position no earlier track has. The
 * same rule as `json-song.ts`, restated because export must know exactly
 * which trailing tracks import recreates before it may omit one.
 */
const paddedId = (position: number, taken: readonly string[], attempt: number): string => {
  const candidate =
    attempt === 1
      ? `track-${String(position + 1)}`
      : `track-${String(position + 1)}-${String(attempt)}`;
  return taken.includes(candidate) ? paddedId(position, taken, attempt + 1) : candidate;
};

/**
 * The tracks JSON lists: every track up to the last one import would not
 * recreate as padding. A trailing track is omitted only where it is
 * exactly import's padding (an unreferenced chip track of role `other`,
 * no name, slot 0, default mixer, the padded id), so omission loses
 * nothing; an empty interior track is listed, because omitting it would
 * move every later track's index.
 */
const listedTracks = (project: Project): readonly Track[] => {
  const tracks = tracksByIndex(project);
  const mixer = defaultMixer();
  /** Whether a placement or scene names a track. */
  const referenced = (track: Track): boolean =>
    project.sectionDefinitions.some((section) =>
      section.placements.some((placement) => placement.track === track.index),
    ) ||
    project.sequence.some(
      (instance) =>
        instance.silencedTracks.includes(track.index) ||
        instance.overrides.some((override) => override.track === track.index),
    ) ||
    project.scenes.some((scene) => scene.clips.some((clip) => clip.track === track.index));
  /** Whether a track is exactly the padding import recreates. */
  const isPadding = (track: Track): boolean =>
    track.kind === 'chip' &&
    track.role === 'other' &&
    O.isNone(track.name) &&
    track.preset === 0 &&
    track.mixer.volume === mixer.volume &&
    track.mixer.pan === mixer.pan &&
    track.mixer.state === mixer.state &&
    track.mixer.delaySend === mixer.delaySend &&
    track.mixer.reverbSend === mixer.reverbSend &&
    track.id ===
      paddedId(
        track.index,
        tracks.filter((earlier) => earlier.index < track.index).map((earlier) => earlier.id),
        1,
      ) &&
    !referenced(track);
  const last = tracks.reduce(
    (kept, track) => (isPadding(track) ? kept : Math.max(kept, track.index)),
    0,
  );
  return tracks.filter((track) => track.index <= last);
};

/** Whether two optional values are the same, by a stated equality. */
const sameOption = <T>(same: (a: T, b: T) => boolean, a: Option<T>, b: Option<T>): boolean =>
  O.isNone(a) && O.isNone(b) ? true : O.isSome(a) && O.isSome(b) && same(a.value, b.value);

/** Whether two envelopes are the same frames and loop. */
const sameEnvelope = <T>(a: Envelope<T>, b: Envelope<T>): boolean =>
  a.values.length === b.values.length &&
  a.values.every((value, index) => value === b.values[index]) &&
  sameOption((x: number, y: number) => x === y, a.loopStart, b.loopStart);

/**
 * Whether two presets are the same instrument, field by field. A preset
 * that traveled through the binary format is the factory preset it
 * started as, whatever order its record was rebuilt in.
 */
const samePreset = (a: Preset, b: Preset): boolean =>
  a.name === b.name &&
  a.voice.kind === b.voice.kind &&
  (a.voice.kind !== 'pulse' ||
    (b.voice.kind === 'pulse' &&
      a.voice.duty === b.voice.duty &&
      sameOption(sameEnvelope, a.voice.dutyEnvelope, b.voice.dutyEnvelope))) &&
  sameOption(sameEnvelope, a.volumeEnvelope, b.volumeEnvelope) &&
  sameOption(sameEnvelope, a.pitchEnvelope, b.pitchEnvelope) &&
  sameOption(
    (x, y) =>
      x.framesPerStep === y.framesPerStep &&
      x.semitones.length === y.semitones.length &&
      x.semitones.every((value, index) => value === y.semitones[index]),
    a.arpeggio,
    b.arpeggio,
  ) &&
  sameOption(
    (x, y) =>
      x.delayFrames === y.delayFrames && x.rateHz === y.rateHz && x.depthCents === y.depthCents,
    a.vibrato,
    b.vibrato,
  );

/** One occupied preset slot. */
type Occupied = { readonly slot: number; readonly preset: Preset };

/** The occupied slots of a project, in slot order. */
const occupied = (project: Project): readonly Occupied[] =>
  project.presets.flatMap((slot, index) =>
    slot.kind === 'occupied' ? [{ slot: index, preset: slot.preset }] : [],
  );

/** Whether a preset is a factory preset of the catalog, definition included. */
const isFactory = (catalog: FactoryPresetCatalog, preset: Preset): boolean =>
  catalog.presets.some((factory) => samePreset(factory, preset));

/** The custom presets: occupied, not factory, and not wearing a factory name. */
const customPresets = (catalog: FactoryPresetCatalog, project: Project): readonly Occupied[] =>
  occupied(project).filter(
    ({ preset }) =>
      !isFactory(catalog, preset) &&
      !catalog.presets.some((factory) => factory.name === preset.name),
  );

/** The presets with a factory name and a different definition. */
const shadowedPresets = (catalog: FactoryPresetCatalog, project: Project): readonly Occupied[] =>
  occupied(project).filter(
    ({ preset }) =>
      !isFactory(catalog, preset) &&
      catalog.presets.some((factory) => factory.name === preset.name),
  );

/** One section and track folded, absent where it was refused. */
type Arrangement = {
  readonly errors: readonly JsonExportError[];
  readonly folded: readonly (readonly Option<FoldedTrack>[])[];
};

/**
 * The arrangement judged and folded whole: every placement crossing a
 * section or off whole bars by name, every section and track no base
 * clip and overrides expand to, and a section whose fewest overrides
 * pass the limit. A track with a refused placement is not also called
 * unfoldable; the placement is the reason.
 */
const arrangement = (project: Project): Arrangement => {
  const bar = barTicks(project.timeSignature);
  const ranges = sectionRanges(project);
  const tracks = tracksByIndex(project);
  /** The section a placement starts in. */
  const rangeOf = (placement: Placement): Option<SectionRange> =>
    O.fromNullable(
      ranges.find(
        (range) => range.startTicks <= placement.start && placement.start < range.endTicks,
      ),
    );
  const placementErrors: readonly JsonExportError[] = [...definitionPlacements(project)]
    .toSorted((a, b) =>
      compareNumbers(a.track - b.track, a.start - b.start, a.id < b.id ? -1 : 1),
    )
    .flatMap((placement) => {
      const range = rangeOf(placement);
      const section = O.isSome(range) ? project.sectionDefinitions[range.value.index] : undefined;
      const path =
        O.isSome(range) && section !== undefined
          ? namedIndexPath('sections', range.value.index, section.name)
          : 'sections';
      return [
        ...(placement.start % bar !== 0 || placement.offset % bar !== 0 || placement.length % bar !== 0
          ? [
              {
                path,
                detail: {
                  kind: 'placement-not-bar-aligned' as const,
                  placement: placement.id,
                  start: placement.start,
                  offset: placement.offset,
                  length: placement.length,
                  barTicks: bar,
                },
              },
            ]
          : []),
      ];
    });
  const refused = new Set(
    placementErrors.flatMap((error) =>
      error.detail.kind === 'placement-not-bar-aligned'
        ? [error.detail.placement]
        : [],
    ),
  );
  const sections = ranges.map((range) => {
    const section = project.sectionDefinitions[range.index];
    if (section === undefined) {
      throw new Error('A section range had no section');
    }
    const inSection = definitionPlacements(project).filter(
      (placement) =>
        range.startTicks <= placement.start && placement.start < range.endTicks,
    );
    const perTrack = tracks.map(
      (track): { readonly folded: Option<FoldedTrack>; readonly errors: readonly JsonExportError[] } => {
      const stated = inSection.filter((placement) => placement.track === track.index);
      if (stated.some((placement) => refused.has(placement.id))) {
        return { folded: O.none, errors: [] };
      }
      const pieces: readonly BarPiece[] = stated.map((placement) => ({
        clip: placement.clip,
        start: (placement.start - range.startTicks) / bar,
        offset: placement.offset / bar,
        length: placement.length / bar,
      }));
      const folded = foldTrack(project.clips, section.bars, pieces);
      return O.isSome(folded)
        ? { folded, errors: [] }
        : {
            folded: O.none,
            errors: [
              {
                path: fieldPath(
                  fieldPath(namedIndexPath('sections', range.index, section.name), 'tracks'),
                  track.id,
                ),
                detail: {
                  kind: 'arrangement-unfoldable' as const,
                  placements: stated.map((placement) => placement.id),
                },
              },
            ],
          };
      },
    );
    const overrides = perTrack.reduce(
      (total, track) => total + (O.isSome(track.folded) ? track.folded.value.overrides.length : 0),
      0,
    );
    const overflow: readonly JsonExportError[] =
      perTrack.every((track) => O.isSome(track.folded)) && overrides > MAX_OVERRIDES
        ? [
            {
              path: namedIndexPath('sections', range.index, section.name),
              detail: { kind: 'too-many-overrides', count: overrides, max: MAX_OVERRIDES },
            },
          ]
        : [];
    return {
      folded: perTrack.map((track) => track.folded),
      errors: [...perTrack.flatMap((track) => track.errors), ...overflow],
    };
  });
  return {
    errors: [...placementErrors, ...sections.flatMap((section) => section.errors)],
    folded: sections.map((section) => section.folded),
  };
};

/** An envelope as JSON states it, the loop only where one is stated. */
const renderEnvelope = <T>(envelope: Envelope<T>): Readonly<Record<string, unknown>> => ({
  values: envelope.values,
  ...(O.isSome(envelope.loopStart) ? { loopStart: envelope.loopStart.value } : {}),
});

/** One custom preset definition, in fixed field order. */
const renderPreset = (preset: Preset): Readonly<Record<string, unknown>> => ({
  waveform: preset.voice.kind,
  ...(preset.voice.kind === 'pulse' ? { duty: preset.voice.duty } : {}),
  ...(O.isSome(preset.volumeEnvelope)
    ? { volumeEnvelope: renderEnvelope(preset.volumeEnvelope.value) }
    : {}),
  ...(O.isSome(preset.pitchEnvelope)
    ? { pitchEnvelope: renderEnvelope(preset.pitchEnvelope.value) }
    : {}),
  ...(preset.voice.kind === 'pulse' && O.isSome(preset.voice.dutyEnvelope)
    ? { dutyEnvelope: renderEnvelope(preset.voice.dutyEnvelope.value) }
    : {}),
  ...(O.isSome(preset.arpeggio)
    ? {
        arpeggio: {
          semitones: preset.arpeggio.value.semitones,
          framesPerStep: preset.arpeggio.value.framesPerStep,
        },
      }
    : {}),
  ...(O.isSome(preset.vibrato)
      ? {
          vibrato: {
            delayFrames: preset.vibrato.value.delayFrames,
            rateHz: preset.vibrato.value.rateHz,
            depthCents: preset.vibrato.value.depthCents,
          },
        }
      : {}),
});

/** A value a refusal-free export has proven present. */
const proven = <T>(value: Option<T>): T => {
  if (O.isNone(value)) {
    throw new Error('A proven export value was absent');
  }
  return value.value;
};


/**
 * Whether the sequence is the one JSON assumes when none is stated: every
 * part once, in order, with no label or exception.
 */
const isIdentitySequence = (project: Project): boolean =>
  project.sequence.length === project.sectionDefinitions.length &&
  project.sequence.every(
    (instance, index) =>
      instance.section === project.sectionDefinitions[index]?.id &&
      O.isNone(instance.name) &&
      instance.overrides.length === 0 &&
      instance.silencedTracks.length === 0,
  );

/**
 * The document of a project with no refusals, in fixed field order:
 * clips and presets sorted by name, tracks by index, overrides by bar
 * then track, no timestamps or generated ids. Core settings are stated
 * in full rather than left to defaults, so a diff shows the song.
 */
const document = (
  catalog: FactoryPresetCatalog,
  project: Project,
  clips: Readonly<Record<string, unknown>>,
  folded: Arrangement['folded'],
): Readonly<Record<string, unknown>> => {
  const listed = listedTracks(project);
  const tracks = tracksByIndex(project);
  const chords = renderChords(project);
  /** The name of the preset in a slot. */
  const presetName = (slot: number): string => {
    const state = project.presets[slot];
    if (state === undefined || state.kind === 'empty') {
      throw new Error('A listed track had no preset after refusals were checked');
    }
    return state.preset.name;
  };
  const customs = [...customPresets(catalog, project)].toSorted((a, b) =>
    a.preset.name < b.preset.name ? -1 : 1,
  );
  return {
    format: 'kvadrat',
    version: CURRENT_FORMAT_VERSION,
    title: project.title,
    ...(O.isSome(project.author) ? { author: project.author.value } : {}),
    ...(O.isSome(project.comment) ? { comment: project.comment.value } : {}),
    tempo: project.tempo,
    timeSignature: `${String(project.timeSignature.numerator)}/${String(project.timeSignature.denominator)}`,
    ...(O.isSome(project.key) ? { key: renderKey(project.key.value) } : {}),
    swing: project.swing,
    drumKit: project.drumKit,
    tracks: listed.map((track) => ({
      id: track.id,
      ...(O.isSome(track.name) ? { name: track.name.value } : {}),
      role: track.kind === 'drums' ? 'drums' : track.role,
      ...(track.kind === 'chip' ? { preset: presetName(track.preset) } : {}),
      mixer: {
        volume: track.mixer.volume,
        pan: track.mixer.pan,
        state: track.mixer.state,
        delaySend: track.mixer.delaySend,
        reverbSend: track.mixer.reverbSend,
      },
    })),
    ...(customs.length > 0
      ? {
          presets: Object.fromEntries(
            customs.map(({ preset }) => [preset.name, renderPreset(preset)]),
          ),
        }
      : {}),
    clips,
    sections: project.sectionDefinitions.map((section, sectionIndex) => {
      const perTrack = folded[sectionIndex] ?? [];
      const bases = listed.flatMap((track) => {
        const found = perTrack[track.index] ?? O.none;
        return O.isSome(found) && O.isSome(found.value.base)
          ? [[track.id, found.value.base.value] as const]
          : [];
      });
      const overrides = listed
        .flatMap((track) => {
          const found = perTrack[track.index] ?? O.none;
          return O.isSome(found)
            ? found.value.overrides.map((override) => ({
                bar: override.bar,
                track: track.id,
                trackIndex: track.index,
                clip: O.isSome(override.clip) ? override.clip.value : null,
              }))
            : [];
        })
        .toSorted((a, b) => compareNumbers(a.bar - b.bar, a.trackIndex - b.trackIndex))
        .map(({ bar, track, clip }) => ({ bar, track, clip }));
      const stated = chords[sectionIndex] ?? O.none;
      return {
        name: section.name,
        bars: section.bars,
        ...(O.isSome(stated) ? { chords: stated.value } : {}),
        ...(bases.length > 0 ? { clips: Object.fromEntries(bases) } : {}),
        ...(overrides.length > 0 ? { overrides } : {}),
      };
    }),
    ...(isIdentitySequence(project)
      ? {}
      : {
          sequence: project.sequence.map((instance) => {
            const section = project.sectionDefinitions.find(
              (candidate) => candidate.id === instance.section,
            );
            const name = section?.name ?? instance.section;
            return O.isNone(instance.name) &&
              instance.overrides.length === 0 &&
              instance.silencedTracks.length === 0
              ? name
              : {
                  section: name,
                  ...(O.isSome(instance.name) ? { name: instance.name.value } : {}),
                  ...(instance.overrides.length > 0
                    ? {
                        overrides: [...instance.overrides]
                          .toSorted((a, b) => compareNumbers(a.bar - b.bar, a.track - b.track))
                          .map((override) => ({
                            bar: override.bar,
                            track: tracks[override.track]?.id ?? String(override.track),
                            clip: O.isSome(override.clip) ? override.clip.value : null,
                          })),
                      }
                    : {}),
                  ...(instance.silencedTracks.length > 0
                    ? {
                        silencedTracks: instance.silencedTracks.map(
                          (track) => tracks[track]?.id ?? String(track),
                        ),
                      }
                    : {}),
                };
          }),
        }),
    ...(project.scenes.length > 0
      ? {
          scenes: project.scenes.map((scene) => ({
            name: scene.name,
            clips: Object.fromEntries(
              [...scene.clips]
                .toSorted((a, b) => a.track - b.track)
                .flatMap((assignment) => {
                  const track = tracks[assignment.track];
                  return track === undefined ? [] : [[track.id, assignment.clip] as const];
                }),
            ),
          })),
        }
      : {}),
    effects: {
      delay: {
        division: project.effects.delay.division,
        feedback: project.effects.delay.feedback,
        level: project.effects.delay.level,
      },
      reverb: { size: project.effects.reverb.size, level: project.effects.reverb.level },
    },
  };
};

/**
 * Exports a project to JSON text, exactly or not at all. The refusal
 * lists every unrepresentable item (`docs/json-format.md` section 11):
 * notation no legal durations spell, drum hits off the step grid,
 * placements across sections, off whole bars, or unfoldable together,
 * override and preset limits, empty and shadowed presets, no clips, and
 * a document past the file limit. Two-space indentation and a trailing
 * newline; the same project always exports the same text.
 */
export const exportJsonSong = (
  catalog: FactoryPresetCatalog,
  project: Project,
): Either<ParseErrors<JsonExportError>, string> => {
  const sortedClips = [...project.clips].toSorted((a, b) => (a.id < b.id ? -1 : 1));
  const rendered = sortedClips.map((clip) =>
    clip.kind === 'note'
      ? (() => {
          const result = renderNoteClip(project.timeSignature, project.key, clip);
          return {
            clip,
            errors: result.errors,
            value: O.map((notes: string): Readonly<Record<string, unknown>> => ({ bars: clip.bars, notes }))(result.value),
          };
        })()
      : (() => {
          const result = renderDrumClip(project.timeSignature, clip);
          return {
            clip,
            errors: result.errors,
            value: O.map((steps: Readonly<Record<string, string | readonly string[]>>): Readonly<Record<string, unknown>> => ({ bars: clip.bars, steps }))(result.value),
          };
        })(),
  );
  const folded = arrangement(project);
  const customs = customPresets(catalog, project);
  const errors: readonly JsonExportError[] = [
    ...(project.clips.length === 0
      ? [{ path: 'clips', detail: { kind: 'no-clips' as const } }]
      : []),
    ...rendered.flatMap((clip) => clip.errors),
    ...folded.errors,
    ...project.sectionDefinitions.flatMap((section, index) =>
      project.sectionDefinitions.findIndex((candidate) => candidate.name === section.name) ===
      index
        ? []
        : [
            {
              path: namedIndexPath('sections', index, section.name),
              detail: { kind: 'duplicate-section-name' as const, name: section.name },
            },
          ],
    ),
    ...project.sequence.flatMap((instance, index) =>
      instance.overrides.length > MAX_OVERRIDES
        ? [
            {
              path: `sequence[${String(index)}]`,
              detail: {
                kind: 'too-many-overrides' as const,
                count: instance.overrides.length,
                max: MAX_OVERRIDES,
              },
            },
          ]
        : [],
    ),
    ...shadowedPresets(catalog, project).map(({ preset }) => ({
      path: fieldPath('presets', preset.name),
      detail: { kind: 'preset-shadows-factory' as const, name: preset.name },
    })),
    ...(customs.length > MAX_CUSTOM_PRESETS
      ? [
          {
            path: 'presets',
            detail: {
              kind: 'too-many-custom-presets' as const,
              count: customs.length,
              max: MAX_CUSTOM_PRESETS,
            },
          },
        ]
      : []),
    ...listedTracks(project).flatMap((track) =>
      track.kind === 'chip' && project.presets[track.preset]?.kind !== 'occupied'
        ? [
            {
              path: fieldPath(namedIndexPath('tracks', track.index, track.id), 'preset'),
              detail: {
                kind: 'track-preset-empty' as const,
                track: track.id,
                slot: track.preset,
              },
            },
          ]
        : [],
    ),
  ];
  if (errors.length > 0) {
    return resultOrErrors(errors, '');
  }
  const text =
    JSON.stringify(
      document(
        catalog,
        project,
        Object.fromEntries(
          rendered.map(({ clip, value }) => [clip.id, proven(value)]),
        ),
        folded.folded,
      ),
      null,
      2,
    ) + '\n';
  const bytes = new TextEncoder().encode(text).length;
  return bytes > MAX_JSON_BYTES
    ? E.left([
        {
          path: 'document',
          detail: { kind: 'document-too-large', bytes, maxBytes: MAX_JSON_BYTES },
        },
      ])
    : E.right(text);
};

/** Brands a tick lossy arithmetic has proven. */
const tickOf = (value: number): Tick => {
  if (!isTick(value)) {
    throw new Error(`Proven tick was not a tick: ${String(value)}`);
  }
  return value;
};

/** Brands a duration lossy arithmetic has proven positive. */
const durationOf = (value: number): DurationTicks => {
  if (!isDurationTicks(value)) {
    throw new Error(`Proven duration was not a duration: ${String(value)}`);
  }
  return value;
};

/** Brands a velocity lossy arithmetic has proven. */
const velocityOf = (value: number): Velocity => {
  if (!isVelocity(value)) {
    throw new Error(`Proven velocity was not a velocity: ${String(value)}`);
  }
  return value;
};

/** A value clamped into an inclusive range. */
const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));

/** One note candidate in a lossy rebuild, its original kept for the report. */
type Candidate = {
  readonly index: number;
  readonly original: Note;
  readonly start: number;
  readonly duration: number;
  readonly velocity: number;
};

/**
 * The largest group prefix whose notation fits, by binary search, where
 * a clip is otherwise spellable. Dropping from the end keeps the start
 * of the clip, which is the part an arrangement most often sounds.
 */
const fittingPrefix = (
  project: Project,
  clip: Extract<Clip, { readonly kind: 'note' }>,
  groups: readonly (readonly Note[])[],
): number => {
  /** Whether a group prefix renders without refusals. */
  const fits = (count: number): boolean =>
    renderNoteClip(project.timeSignature, project.key, {
      ...clip,
      notes: groups.slice(0, count).flat(),
    }).errors.length === 0;
  /** Binary search for the largest fitting prefix. */
  const search = (low: number, high: number): number =>
    low >= high
      ? low
      : fits(Math.ceil((low + high) / 2))
        ? search(Math.ceil((low + high) / 2), high)
        : search(low, Math.ceil((low + high) / 2) - 1);
  return fits(groups.length) ? groups.length : search(0, groups.length);
};

/**
 * One note clip made spellable, with every change. A spellable clip is
 * untouched, triplets included. Otherwise notes quantize to the
 * thirty-second grid (60 ticks, nearest, ties up), a chord takes its
 * longest length and lowest pitch's velocity, duplicates and pitches
 * past eight drop, a group overlapping the kept group before it drops,
 * and notation past the limit drops groups from the end.
 */
const lossyNoteClip = (
  project: Project,
  clip: Extract<Clip, { readonly kind: 'note' }>,
): { readonly clip: Clip; readonly changes: readonly JsonExportChange[] } => {
  const path = fieldPath('clips', clip.id);
  if (renderNoteClip(project.timeSignature, project.key, clip).errors.length === 0) {
    return { clip, changes: [] };
  }
  const clipTicks = clip.bars * barTicks(project.timeSignature);
  const candidates: readonly Candidate[] = [...clip.notes]
    .toSorted((a, b) => compareNumbers(a.start - b.start, a.pitch - b.pitch))
    .map((original, index) => {
      const start = clamp(Math.round(original.start / 60) * 60, 0, clipTicks - 60);
      return {
        index,
        original,
        start,
        duration: clamp(Math.round(original.duration / 60) * 60, 60, clipTicks - start),
        velocity: original.velocity,
      };
    });
  const grouped = candidates.reduce<readonly (readonly Candidate[])[]>((groups, candidate) => {
    const last = groups[groups.length - 1];
    return last !== undefined && last[0]?.start === candidate.start
      ? [...groups.slice(0, -1), [...last, candidate]]
      : [...groups, [candidate]];
  }, []);
  const dropped: readonly { readonly index: number; readonly reason: NoteDropReason }[] = [];
  const shaped = grouped.map((group) => {
    const distinct = group.filter(
      (candidate, index) =>
        group.findIndex((other) => other.original.pitch === candidate.original.pitch) === index,
    );
    const kept = distinct.slice(0, 8);
    const duration = kept.reduce((longest, candidate) => Math.max(longest, candidate.duration), 60);
    const velocity = kept[0]?.velocity ?? 100;
    return {
      kept: kept.map((candidate) => ({ ...candidate, duration, velocity })),
      dropped: [
        ...group
          .filter((candidate) => !distinct.includes(candidate))
          .map((candidate) => ({ index: candidate.index, reason: 'duplicate' as const })),
        ...distinct
          .slice(8)
          .map((candidate) => ({ index: candidate.index, reason: 'chord-too-many' as const })),
      ],
    };
  });
  const sequential = shaped.reduce<{
    readonly groups: readonly (readonly Candidate[])[];
    readonly dropped: readonly { readonly index: number; readonly reason: NoteDropReason }[];
    readonly end: number;
  }>(
    (state, group) => {
      const first = group.kept[0];
      return first === undefined || first.start < state.end
        ? {
            ...state,
            dropped: [
              ...state.dropped,
              ...group.dropped,
              ...group.kept.map((candidate) => ({
                index: candidate.index,
                reason: 'overlap' as const,
              })),
            ],
          }
        : {
            groups: [...state.groups, group.kept],
            dropped: [...state.dropped, ...group.dropped],
            end: first.start + first.duration,
          };
    },
    { groups: [], dropped, end: 0 },
  );
  /** A candidate as a domain note. */
  const noteOf = (candidate: Candidate): Note => ({
    pitch: candidate.original.pitch,
    start: tickOf(candidate.start),
    duration: durationOf(candidate.duration),
    velocity: velocityOf(candidate.velocity),
  });
  const prefix = fittingPrefix(
    project,
    clip,
    sequential.groups.map((group) => group.map(noteOf)),
  );
  const keptGroups = sequential.groups.slice(0, prefix);
  const allDropped = [
    ...sequential.dropped,
    ...sequential.groups
      .slice(prefix)
      .flat()
      .map((candidate) => ({ index: candidate.index, reason: 'notation-too-long' as const })),
  ];
  const kept = keptGroups.flat();
  return {
    clip: { ...clip, notes: kept.map(noteOf) },
    changes: candidates.flatMap((candidate): readonly JsonExportChange[] => {
      const drop = allDropped.find((entry) => entry.index === candidate.index);
      const final = kept.find((entry) => entry.index === candidate.index);
      if (drop !== undefined) {
        return [
          {
            path,
            detail: {
              kind: 'note-dropped' as const,
              pitch: candidate.original.pitch,
              start: candidate.original.start,
              reason: drop.reason,
            },
          },
        ];
      }
      return final !== undefined &&
        (final.start !== candidate.original.start ||
          final.duration !== candidate.original.duration ||
          final.velocity !== candidate.original.velocity)
        ? [
            {
              path,
              detail: {
                kind: 'note-quantized' as const,
                pitch: candidate.original.pitch,
                fromStart: candidate.original.start,
                toStart: final.start,
                fromDuration: candidate.original.duration,
                toDuration: final.duration,
                fromVelocity: candidate.original.velocity,
                toVelocity: final.velocity,
              },
            },
          ]
        : [];
    }),
  };
};

/**
 * One drum clip made spellable: hits to the nearest thirty-second and
 * the nearest step velocity, duplicates after quantization dropped. A
 * spellable clip is untouched.
 */
const lossyDrumClip = (
  project: Project,
  clip: Extract<Clip, { readonly kind: 'drum' }>,
): { readonly clip: Clip; readonly changes: readonly JsonExportChange[] } => {
  const path = fieldPath('clips', clip.id);
  if (renderDrumClip(project.timeSignature, clip).errors.length === 0) {
    return { clip, changes: [] };
  }
  const clipTicks = clip.bars * barTicks(project.timeSignature);
  const quantized = clip.hits.map((original, index) => ({
    index,
    original,
    start: clamp(Math.round(original.start / 60) * 60, 0, clipTicks - 60),
    velocity: [55, 100, 127].reduce((nearest, value) =>
      Math.abs(value - original.velocity) < Math.abs(nearest - original.velocity) ? value : nearest,
    ),
  }));
  const kept = quantized.filter(
    (hit, index) =>
      quantized.findIndex(
        (other) => other.original.sound === hit.original.sound && other.start === hit.start,
      ) === index,
  );
  const hits: readonly DrumHit[] = kept.map((hit) => ({
    sound: hit.original.sound,
    start: tickOf(hit.start),
    velocity: velocityOf(hit.velocity),
  }));
  return {
    clip: { ...clip, hits },
    changes: quantized.flatMap((hit): readonly JsonExportChange[] =>
      !kept.includes(hit)
        ? [
            {
              path,
              detail: {
                kind: 'drum-hit-dropped' as const,
                sound: hit.original.sound,
                start: hit.original.start,
              },
            },
          ]
        : hit.start !== hit.original.start || hit.velocity !== hit.original.velocity
          ? [
              {
                path,
                detail: {
                  kind: 'drum-hit-quantized' as const,
                  sound: hit.original.sound,
                  fromStart: hit.original.start,
                  toStart: hit.start,
                  fromVelocity: hit.original.velocity,
                  toVelocity: hit.velocity,
                },
              },
            ]
          : [],
    ),
  };
};

/**
 * The arrangement made foldable, with every change. Placements quantize
 * to whole bars inside the section their start is in (nearest bar, ties
 * up, trimmed to the clip and the section), a placement overlapping a
 * kept one drops, a section and track that still does not fold keeps
 * its full-clip placements as overrides and drops the trimmed rest, and
 * a section past the override limit drops its highest tracks'
 * placements until it fits.
 */
const lossyPlacements = (
  project: Project,
): { readonly placements: readonly Placement[]; readonly changes: readonly JsonExportChange[] } => {
  const bar = barTicks(project.timeSignature);
  const ranges = sectionRanges(project);
  /** The section a placement starts in. */
  const rangeOf = (start: number): SectionRange => {
    const range = ranges.find((candidate) => candidate.startTicks <= start && start < candidate.endTicks);
    if (range === undefined) {
      throw new Error('A placement started outside the song');
    }
    return range;
  };
  const quantized = definitionPlacements(project).map((original) => {
    const range = rangeOf(original.start);
    const section = project.sectionDefinitions[range.index];
    const clip = project.clips.find((candidate) => candidate.id === original.clip);
    if (section === undefined || clip === undefined) {
      throw new Error('A placement named no section or clip');
    }
    const startBar = clamp(
      Math.round((original.start - range.startTicks) / bar),
      0,
      section.bars - 1,
    );
    const offsetBars = clamp(Math.round(original.offset / bar), 0, clip.bars - 1);
    const lengthBars = clamp(
      Math.round(original.length / bar),
      1,
      Math.min(clip.bars - offsetBars, section.bars - startBar),
    );
    return {
      original,
      placement: {
        ...original,
        start: tickOf(range.startTicks + startBar * bar),
        offset: tickOf(offsetBars * bar),
        length: durationOf(lengthBars * bar),
      },
    };
  });
  const changes: readonly JsonExportChange[] = quantized.flatMap(({ original, placement }) =>
    original.start === placement.start &&
    original.offset === placement.offset &&
    original.length === placement.length
      ? []
      : [
          {
            path: 'sections',
            detail: {
              kind: 'placement-quantized' as const,
              placement: original.id,
              from: { start: original.start, offset: original.offset, length: original.length },
              to: { start: placement.start, offset: placement.offset, length: placement.length },
            },
          },
        ],
  );
  /** Placements of one section and track, in start order. */
  const stated = (placements: readonly Placement[], range: SectionRange, track: number) =>
    placements
      .filter(
        (placement) =>
          placement.track === track &&
          range.startTicks <= placement.start &&
          placement.start < range.endTicks,
      )
      .toSorted((a, b) => a.start - b.start);

  /** Whether one section and track folds, and at how many overrides. */
  const foldedCount = (
    placements: readonly Placement[],
    range: SectionRange,
    track: number,
  ): Option<number> => {
    const section = project.sectionDefinitions[range.index];
    if (section === undefined) {
      return O.none;
    }
    return O.map((folded: FoldedTrack) => folded.overrides.length)(
      foldTrack(
        project.clips,
        section.bars,
        stated(placements, range, track).map((placement) => ({
          clip: placement.clip,
          start: (placement.start - range.startTicks) / bar,
          offset: placement.offset / bar,
          length: placement.length / bar,
        })),
      ),
    );
  };

  const nonOverlapping = ranges.flatMap((range) =>
    tracksByIndex(project).flatMap((track) =>
      stated(quantized.map(({ placement }) => placement), range, track.index).reduce<
        readonly Placement[]
      >((kept, placement) => {
        const last = kept[kept.length - 1];
        return last !== undefined && placement.start < last.start + last.length
          ? kept
          : [...kept, placement];
      }, []),
    ),
  );
  const foldable = ranges.flatMap((range) =>
    tracksByIndex(project).flatMap((track) => {
      const placements = stated(nonOverlapping, range, track.index);
      if (O.isSome(foldedCount(nonOverlapping, range, track.index))) {
        return placements;
      }
      return placements.filter((placement) => {
        const clip = project.clips.find((candidate) => candidate.id === placement.clip);
        return clip !== undefined && placement.offset === 0 && placement.length === clip.bars * bar;
      });
    }),
  );

  /** One section brought under the override limit, highest tracks first. */
  const capped = (placements: readonly Placement[], range: SectionRange): readonly Placement[] => {
    const total = tracksByIndex(project).reduce((sum, track) => {
      const count = foldedCount(placements, range, track.index);
      return sum + (O.isSome(count) ? count.value : 0);
    }, 0);
    if (total <= MAX_OVERRIDES) {
      return placements;
    }
    const victim = [...tracksByIndex(project)]
      .toReversed()
      .find((track) => stated(placements, range, track.index).length > 0);
    if (victim === undefined) {
      return placements;
    }
    return capped(
      placements.filter(
        (placement) =>
          !(
            placement.track === victim.index &&
            range.startTicks <= placement.start &&
            placement.start < range.endTicks
          ),
      ),
      range,
    );
  };
  const placements = ranges.reduce<readonly Placement[]>(
    (all, range) => capped(all, range),
    foldable,
  );
  /** What one phase dropped, by the ids it did not keep. */
  const droppedBy = (
    before: readonly Placement[],
    after: readonly Placement[],
    reason: PlacementDropReason,
  ): readonly { readonly id: string; readonly reason: PlacementDropReason }[] =>
    before
      .filter((placement) => !after.some((kept) => kept.id === placement.id))
      .map((placement) => ({ id: placement.id, reason }));
  const dropped = [
    ...droppedBy(quantized.map(({ placement }) => placement), nonOverlapping, 'overlap'),
    ...droppedBy(nonOverlapping, foldable, 'unfoldable'),
    ...droppedBy(foldable, placements, 'too-many-overrides'),
  ];
  return {
    placements,
    changes: [
      ...changes,
      ...dropped.map((drop) => ({
        path: 'sections',
        detail: {
          kind: 'placement-dropped' as const,
          placement: drop.id,
          reason: drop.reason,
        },
      })),
    ],
  };
};

/**
 * Presets and tracks made namable, with every change. A shadowed
 * definition gives way to the factory preset of its name, custom
 * presets past the limit drop unused first, and a listed track with an
 * empty slot names the first factory preset present, else a custom,
 * else the catalog's first, inserted. With no preset anywhere there is
 * nothing honest to name, and the exact export's refusal stands.
 */
const lossyPresets = (
  catalog: FactoryPresetCatalog,
  project: Project,
): {
  readonly tracks: readonly Track[];
  readonly presets: readonly PresetSlotState[];
  readonly changes: readonly JsonExportChange[];
} => {
  const shadowChanges: readonly JsonExportChange[] = shadowedPresets(catalog, project).map(
    ({ preset }) => ({
      path: fieldPath('presets', preset.name),
      detail: {
        kind: 'preset-definition-dropped' as const,
        name: preset.name,
        reason: 'shadows-factory' as const,
      },
    }),
  );
  const unshadowed = project.presets.map((slot): PresetSlotState => {
    if (slot.kind !== 'occupied') {
      return slot;
    }
    const factory = catalog.presets.find((candidate) => candidate.name === slot.preset.name);
    if (factory === undefined || samePreset(factory, slot.preset)) {
      return slot;
    }
    return { kind: 'occupied', preset: factory };
  });
  const interim = { ...project, presets: unshadowed };
  const customs = customPresets(catalog, interim);
  const used = new Set<number>(
    project.tracks.flatMap((track) => (track.kind === 'chip' ? [track.preset] : [])),
  );
  const keptCustoms = [
    ...customs.filter(({ slot }) => used.has(slot)),
    ...customs
      .filter(({ slot }) => !used.has(slot))
      .toSorted((a, b) => (a.preset.name < b.preset.name ? -1 : 1)),
  ].slice(0, MAX_CUSTOM_PRESETS);
  const droppedSlots = new Set(
    customs.filter((custom) => !keptCustoms.includes(custom)).map(({ slot }) => slot),
  );
  const customChanges: readonly JsonExportChange[] = customs
    .filter(({ slot }) => droppedSlots.has(slot))
    .map(({ preset }) => ({
      path: fieldPath('presets', preset.name),
      detail: {
        kind: 'preset-definition-dropped' as const,
        name: preset.name,
        reason: 'too-many-custom-presets' as const,
      },
    }));
  const presets = unshadowed.map((slot, index): PresetSlotState =>
    droppedSlots.has(index) ? { kind: 'empty' } : slot,
  );
  const listed = new Set(listedTracks(project).map((track) => track.index));
  const present = presets.flatMap((slot, index) =>
    slot.kind === 'occupied' ? [{ slot: index, preset: slot.preset }] : [],
  );
  const replacement =
    catalog.presets.flatMap((factory) => {
      const found = present.find(({ preset }) => samePreset(factory, preset));
      return found === undefined ? [] : [found];
    })[0] ?? present[0];
  const inserted = catalog.presets[0];
  const insertSlot = project.tracks.find(
    (track) =>
      track.kind === 'chip' && listed.has(track.index) && presets[track.preset]?.kind !== 'occupied',
  );
  const insertAt = insertSlot?.kind === 'chip' ? insertSlot.preset : undefined;
  const tracks = project.tracks.map((track) => {
    if (
      track.kind !== 'chip' ||
      !listed.has(track.index) ||
      presets[track.preset]?.kind === 'occupied'
    ) {
      return track;
    }
    if (replacement !== undefined) {
      return { ...track, preset: presetSlotOf(replacement.slot) };
    }
    return inserted === undefined || insertAt === undefined
      ? track
      : { ...track, preset: insertAt };
  });
  const replacementName = replacement?.preset.name ?? inserted?.name;
  const trackChanges: readonly JsonExportChange[] =
    replacementName === undefined
      ? []
      : project.tracks.flatMap((track) =>
          track.kind === 'chip' &&
          listed.has(track.index) &&
          presets[track.preset]?.kind !== 'occupied'
            ? [
                {
                  path: namedIndexPath('tracks', track.index, track.id),
                  detail: {
                    kind: 'preset-replaced' as const,
                    track: track.id,
                    preset: replacementName,
                  },
                },
              ]
            : [],
        );
  const needsInsert =
    replacement === undefined &&
    inserted !== undefined &&
    tracks.some(
      (track) =>
        track.kind === 'chip' && listed.has(track.index) && presets[track.preset]?.kind !== 'occupied',
    );
  return {
    tracks,
    presets: needsInsert
      ? presets.map((slot, index): PresetSlotState =>
          tracks.some((track) => track.kind === 'chip' && track.preset === index) &&
          slot.kind === 'empty'
            ? { kind: 'occupied', preset: inserted }
            : slot,
        )
      : presets,
    changes: [...shadowChanges, ...customChanges, ...trackChanges],
  };
};

/** Brands a preset slot an occupied slot index has proven. */
const presetSlotOf = (slot: number): Extract<Track, { readonly kind: 'chip' }>['preset'] => {
  if (!isPresetSlot(slot)) {
    throw new Error('Proven preset slot was not one: ' + String(slot));
  }
  return slot;
};

/**
 * Exports a project to JSON text with loss, on explicit request only,
 * and reports every change: notes and hits quantized to the
 * thirty-second grid or dropped, placements quantized to whole bars,
 * folded where they can be, and dropped where they cannot, preset
 * definitions dropped and empty tracks given a namable preset. A
 * representable project loses nothing and says so with an empty report.
 * What loss cannot repair is still refused as data: no clips, no preset
 * anywhere to name, and a document past the file limit.
 */
export const exportJsonSongLossy = (
  catalog: FactoryPresetCatalog,
  project: Project,
): Either<ParseErrors<JsonExportError>, LossyJsonExport> => {
  if (project.clips.length === 0) {
    const exact = exportJsonSong(catalog, project);
    return E.isLeft(exact) ? exact : E.right({ text: exact.right, changes: [] });
  }
  const clips = [...project.clips]
    .toSorted((a, b) => (a.id < b.id ? -1 : 1))
    .map((clip) => (clip.kind === 'note' ? lossyNoteClip(project, clip) : lossyDrumClip(project, clip)));
  const placed = lossyPlacements(project);
  const interim = createProject({
    ...project,
    clips: clips.map(({ clip }) => clip),
    sectionDefinitions: project.sectionDefinitions.map((section, index) => {
      const range = sectionRanges(project)[index];
      return {
        ...section,
        placements: placed.placements
          .filter(
            (placement) =>
              range !== undefined &&
              range.startTicks <= placement.start &&
              placement.start < range.endTicks,
          )
          .map((placement) => ({
            ...placement,
            start: tickOfRange(placement.start - (range?.startTicks ?? 0)),
          })),
      };
    }),
  });
  if (E.isLeft(interim)) {
    throw new Error(`A lossy rebuild left the domain: ${JSON.stringify(interim.left)}`);
  }
  const presets = lossyPresets(catalog, interim.right);
  const rebuilt = createProject({
    ...interim.right,
    tracks: presets.tracks,
    presets: presets.presets,
  });
  if (E.isLeft(rebuilt)) {
    throw new Error(`A lossy rebuild left the domain: ${JSON.stringify(rebuilt.left)}`);
  }
  const exact = exportJsonSong(catalog, rebuilt.right);
  return E.isLeft(exact)
    ? exact
    : E.right({
        text: exact.right,
        changes: [
          ...clips.flatMap(({ changes }) => changes),
          ...placed.changes,
          ...presets.changes,
        ],
      });
};
