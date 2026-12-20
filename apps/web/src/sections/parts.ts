import type { Command } from '@kvadrat/domain/commands';
import { barTicks } from '@kvadrat/domain/music';
import type { Identifier, Tick } from '@kvadrat/domain/primitives';
import { parseBarCount, parseIdentifier } from '@kvadrat/domain/primitives';
import type { Placement, Project, SectionDefinition } from '@kvadrat/domain/project';
import { createProject } from '@kvadrat/domain/project';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import { pipe } from 'fp-ts/lib/function.js';
import * as O from 'fp-ts/lib/Option.js';

import { clipLengthTicks, placementEndTick, tickOfProven } from '../arrange/geometry';
import type { ClipAudition } from '../audio/clip-audition';
import { freshIdentifier, renderDomainError } from '../state/editor-state';

/**
 * The reusable parts of ADR 0028, purely: where a definition returns
 * in the sequence, the one command creating, copying, renaming and
 * resizing, or deleting one means, placement gestures read into the
 * part they stand in, and the throwaway two-pass project a part-only
 * loop sounds through.
 *
 * Nothing musically legal is decided here. A placement past the part
 * end, a shrink past a placement or an instance override, a song
 * grown past its bars: the domain judges the command and the screen
 * shows its refusal. What lives here is what a screen knows: a used
 * part refused by its uses rather than by a dangling reference, the
 * bars a resize gains continuing the chords before them, fresh
 * identifiers that stay globally unique across every definition, and
 * a drag the gesture module read against a relative timeline stated
 * as the section command it always meant. There are no real copies
 * of a sequenced part: editing a definition changes every instance,
 * and duplicating a part is the one deliberate copy, under fresh
 * placement identifiers, because placement ids are global.
 */

/** One return of a part: the instance, its place, its first bar, its label. */
export type DefinitionUse = {
  readonly instance: Identifier;
  readonly position: number;
  readonly startBar: number;
  readonly label: string;
};

/** A definition and the one command that adds it, stated together. */
export type MadeSection = { readonly definition: SectionDefinition; readonly command: Command };

/** The definition an identifier names, where the project holds it. */
export const definitionOf = (
  project: Project,
  id: Identifier,
): SectionDefinition | undefined =>
  project.sectionDefinitions.find((section) => section.id === id);

/**
 * Where a part returns in the sequence, in song order: 1-based
 * position, 1-based first bar, and the label that appearance shows.
 * An unused part states no uses, which is material, not an error.
 */
export const definitionUsage = (project: Project, id: Identifier): readonly DefinitionUse[] =>
  project.sequence.flatMap((instance, index) => {
    const definition = definitionOf(project, instance.section);
    if (instance.section !== id || definition === undefined) {
      return [];
    }
    const startBar =
      project.sequence
        .slice(0, index)
        .reduce((total, earlier) => total + (definitionOf(project, earlier.section)?.bars ?? 0), 1);
    return [
      {
        instance: instance.id,
        position: index + 1,
        startBar,
        label: O.isSome(instance.name) ? instance.name.value : definition.name,
      },
    ];
  });

/** The uses of a part in words: `#2 "Chorus 2" at bar 5`, comma by comma. */
export const usageWords = (uses: readonly DefinitionUse[]): string =>
  uses
    .map((use) => `#${String(use.position)} "${use.label}" at bar ${String(use.startBar)}`)
    .join(', ');

/** Four bars, the length a fresh part states. */
const freshBars = (): SectionDefinition['bars'] =>
  pipe(
    parseBarCount(4),
    E.getOrElse((): SectionDefinition['bars'] => {
      throw new Error('Four bars was not a bar count');
    }),
  );

/** The first name of a shape no definition holds: `Section 1`, `Chorus copy 2`. */
const freshName = (project: Project, shape: (attempt: number) => string): string => {
  const taken = new Set(project.sectionDefinitions.map((section) => section.name));
  /** The first attempt nobody holds. */
  const seek = (attempt: number): string =>
    taken.has(shape(attempt)) ? seek(attempt + 1) : shape(attempt);
  return seek(1);
};

/**
 * A fresh four-bar part, chords unstated, nothing placed, and not yet
 * sequenced: material first, the song's sequence is the Song mode's
 * to state. Its name is the first `Section N` no part holds.
 */
export const newSectionDefinition = (project: Project): MadeSection => {
  const definition: SectionDefinition = {
    id: freshIdentifier(project, 'section'),
    name: freshName(project, (attempt) => `Section ${String(attempt)}`),
    bars: freshBars(),
    chords: O.none,
    placements: [],
  };
  return { definition, command: { kind: 'add-section-definition', section: definition } };
};

/**
 * One part copied whole under fresh identifiers - the deliberate
 * copy, for a final chorus that really is different music. Every
 * placement takes a globally fresh id, sequenced past the copies
 * before it, and the copy stands unused until the sequence names it.
 */
export const duplicateSectionDefinition = (
  project: Project,
  id: Identifier,
): Either<string, MadeSection> => {
  const source = definitionOf(project, id);
  if (source === undefined) {
    return E.left(`There is no section "${id}".`);
  }
  const section = freshIdentifier(project, 'section');
  const standing = new Set<string>([
    section,
    ...project.tracks.map((track) => track.id),
    ...project.clips.map((clip) => clip.id),
    ...project.placements.map((placement) => placement.id),
    ...project.sectionDefinitions.map((candidate) => candidate.id),
    ...project.sectionDefinitions.flatMap((candidate) =>
      candidate.placements.map((placement) => placement.id),
    ),
    ...project.sequence.map((instance) => instance.id),
  ]);
  const placements = source.placements.reduce<readonly Placement[]>((made, placement) => {
    const taken = new Set<string>([...standing, ...made.map((copy) => copy.id)]);
    /** A fresh id past the project and the copies already made. */
    const seek = (attempt: number): Identifier => {
      const candidate = parseIdentifier(`${placement.clip}-${String(attempt)}`);
      return E.isRight(candidate) && !taken.has(candidate.right)
        ? candidate.right
        : seek(attempt + 1);
    };
    return [...made, { ...placement, id: seek(1) }];
  }, []);
  const definition: SectionDefinition = {
    ...source,
    id: section,
    name: freshName(project, (attempt) =>
      attempt === 1 ? `${source.name} copy` : `${source.name} copy ${String(attempt)}`,
    ),
    placements,
  };
  return E.right({ definition, command: { kind: 'add-section-definition', section: definition } });
};

/**
 * A part deleted, or refused by its uses in words: a sequenced part
 * names every return standing in the way, and the last part stands,
 * because a song holds at least one. The domain refuses both too;
 * this is the same refusal with the addresses a person can act on.
 */
export const removeSectionDefinitionCommand = (
  project: Project,
  id: Identifier,
): Either<string, Command> => {
  const definition = definitionOf(project, id);
  if (definition === undefined) {
    return E.left(`There is no section "${id}".`);
  }
  const uses = definitionUsage(project, id);
  if (uses.length > 0) {
    return E.left(
      `"${definition.name}" is in the song ${String(uses.length)} time${uses.length === 1 ? '' : 's'}: ` +
        `${usageWords(uses)}. Remove those instances first.`,
    );
  }
  return project.sectionDefinitions.length <= 1
    ? E.left('A song keeps at least one section.')
    : E.right({ kind: 'remove-section-definition', section: id });
};

/**
 * A part's name and bars in the one command a gesture means. Stated
 * chords follow the bars - gained bars continue the state before
 * them, lost bars take their chords - and an unstated part stays
 * unstated. A shrink past a placement or an override, an empty name,
 * and a song grown too long are the domain's refusals.
 */
export const editSectionDefinitionCommand = (
  project: Project,
  id: Identifier,
  name: string,
  barsValue: number,
): Either<string, Command> => {
  const definition = definitionOf(project, id);
  if (definition === undefined) {
    return E.left(`There is no section "${id}".`);
  }
  return pipe(
    parseBarCount(barsValue),
    E.mapLeft(renderDomainError),
    E.map((bars): Command => ({
      kind: 'update-section-definition',
      section: {
        ...definition,
        name,
        bars,
        chords: pipe(
          definition.chords,
          O.map((stated) => [
            ...stated.slice(0, bars),
            ...Array.from({ length: Math.max(0, bars - stated.length) }, () => [
              { kind: 'continuation' } as const,
            ]),
          ]),
        ),
      },
    })),
  );
};

/** A part's progression unstated again, absent where the part is not there. */
export const clearSectionChordsCommand = (
  project: Project,
  id: Identifier,
): Command | undefined => {
  const definition = definitionOf(project, id);
  return definition === undefined
    ? undefined
    : { kind: 'update-section-definition', section: { ...definition, chords: O.none } };
};

/**
 * One clip placed whole inside a part at a relative tick. The clip
 * kind against the track, overlap, and the part end are the domain's
 * refusals; absent only where the clip is not in the project.
 */
export const placeClipInSectionCommand = (
  project: Project,
  section: Identifier,
  clipId: Identifier,
  track: TrackIndex,
  start: Tick,
): Command | undefined => {
  const clip = project.clips.find((candidate) => candidate.id === clipId);
  return clip === undefined
    ? undefined
    : {
        kind: 'place-in-section',
        section,
        placement: {
          id: freshIdentifier(project, clip.id),
          track,
          clip: clip.id,
          start,
          offset: tickOfProven(0),
          length: clipLengthTicks(project.timeSignature, clip),
        },
      };
};

/**
 * A drag the gesture module read - a move, a trim, an option copy,
 * against the part's relative timeline - stated as the section
 * command it means, never through the absolute timeline shims: the
 * part under the hand is the part edited, by identifier. Any other
 * command stands as it was, because no drag states one.
 */
export const sectionPlacementCommand = (
  section: Identifier,
  placement: Placement,
  command: Command,
): Command => {
  if (command.kind === 'move-placement') {
      return {
        kind: 'update-section-placement',
        section,
        placement: { ...placement, track: command.track, start: command.start },
      };
  }
  if (command.kind === 'set-placement-span') {
      return {
        kind: 'update-section-placement',
        section,
        placement: {
          ...placement,
          start: command.start,
          offset: command.offset,
          length: command.length,
        },
      };
  }
  if (command.kind === 'duplicate-placement') {
      return {
        kind: 'place-in-section',
        section,
        placement: { ...placement, id: command.id, track: command.track, start: command.start },
      };
  }
  return command;
};

/** One block repeated where it ends, inside its part; the domain judges room. */
export const duplicateSectionPlacementCommand = (
  project: Project,
  section: Identifier,
  placement: Placement,
): Command => ({
  kind: 'place-in-section',
  section,
  placement: {
    ...placement,
    id: freshIdentifier(project, placement.clip),
    start: placementEndTick(placement),
  },
});

/**
 * The throwaway two-pass project for hearing one part alone, the
 * clip audition's shape at part size: the song's tempo, meter,
 * swing, kit, effects, presets, tracks (mixer standing, because a
 * part is heard as the song mixes it), and clips, only this part,
 * sequenced twice so the looped second pass carries the first pass's
 * tails. The domain judges the copy whole; the song is not touched,
 * so an unused part sounds without inventing an instance in it.
 */
export const partAuditionProject = (
  project: Project,
  id: Identifier,
): Either<string, ClipAudition> => {
  const definition = definitionOf(project, id);
  if (definition === undefined) {
    return E.left(`There is no section "${id}".`);
  }
  const made = createProject({
    title: project.title,
    author: project.author,
    comment: project.comment,
    tempo: project.tempo,
    timeSignature: project.timeSignature,
    key: project.key,
    swing: project.swing,
    drumKit: project.drumKit,
    tracks: project.tracks,
    clips: project.clips,
    sectionDefinitions: [definition],
    sequence: [
      {
        id: freshIdentifier(project, 'audition-first'),
        section: definition.id,
        name: O.none,
        overrides: [],
        silencedTracks: [],
      },
      {
        id: freshIdentifier(project, 'audition-second'),
        section: definition.id,
        name: O.none,
        overrides: [],
        silencedTracks: [],
      },
    ],
    scenes: [],
    presets: project.presets,
    effects: project.effects,
  });
  return E.isLeft(made)
    ? E.left(renderDomainError(made.left))
    : E.right({
        project: made.right,
        clipTicks: tickOfProven(definition.bars * barTicks(project.timeSignature)),
      });
};
