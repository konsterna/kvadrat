import type { Command } from '@kvadrat/domain/commands';
import { barTicks } from '@kvadrat/domain/music';
import type { TimeSignature } from '@kvadrat/domain/music';
import type { Identifier, Tick } from '@kvadrat/domain/primitives';
import { parseBarNumber } from '@kvadrat/domain/primitives';
import type {
  Clip,
  ExpandedPlacement,
  Project,
  SectionDefinition,
  SectionInstance,
} from '@kvadrat/domain/project';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import { pipe } from 'fp-ts/lib/function.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import { tickOfProven } from '../arrange/geometry';
import { freshIdentifier, renderDomainError } from '../state/editor-state';
import { definitionOf } from './parts';

/**
 * The song as a sequence of instances (ADR 0028), purely: every
 * appearance as a row with its label, first bar, and exception
 * badges, and the commands adding, copying, labeling, dropping, and
 * excepting one mean.
 *
 * An instance is addressed by its own identifier, and an exception
 * by instance, track, and 1-based bar - never by an expanded `x-<n>`
 * placement id, which renumbers across edits and names a sounding,
 * not a thing a person wrote. The expanded timeline is a display
 * reading whose blocks carry their provenance (the instance, the
 * definition placement, the origin), and what lives here reads that
 * provenance into a badge rather than editing through it. Legality
 * stays the domain's: an override past the part, overlapping another,
 * or naming a silenced track is refused by `applyCommand` and shown.
 * The one sequence this module states is silencing a track that
 * holds overrides - its overrides cleared first - because a dropped
 * chorus is one press, not a refusal to go and tidy up by hand; it
 * is honestly that many undo steps.
 */

/** One appearance as a screen states it: the instance, its part, its place. */
export type InstanceRow = {
  readonly instance: SectionInstance;
  readonly definition: SectionDefinition;
  readonly index: number;
  readonly startBar: number;
  readonly startTick: Tick;
  readonly label: string;
  readonly badges: readonly string[];
  readonly exceptionCount: number;
};

/** An instance and the one command that sequences it, stated together. */
export type MadeInstance = { readonly instance: SectionInstance; readonly command: Command };

/** The name one appearance shows: its label, or its part's name. */
export const instanceLabel = (instance: SectionInstance, definition: SectionDefinition): string =>
  O.isSome(instance.name) ? instance.name.value : definition.name;

/**
 * What an instance excepts, as badges: silenced tracks and per-bar
 * overrides counted in words, nothing where the part sounds whole,
 * so a plain return reads plain and an exception is visible as one.
 */
export const exceptionBadges = (instance: SectionInstance): readonly string[] => [
  ...(instance.silencedTracks.length === 0
    ? []
    : [`${String(instance.silencedTracks.length)} silenced`]),
  ...(instance.overrides.length === 0
    ? []
    : [
        `${String(instance.overrides.length)} override${instance.overrides.length === 1 ? '' : 's'}`,
      ]),
];

/** Every appearance in song order, first bars derived from the tiling. */
export const instanceRows = (project: Project): readonly InstanceRow[] =>
  project.sequence.flatMap((instance, index) => {
    const definition = definitionOf(project, instance.section);
    if (definition === undefined) {
      return [];
    }
    const before = project.sequence
      .slice(0, index)
      .reduce((total, earlier) => total + (definitionOf(project, earlier.section)?.bars ?? 0), 0);
    return [
      {
        instance,
        definition,
        index,
        startBar: before + 1,
        startTick: tickOfProven(before * barTicks(project.timeSignature)),
        label: instanceLabel(instance, definition),
        badges: exceptionBadges(instance),
        exceptionCount: instance.silencedTracks.length + instance.overrides.length,
      },
    ];
  });

/** One part sequenced plain, at a position or the end. */
export const insertInstance = (
  project: Project,
  section: Identifier,
  at: Option<number>,
): MadeInstance => {
  const instance: SectionInstance = {
    id: freshIdentifier(project, 'instance'),
    section,
    name: O.none,
    overrides: [],
    silencedTracks: [],
  };
  return { instance, command: { kind: 'insert-instance', instance, at } };
};

/**
 * One appearance again, right after itself, exceptions and all: the
 * first press of a dropped final chorus, which is then silenced track
 * by track. A stated label gains `copy`, so two appearances never
 * answer to one name by accident.
 */
export const duplicateInstance = (
  project: Project,
  id: Identifier,
): Either<string, MadeInstance> => {
  const index = project.sequence.findIndex((instance) => instance.id === id);
  const source = project.sequence[index];
  if (source === undefined) {
    return E.left(`There is no instance "${id}".`);
  }
  const instance: SectionInstance = {
    ...source,
    id: freshIdentifier(project, 'instance'),
    name: pipe(
      source.name,
      O.map((name) => `${name} copy`),
    ),
  };
  return E.right({
    instance,
    command: { kind: 'insert-instance', instance, at: O.some(index + 1) },
  });
};

/** One appearance removed, refused where it is the song's only one. */
export const removeInstanceCommand = (project: Project, id: Identifier): Either<string, Command> =>
  project.sequence.length <= 1
    ? E.left('A song keeps at least one section in its sequence.')
    : E.right({ kind: 'remove-instance', instance: id });

/** A label as typed: trimmed, empty clearing it back to the part's name. */
export const labelInstanceCommand = (id: Identifier, text: string): Command => {
  const trimmed = text.trim();
  return {
    kind: 'set-instance-label',
    instance: id,
    name: trimmed === '' ? O.none : O.some(trimmed),
  };
};

/**
 * One track silenced or sounded again for one instance. Silencing a
 * track that holds overrides clears those overrides first - the
 * domain rightly refuses an override on a silenced track, and a
 * drop should not send a person to clear bars by hand before it.
 * That many commands, that many undo steps, stated plainly.
 */
export const silenceInstanceCommands = (
  project: Project,
  id: Identifier,
  track: TrackIndex,
  state: 'silenced' | 'sounding',
): readonly Command[] => {
  const instance = project.sequence.find((candidate) => candidate.id === id);
  const cleared: readonly Command[] =
    state === 'silenced' && instance !== undefined
      ? instance.overrides
          .filter((override) => override.track === track)
          .map((override) => ({
            kind: 'clear-instance-override' as const,
            instance: id,
            track,
            bar: override.bar,
          }))
      : [];
  return [...cleared, { kind: 'set-instance-silence', instance: id, track, state }];
};

/**
 * One per-bar exception: a clip in full from a 1-based bar of the
 * part, or silence for exactly that bar. Whether it fits, overlaps,
 * or names a silenced track is the domain's judgment on the command.
 */
export const overrideCommand = (
  id: Identifier,
  track: TrackIndex,
  barValue: number,
  clip: Option<Identifier>,
): Either<string, Command> =>
  pipe(
    parseBarNumber(barValue),
    E.mapLeft(renderDomainError),
    E.map((bar): Command => ({
      kind: 'set-instance-override',
      instance: id,
      override: { track, bar, clip },
    })),
  );

/**
 * What one cell of an instance's exception grid states: the part
 * sounds as written, the bar is silenced for that track, or a named
 * clip replaces the part from that bar. The grid's whole vocabulary;
 * a silenced track is not a cell state - it stands over the row.
 */
export type ExceptionCell =
  | { readonly kind: 'part' }
  | { readonly kind: 'silence' }
  | { readonly kind: 'clip'; readonly clip: Identifier };

/**
 * One cell of the grid read off the instance: the override standing
 * at that track and 1-based bar, or the part whole where none does.
 */
export const exceptionCell = (
  instance: SectionInstance,
  track: TrackIndex,
  bar: number,
): ExceptionCell => {
  const standing = instance.overrides.find(
    (override) => override.track === track && override.bar === bar,
  );
  if (standing === undefined) {
    return { kind: 'part' };
  }
  return O.isSome(standing.clip)
    ? { kind: 'clip', clip: standing.clip.value }
    : { kind: 'silence' };
};

/**
 * Whether one clip fits as an exception at one 1-based bar of a
 * part: its bars within the bars from that bar to the part's end.
 * An override sounds its clip in full from its bar, and a clip
 * crossing the part's end is the domain's refusal - so the choice
 * states the fit before it is offered, and an unfitting clip is
 * no choice at all. The part as written and silence state no
 * clip, and always fit.
 */
export const clipFitsAt = (definition: SectionDefinition, bar: number, clip: Clip): boolean =>
  clip.bars <= definition.bars - bar + 1;

/**
 * Whether the part itself sounds on one track in one 1-based bar:
 * any of the part's placements on that track reaching into the
 * bar's span. The grid's ground under the exceptions - a cell over
 * sounding material and a cell over the part's own rest do not
 * read alike, before any exception is stated.
 */
export const partSoundsAt = (
  definition: SectionDefinition,
  timeSignature: TimeSignature,
  track: TrackIndex,
  bar: number,
): boolean => {
  const span = barTicks(timeSignature);
  const from = (bar - 1) * span;
  const to = bar * span;
  return definition.placements.some(
    (placement) =>
      placement.track === track && placement.start < to && placement.start + placement.length > from,
  );
};

/** The clips one track may be excepted with: its own kind, in clip order. */
export const overrideClips = (project: Project, track: TrackIndex): readonly Clip[] => {
  const standing = project.tracks.find((candidate) => candidate.index === track);
  return standing === undefined
    ? []
    : project.clips.filter((clip) =>
        standing.kind === 'drums' ? clip.kind === 'drum' : clip.kind === 'note',
      );
};

/**
 * The badge one expanded block carries, from its provenance: a clip
 * an override put there (no definition placement behind it) says
 * `override`, part material an override cut says `cut`, and a block
 * the part states whole says
 * nothing. Display only; the exception itself is edited by instance,
 * track, and bar in the inspector, never by this derived block.
 */
export const placementBadge = (placement: ExpandedPlacement): string | undefined =>
  placement.origin !== 'instance-override'
    ? undefined
    : O.isNone(placement.source)
      ? 'override'
      : 'cut';
