import { readFileSync } from 'node:fs';

import type { ChordSlot } from '@kvadrat/domain/music';
import { parseDurationTicks, parsePitch, parseTick, parseVelocity } from '@kvadrat/domain/primitives';
import type { DurationTicks, Pitch, Tick, Velocity } from '@kvadrat/domain/primitives';
import type { Placement, Project, ProjectData, Section } from '@kvadrat/domain/project';
import { arrangementFromAbsolute, createProject } from '@kvadrat/domain/project';
import { Ajv2020 } from 'ajv/dist/2020.js';
import type { SchemaObject } from 'ajv/dist/2020.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import { compareNumbers } from '../src/json-export-notation.ts';
import { parseJsonSongValue } from '../src/json-song.ts';
import { rightOf } from './notation-fixtures.ts';
import { songWith, TEST_CATALOG } from './song-fixtures.ts';

/**
 * The equality JSON export promises, stated as a canonical form in the
 * test rather than imported from the exporter: everything the song says,
 * with placement ids, preset slot numbers, array order the format does
 * not carry, the injected factory catalog, and chord continuation
 * spelling normalized away. Chord states are resolved per beat here,
 * independently of how export spells them.
 */

/** A tick a test states as a plain number. */
export const tickOf = (ticks: number): Tick => rightOf(parseTick(ticks));

/** A duration a test states as a plain number of ticks. */
export const durationOf = (ticks: number): DurationTicks => rightOf(parseDurationTicks(ticks));

/** A pitch a test states as a plain MIDI-like number. */
export const pitchOf = (pitch: number): Pitch => rightOf(parsePitch(pitch));

/** A velocity a test states as a plain number. */
export const velocityOf = (velocity: number): Velocity => rightOf(parseVelocity(velocity));

/**
 * A valid project from a stated JSON song, the starting point most export
 * tests then edit through the domain gate.
 */
export const projectOf = (patch: Readonly<Record<string, unknown>> = {}): Project =>
  rightOf(parseJsonSongValue(TEST_CATALOG, songWith(patch)));

/**
 * A project with stated fields replaced, back through `createProject`, so
 * a test can state domain data JSON import would never produce (an
 * off-grid note, a trimmed placement) without leaving the domain.
 */
export const edited = (
  project: Project,
  patch: Partial<ProjectData> & { readonly placements?: readonly Placement[] },
): Project => {
  const { placements, ...rest } = patch;
  return rightOf(
    createProject({
      ...project,
      ...rest,
      ...(placements === undefined
        ? {}
        : arrangementFromAbsolute(project.timeSignature, project.sections, placements)),
    }),
  );
};

/** One resolved chord state: a symbol, or no chord. */
type ChordState = Exclude<ChordSlot, { readonly kind: 'continuation' }>;

/**
 * The chord states of every section, one per beat, absent where a section
 * states none. Continuation carries across bars and stated sections and
 * breaks at an unstated section, exactly as the specification states.
 */
const resolvedChords = (
  project: Project,
): readonly Option<readonly (readonly ChordState[])[]>[] =>
  project.sections.reduce<{
    readonly carried: Option<ChordState>;
    readonly sections: readonly Option<readonly (readonly ChordState[])[]>[];
  }>(
    (state, section: Section) => {
      if (O.isNone(section.chords)) {
        return { carried: O.none, sections: [...state.sections, O.none] };
      }
      const bars = section.chords.value.reduce<{
        readonly carried: Option<ChordState>;
        readonly bars: readonly (readonly ChordState[])[];
      }>(
        (barState, bar) => {
          const only = bar[0];
          const slots =
            bar.length === 1 && only !== undefined
              ? [
                  only,
                  ...Array.from(
                    { length: project.timeSignature.numerator - 1 },
                    (): ChordSlot => ({ kind: 'continuation' }),
                  ),
                ]
              : bar;
          const beats = slots.reduce<{
            readonly carried: Option<ChordState>;
            readonly beats: readonly ChordState[];
          }>(
            (beatState, slot) => {
              const current: Option<ChordState> =
                slot.kind === 'continuation' ? beatState.carried : O.some(slot);
              if (O.isNone(current)) {
                throw new Error('A valid project had a dangling continuation');
              }
              return { carried: current, beats: [...beatState.beats, current.value] };
            },
            { carried: barState.carried, beats: [] },
          );
          return { carried: beats.carried, bars: [...barState.bars, beats.beats] };
        },
        { carried: state.carried, bars: [] },
      );
      return { carried: bars.carried, sections: [...state.sections, O.some(bars.bars)] };
    },
    { carried: O.none, sections: [] },
  ).sections;

/**
 * A project in the stated export equality: metadata, tracks by index with
 * preset names instead of slots, clips by name with sorted content,
 * sections with resolved chords, placements without ids, scenes,
 * custom preset definitions by name, and effects. The factory catalog is
 * the injected environment, not project content, so factory definitions
 * are not compared; a track naming one is.
 */
export const canonical = (project: Project): unknown => {
  const factory = TEST_CATALOG.presets.map((preset) => preset.name);
  /** The name of the preset in a slot. */
  const presetName = (slot: number): string => {
    const state = project.presets[slot];
    return state === undefined || state.kind === 'empty' ? 'empty' : state.preset.name;
  };
  return {
    title: project.title,
    author: project.author,
    comment: project.comment,
    tempo: project.tempo,
    timeSignature: project.timeSignature,
    key: project.key,
    swing: project.swing,
    drumKit: project.drumKit,
    tracks: [...project.tracks]
      .toSorted((a, b) => a.index - b.index)
      .map((track) =>
        track.kind === 'drums'
          ? { ...track }
          : {
              kind: track.kind,
              index: track.index,
              id: track.id,
              name: track.name,
              role: track.role,
              preset: presetName(track.preset),
              mixer: track.mixer,
            },
      ),
    clips: [...project.clips]
      .toSorted((a, b) => (a.id < b.id ? -1 : 1))
      .map((clip) =>
        clip.kind === 'note'
          ? {
              ...clip,
              notes: [...clip.notes].toSorted(
                (a, b) =>
                  compareNumbers(a.start - b.start, a.pitch - b.pitch, a.duration - b.duration),
              ),
            }
          : {
              ...clip,
              hits: [...clip.hits].toSorted(
                (a, b) =>
                  compareNumbers(a.start - b.start, a.sound < b.sound ? -1 : a.sound > b.sound ? 1 : 0),
              ),
            },
      ),
    sections: project.sections.map((section, index) => ({
      name: section.name,
      bars: section.bars,
      chords: resolvedChords(project)[index] ?? O.none,
    })),
    placements: project.placements
      .map(({ track, clip, start, offset, length }) => ({ track, clip, start, offset, length }))
      .toSorted(
        (a, b) =>
          compareNumbers(a.track - b.track, a.start - b.start, a.clip < b.clip ? -1 : a.clip > b.clip ? 1 : 0),
      ),
    parts: project.sectionDefinitions.map((section) => ({
      name: section.name,
      bars: section.bars,
      placements: section.placements
        .map(({ track, clip, start, offset, length }) => ({ track, clip, start, offset, length }))
        .toSorted((a, b) => compareNumbers(a.track - b.track, a.start - b.start)),
    })),
    sequence: project.sequence.map((instance) => ({
      section: project.sectionDefinitions.find((candidate) => candidate.id === instance.section)
        ?.name,
      name: instance.name,
      overrides: [...instance.overrides].toSorted(
        (a, b) => compareNumbers(a.bar - b.bar, a.track - b.track),
      ),
      silencedTracks: instance.silencedTracks,
    })),
    scenes: project.scenes.map((scene) => ({
      name: scene.name,
      clips: [...scene.clips].toSorted((a, b) => a.track - b.track),
    })),
    customPresets: project.presets
      .flatMap((slot) =>
        slot.kind === 'occupied' && !factory.includes(slot.preset.name) ? [slot.preset] : [],
      )
      .toSorted((a, b) => (a.name < b.name ? -1 : 1)),
    effects: project.effects,
  };
};

/** Whether an unknown value is an object a schema can be read from. */
const isSchemaObject = (value: unknown): value is SchemaObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The published schema, compiled by ajv as the schema tests compile it. */
const validate = (() => {
  const parsed: unknown = JSON.parse(
    readFileSync(new URL('../schema/kvadrat-song.schema.json', import.meta.url), 'utf8'),
  );
  if (!isSchemaObject(parsed)) {
    throw new Error('The published schema was not an object');
  }
  return new Ajv2020({
    strict: true,
    strictRequired: false,
    strictTypes: false,
    allErrors: true,
  }).compile(parsed);
})();

/**
 * The public schema's errors for an exported document, empty when it
 * accepts it, so a failure names the rule export broke.
 */
export const schemaErrorsOf = (text: string): string => {
  const document: unknown = JSON.parse(text);
  return validate(document) ? '' : JSON.stringify(validate.errors ?? []);
};
