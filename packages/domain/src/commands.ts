import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import { pipe } from 'fp-ts/lib/function.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { DomainError } from './errors.ts';
import type { ChipRole, DrumKit, Key, TimeSignature } from './music.ts';
import type { Effects, MixerSettings, PresetSlotState } from './preset.ts';
import type {
  DurationTicks,
  Identifier,
  PresetSlot,
  Swing,
  Tempo,
  Tick,
} from './primitives.ts';
import type {
  Clip,
  Placement,
  Project,
  ProjectData,
  Scene,
  Section,
  Track,
} from './project.ts';
import { createProject } from './project.ts';
import type { TrackIndex } from './track-index.ts';

/**
 * Every edit a project accepts, as data. One gesture is one command,
 * applied by {@link applyCommand}; undo and redo are a history of the
 * immutable snapshots commands return, never inverse commands.
 *
 * The shapes follow the model rather than any one screen:
 *
 * - A clip is replaced whole, because a piano roll gesture already
 *   knows the clip it made, and editing a clip edits every use of it.
 *   Renaming is its own command, because a clip's name is its
 *   identifier: a replacement under a new identifier would leave every
 *   placement and scene naming the old one, so the rename moves the
 *   references with the clip, in the one gesture a person made.
 *   Duplicating a clip needs no command of its own: the copy is a whole
 *   clip under a fresh identifier, which is `add-clip`.
 * - A section and a scene are likewise replaced whole by their update
 *   commands, while placements have commands of their own, because
 *   those are the gestures the arrangement makes: place a clip whole,
 *   move a block across tracks and ticks at once, state a block's span,
 *   duplicate it, remove it.
 * - Trimming is one span command, not a command per edge. Dragging the
 *   left edge changes start, offset, and length together and dragging
 *   the right edge changes length alone, but either gesture already
 *   knows the whole span it made, so `set-placement-span` states start,
 *   offset, and length once: one gesture, one undoable command, and no
 *   sequence of edits that is only valid when applied in order.
 * - A placement is a named entity like a clip, so moving, trimming,
 *   duplicating, or removing an id that is not there is `not-found`,
 *   never a silent no-op: the command named something, and doing
 *   nothing would report success for an edit that never happened. A
 *   fresh id, for a placement or its copy, is passed in by the shell
 *   and judged for uniqueness like everything else.
 * - Sections are markers and placements are absolute ticks, so adding,
 *   updating, or removing a section does not shift any placement, in
 *   version 1 deliberately (ADR 0011). Inserting one lengthens the song
 *   and moves the later markers over music that stays where it was;
 *   shrinking the song past a placement is refused by revalidation
 *   rather than truncating or moving it. Ripple editing, if it is ever
 *   wanted, is a later decision, and a shell can already compose it
 *   from moves.
 * - Section and scene indexes are positions in song order, checked
 *   against the project they are applied to. Adding a section states
 *   where, or `none` for the end; scenes append.
 *
 * Nothing here carries a clock, a generated id, or randomness: a shell
 * that needs a fresh identifier passes it in.
 */
export type Command =
  | { readonly kind: 'set-title'; readonly title: string }
  | { readonly kind: 'set-author'; readonly author: Option<string> }
  | { readonly kind: 'set-comment'; readonly comment: Option<string> }
  | { readonly kind: 'set-tempo'; readonly tempo: Tempo }
  | { readonly kind: 'set-swing'; readonly swing: Swing }
  | { readonly kind: 'set-key'; readonly key: Option<Key> }
  | { readonly kind: 'set-drum-kit'; readonly drumKit: DrumKit }
  | { readonly kind: 'set-time-signature'; readonly timeSignature: TimeSignature }
  | { readonly kind: 'set-effects'; readonly effects: Effects }
  | { readonly kind: 'add-clip'; readonly clip: Clip }
  | { readonly kind: 'replace-clip'; readonly clip: Clip }
  | { readonly kind: 'remove-clip'; readonly clip: Identifier }
  | { readonly kind: 'rename-clip'; readonly clip: Identifier; readonly id: Identifier }
  | { readonly kind: 'add-section'; readonly section: Section; readonly at: Option<number> }
  | { readonly kind: 'update-section'; readonly sectionIndex: number; readonly section: Section }
  | { readonly kind: 'remove-section'; readonly sectionIndex: number }
  | { readonly kind: 'place-clip'; readonly placement: Placement }
  | {
      readonly kind: 'move-placement';
      readonly placement: Identifier;
      readonly track: TrackIndex;
      readonly start: Tick;
    }
  | {
      readonly kind: 'set-placement-span';
      readonly placement: Identifier;
      readonly start: Tick;
      readonly offset: Tick;
      readonly length: DurationTicks;
    }
  | {
      readonly kind: 'duplicate-placement';
      readonly source: Identifier;
      readonly id: Identifier;
      readonly track: TrackIndex;
      readonly start: Tick;
    }
  | { readonly kind: 'remove-placement'; readonly placement: Identifier }
  | { readonly kind: 'add-scene'; readonly scene: Scene }
  | { readonly kind: 'update-scene'; readonly sceneIndex: number; readonly scene: Scene }
  | { readonly kind: 'remove-scene'; readonly sceneIndex: number }
  | { readonly kind: 'set-track-preset'; readonly track: TrackIndex; readonly preset: PresetSlot }
  | { readonly kind: 'set-track-mixer'; readonly track: TrackIndex; readonly mixer: MixerSettings }
  | { readonly kind: 'set-track-role'; readonly track: TrackIndex; readonly role: ChipRole }
  | { readonly kind: 'set-track-name'; readonly track: TrackIndex; readonly name: Option<string> }
  | { readonly kind: 'set-preset-slot'; readonly slot: PresetSlot; readonly state: PresetSlotState };

/**
 * A position in a list, checked as written: a fractional index is not
 * rounded, and the error carries the bounds the project actually has.
 */
const indexIn = (
  field: string,
  value: number,
  max: number,
): Either<DomainError, number> =>
  !Number.isInteger(value)
    ? E.left({ kind: 'not-an-integer', field, value })
    : value < 0 || value > max
      ? E.left({ kind: 'out-of-range', field, value, min: 0, max })
      : E.right(value);

/**
 * A list with one position replaced.
 */
const replacedAt = <T>(list: readonly T[], index: number, item: T): readonly T[] =>
  list.map((current, position) => (position === index ? item : current));

/**
 * The project data with one section transformed, or the index error.
 */
const withSection = (
  project: Project,
  sectionIndex: number,
  transform: (section: Section) => Section,
): Either<DomainError, ProjectData> =>
  pipe(
    indexIn('section.index', sectionIndex, project.sections.length - 1),
    E.map((index) => ({
      ...project,
      sections: project.sections.map((section, position) =>
        position === index ? transform(section) : section,
      ),
    })),
  );

/**
 * The project data with one track transformed. Every track index
 * resolves in a valid project, so there is no index error to return.
 */
const withTrack = (
  project: Project,
  index: TrackIndex,
  transform: (track: Track) => Either<DomainError, Track>,
): Either<DomainError, ProjectData> =>
  pipe(
    project.tracks.reduce<Either<DomainError, readonly Track[]>>(
      (tracks, track) =>
        pipe(
          tracks,
          E.chain((done) =>
            track.index === index
              ? pipe(
                  transform(track),
                  E.map((changed) => [...done, changed]),
                )
              : E.right([...done, track]),
          ),
        ),
      E.right([]),
    ),
    E.map((tracks) => ({ ...project, tracks })),
  );

/**
 * A clip that must already exist, for the commands validation alone
 * cannot catch: replacing or removing nothing would otherwise succeed
 * by doing nothing.
 */
const existingClip = (project: Project, clip: Identifier): Either<DomainError, Identifier> =>
  project.clips.some((candidate) => candidate.id === clip)
    ? E.right(clip)
    : E.left({ kind: 'not-found', field: 'clip', value: clip });

/**
 * The placement an id names, which must exist: validation alone cannot
 * see that a move, a trim, a copy, or a removal named nothing, because
 * the unchanged project is still valid.
 */
const existingPlacement = (
  project: Project,
  placement: Identifier,
): Either<DomainError, Placement> =>
  pipe(
    O.fromNullable(project.placements.find((candidate) => candidate.id === placement)),
    E.fromOption((): DomainError => ({ kind: 'not-found', field: 'placement', value: placement })),
  );

/**
 * The project data with one named placement transformed in place, so
 * an edit does not reshuffle the list it touched, or the not-found
 * error.
 */
const withPlacement = (
  project: Project,
  placement: Identifier,
  transform: (placement: Placement) => Placement,
): Either<DomainError, ProjectData> =>
  pipe(
    existingPlacement(project, placement),
    E.map(() => ({
      ...project,
      placements: project.placements.map((candidate) =>
        candidate.id === placement ? transform(candidate) : candidate,
      ),
    })),
  );

/**
 * What a command does to the data, before the invariants judge it.
 * Only what validation cannot see is checked here: positions, a clip
 * or placement that must exist, and the drum track having no preset or
 * chip role.
 */
const applied = (project: Project, command: Command): Either<DomainError, ProjectData> => {
  switch (command.kind) {
    case 'set-title':
      return E.right({ ...project, title: command.title });
    case 'set-author':
      return E.right({ ...project, author: command.author });
    case 'set-comment':
      return E.right({ ...project, comment: command.comment });
    case 'set-tempo':
      return E.right({ ...project, tempo: command.tempo });
    case 'set-swing':
      return E.right({ ...project, swing: command.swing });
    case 'set-key':
      return E.right({ ...project, key: command.key });
    case 'set-drum-kit':
      return E.right({ ...project, drumKit: command.drumKit });
    case 'set-time-signature':
      return E.right({ ...project, timeSignature: command.timeSignature });
    case 'set-effects':
      return E.right({ ...project, effects: command.effects });
    case 'add-clip':
      return E.right({ ...project, clips: [...project.clips, command.clip] });
    case 'replace-clip':
      return pipe(
        existingClip(project, command.clip.id),
        E.map(() => ({
          ...project,
          clips: project.clips.map((clip) => (clip.id === command.clip.id ? command.clip : clip)),
        })),
      );
    case 'remove-clip':
      return pipe(
        existingClip(project, command.clip),
        E.map(() => ({
          ...project,
          clips: project.clips.filter((clip) => clip.id !== command.clip),
        })),
      );
    case 'rename-clip':
      return pipe(
        existingClip(project, command.clip),
        E.map(() => ({
          ...project,
          clips: project.clips.map((clip) =>
            clip.id === command.clip ? { ...clip, id: command.id } : clip,
          ),
          placements: project.placements.map((placement) =>
            placement.clip === command.clip ? { ...placement, clip: command.id } : placement,
          ),
          scenes: project.scenes.map((scene) => ({
            ...scene,
            clips: scene.clips.map((assignment) =>
              assignment.clip === command.clip ? { ...assignment, clip: command.id } : assignment,
            ),
          })),
        })),
      );
    case 'add-section':
      return pipe(
        indexIn(
          'section.index',
          pipe(
            command.at,
            O.getOrElse(() => project.sections.length),
          ),
          project.sections.length,
        ),
        E.map((index) => ({
          ...project,
          sections: [
            ...project.sections.slice(0, index),
            command.section,
            ...project.sections.slice(index),
          ],
        })),
      );
    case 'update-section':
      return withSection(project, command.sectionIndex, () => command.section);
    case 'remove-section':
      return pipe(
        indexIn('section.index', command.sectionIndex, project.sections.length - 1),
        E.map((index) => ({
          ...project,
          sections: project.sections.filter((_, position) => position !== index),
        })),
      );
    case 'place-clip':
      return E.right({ ...project, placements: [...project.placements, command.placement] });
    case 'move-placement':
      return withPlacement(project, command.placement, (placement) => ({
        ...placement,
        track: command.track,
        start: command.start,
      }));
    case 'set-placement-span':
      return withPlacement(project, command.placement, (placement) => ({
        ...placement,
        start: command.start,
        offset: command.offset,
        length: command.length,
      }));
    case 'duplicate-placement':
      return pipe(
        existingPlacement(project, command.source),
        E.map((source) => ({
          ...project,
          placements: [
            ...project.placements,
            { ...source, id: command.id, track: command.track, start: command.start },
          ],
        })),
      );
    case 'remove-placement':
      return pipe(
        existingPlacement(project, command.placement),
        E.map(() => ({
          ...project,
          placements: project.placements.filter(
            (placement) => placement.id !== command.placement,
          ),
        })),
      );
    case 'add-scene':
      return E.right({ ...project, scenes: [...project.scenes, command.scene] });
    case 'update-scene':
      return pipe(
        indexIn('scene.index', command.sceneIndex, project.scenes.length - 1),
        E.map((index) => ({ ...project, scenes: replacedAt(project.scenes, index, command.scene) })),
      );
    case 'remove-scene':
      return pipe(
        indexIn('scene.index', command.sceneIndex, project.scenes.length - 1),
        E.map((index) => ({
          ...project,
          scenes: project.scenes.filter((_, position) => position !== index),
        })),
      );
    case 'set-track-preset':
      return withTrack(project, command.track, (track) =>
        track.kind === 'chip'
          ? E.right({ ...track, preset: command.preset })
          : E.left({ kind: 'invalid-project', reason: 'the drum track has no preset' }),
      );
    case 'set-track-mixer':
      return withTrack(project, command.track, (track) =>
        E.right({ ...track, mixer: command.mixer }),
      );
    case 'set-track-role':
      return withTrack(project, command.track, (track) =>
        track.kind === 'chip'
          ? E.right({ ...track, role: command.role })
          : E.left({ kind: 'invalid-project', reason: 'the drum track has no chip role' }),
      );
    case 'set-track-name':
      return withTrack(project, command.track, (track) =>
        E.right({ ...track, name: command.name }),
      );
    case 'set-preset-slot':
      return E.right({
        ...project,
        presets: replacedAt(project.presets, command.slot, command.state),
      });
  }
};

/**
 * Applies one edit, returning the new project or the exact reason it is
 * refused. The project given is never mutated, and the result is
 * revalidated whole through {@link createProject}, so a command cannot
 * know a weaker set of rules than a parser: removing a clip a
 * placement or a scene still uses, dragging a block onto another or
 * past the song end, shrinking the song past a placement, and changing
 * the meter under clips and placements written to the old bar line are
 * all refused by the same invariants, with the same errors.
 */
export const applyCommand = (project: Project, command: Command): Either<DomainError, Project> =>
  pipe(applied(project, command), E.chain(createProject));
