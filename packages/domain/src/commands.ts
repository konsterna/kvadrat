import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import { pipe } from 'fp-ts/lib/function.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { DraftRequest } from './draft.ts';
import { draftProjectData } from './draft.ts';
import type { DrumPatternRequest } from './drum-patterns.ts';
import { drumPatternProjectData } from './drum-patterns.ts';
import type { StructureTemplateRequest } from './template.ts';
import { templateProjectData } from './template.ts';
import type { DomainError } from './errors.ts';
import type { ChipRole, DrumKit, Key, TimeSignature } from './music.ts';
import type { Effects, MixerSettings, PresetSlotState } from './preset.ts';
import type {
  BarNumber,
  DurationTicks,
  Identifier,
  PresetSlot,
  Swing,
  Tempo,
  Tick,
} from './primitives.ts';
import { parseIdentifier, parseTick } from './primitives.ts';
import type {
  Clip,
  ExpandedPlacement,
  InstanceOverride,
  Placement,
  Project,
  ProjectData,
  Scene,
  Section,
  SectionDefinition,
  SectionInstance,
  Track,
} from './project.ts';
import { createProject, instanceStartTicks } from './project.ts';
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
 * - Sections are parts and the song is a sequence (ADR 0028). The
 *   parts commands state definitions, placements inside a part,
 *   instances, overrides, and silences directly. The older timeline
 *   commands are shims until the modes interface replaces them: an
 *   absolute edit lands in the part under it, so a repeated block
 *   edits every appearance, a block shaped by an instance override is
 *   refused, and inserting or removing a section shifts later
 *   instances whole. A shrink past a placement is refused by
 *   revalidation rather than truncating or moving music silently.
 * - Section and scene indexes are positions in song order, checked
 *   against the project they are applied to. Adding a section states
 *   where, or `none` for the end; scenes append. Clearing the scenes
 *   is a command of its own beside removing one: scenes are reserved
 *   performance data with no editor yet (ADR 0030), a clip one uses
 *   cannot be deleted, and a song that carries them is owed one
 *   undoable way out rather than a removal a scene at a time. It
 *   states nothing to find, so a song with no scenes clears to
 *   itself; the screen offers it only where scenes stand.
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
  | { readonly kind: 'add-section-definition'; readonly section: SectionDefinition }
  | { readonly kind: 'update-section-definition'; readonly section: SectionDefinition }
  | { readonly kind: 'remove-section-definition'; readonly section: Identifier }
  | {
      readonly kind: 'place-in-section';
      readonly section: Identifier;
      readonly placement: Placement;
    }
  | {
      readonly kind: 'update-section-placement';
      readonly section: Identifier;
      readonly placement: Placement;
    }
  | {
      readonly kind: 'remove-section-placement';
      readonly section: Identifier;
      readonly placement: Identifier;
    }
  | { readonly kind: 'insert-instance'; readonly instance: SectionInstance; readonly at: Option<number> }
  | { readonly kind: 'remove-instance'; readonly instance: Identifier }
  | { readonly kind: 'move-instance'; readonly instance: Identifier; readonly to: number }
  | {
      readonly kind: 'set-instance-override';
      readonly instance: Identifier;
      readonly override: InstanceOverride;
    }
  | {
      readonly kind: 'clear-instance-override';
      readonly instance: Identifier;
      readonly track: TrackIndex;
      readonly bar: BarNumber;
    }
  | {
      readonly kind: 'set-instance-silence';
      readonly instance: Identifier;
      readonly track: TrackIndex;
      readonly state: 'silenced' | 'sounding';
    }
  | { readonly kind: 'set-instance-label'; readonly instance: Identifier; readonly name: Option<string> }
  | { readonly kind: 'clear-instance-exceptions'; readonly instance: Identifier }
  | { readonly kind: 'add-scene'; readonly scene: Scene }
  | { readonly kind: 'update-scene'; readonly sceneIndex: number; readonly scene: Scene }
  | { readonly kind: 'remove-scene'; readonly sceneIndex: number }
  | { readonly kind: 'clear-scenes' }
  | { readonly kind: 'set-track-preset'; readonly track: TrackIndex; readonly preset: PresetSlot }
  | { readonly kind: 'set-track-mixer'; readonly track: TrackIndex; readonly mixer: MixerSettings }
  | { readonly kind: 'set-track-role'; readonly track: TrackIndex; readonly role: ChipRole }
  | { readonly kind: 'set-track-name'; readonly track: TrackIndex; readonly name: Option<string> }
  | { readonly kind: 'set-preset-slot'; readonly slot: PresetSlot; readonly state: PresetSlotState }
  | { readonly kind: 'generate-draft'; readonly draft: DraftRequest }
  | { readonly kind: 'apply-structure-template'; readonly template: StructureTemplateRequest }
  | { readonly kind: 'add-drum-pattern'; readonly pattern: DrumPatternRequest };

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
): Either<DomainError, ExpandedPlacement> =>
  pipe(
    O.fromNullable(
      project.placements.find(
        (candidate) =>
          candidate.id === placement ||
          (O.isSome(candidate.source) && candidate.source.value === placement),
      ),
    ),
    E.fromOption((): DomainError => ({ kind: 'not-found', field: 'placement', value: placement })),
  );

/** A generated id no stated id uses, `prefix-1`, `prefix-2`, and so on. */
const freshId = (prefix: string, taken: readonly string[], attempt = 1): Identifier => {
  const candidate = `${prefix}-${String(attempt)}`;
  return taken.includes(candidate)
    ? freshId(prefix, taken, attempt + 1)
    : pipe(
        parseIdentifier(candidate),
        E.getOrElse((): Identifier => {
          throw new Error(`Generated id was not an identifier: ${candidate}`);
        }),
      );
};

/** The definition an id names, or the not-found error. */
const existingDefinition = (
  project: Project,
  id: Identifier,
): Either<DomainError, SectionDefinition> =>
  pipe(
    O.fromNullable(project.sectionDefinitions.find((section) => section.id === id)),
    E.fromOption((): DomainError => ({ kind: 'not-found', field: 'section', value: id })),
  );

/** The instance an id names, or the not-found error. */
const existingInstance = (
  project: Project,
  id: Identifier,
): Either<DomainError, SectionInstance> =>
  pipe(
    O.fromNullable(project.sequence.find((instance) => instance.id === id)),
    E.fromOption((): DomainError => ({ kind: 'not-found', field: 'instance', value: id })),
  );

/** The data with one definition transformed. */
const withDefinition = (
  project: Project,
  id: Identifier,
  transform: (section: SectionDefinition) => SectionDefinition,
): Either<DomainError, ProjectData> =>
  pipe(
    existingDefinition(project, id),
    E.map(() => ({
      ...project,
      sectionDefinitions: project.sectionDefinitions.map((section) =>
        section.id === id ? transform(section) : section,
      ),
    })),
  );

/** The data with one instance transformed. */
const withInstance = (
  project: Project,
  id: Identifier,
  transform: (instance: SectionInstance) => SectionInstance,
): Either<DomainError, ProjectData> =>
  pipe(
    existingInstance(project, id),
    E.map(() => ({
      ...project,
      sequence: project.sequence.map((instance) =>
        instance.id === id ? transform(instance) : instance,
      ),
    })),
  );

/**
 * The instance an absolute tick starts in (the last starting at or before
 * it), with its start: how a timeline gesture finds the part it edits.
 */
const homeInstance = (
  project: Project,
  start: number,
): { readonly instance: SectionInstance; readonly at: number } => {
  const starts = instanceStartTicks(project);
  const index = starts.reduce((home, at, position) => (at <= start ? position : home), 0);
  const instance = project.sequence[index];
  if (instance === undefined) {
    throw new Error('A valid project had no sequence instance');
  }
  return { instance, at: starts[index] ?? 0 };
};

/** Brands a tick command arithmetic has proven non-negative. */
const tickOf = (value: number): Tick =>
  pipe(
    parseTick(Math.max(0, value)),
    E.getOrElse((): Tick => {
      throw new Error(`Proven tick was not a tick: ${String(value)}`);
    }),
  );

/** The data with a placement put into the definition an absolute start falls in. */
const placedAbsolute = (
  project: Project,
  placement: Placement,
  without: Option<Identifier>,
): Either<DomainError, ProjectData> => {
  const home = homeInstance(project, placement.start);
  const relative = { ...placement, start: tickOf(placement.start - home.at) };
  return E.right({
    ...project,
    sectionDefinitions: project.sectionDefinitions.map((section) => {
      const kept = section.placements.filter(
        (candidate) => O.isNone(without) || candidate.id !== without.value,
      );
      return section.id === home.instance.section
        ? { ...section, placements: [...kept, relative] }
        : { ...section, placements: kept };
    }),
  });
};

/**
 * A timeline block a gesture may edit as definition material. A block an
 * instance override shaped is refused by name: editing it as the part
 * would silently rewrite every instance, and the override commands are
 * where that exception lives.
 */
const editablePlacement = (
  project: Project,
  id: Identifier,
): Either<DomainError, ExpandedPlacement> =>
  pipe(
    existingPlacement(project, id),
    E.chain((placement) =>
      placement.origin === 'section' && O.isSome(placement.source)
        ? E.right(placement)
        : E.left({
            kind: 'invalid-project',
            reason: 'this block is shaped by an instance override; edit the override',
          }),
    ),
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
          sectionDefinitions: project.sectionDefinitions.map((section) => ({
            ...section,
            placements: section.placements.map((placement) =>
              placement.clip === command.clip ? { ...placement, clip: command.id } : placement,
            ),
          })),
          sequence: project.sequence.map((instance) => ({
            ...instance,
            overrides: instance.overrides.map((override) =>
              O.isSome(override.clip) && override.clip.value === command.clip
                ? { ...override, clip: O.some(command.id) }
                : override,
            ),
          })),
          scenes: project.scenes.map((scene) => ({
            ...scene,
            clips: scene.clips.map((assignment) =>
              assignment.clip === command.clip ? { ...assignment, clip: command.id } : assignment,
            ),
          })),
        })),
      );
    case 'add-section': {
      // A timeline section is a new empty part plus one instance of it.
      const section = freshId(
        'section',
        project.sectionDefinitions.map((candidate) => candidate.id),
      );
      const instance = freshId(
        'instance',
        project.sequence.map((candidate) => candidate.id),
      );
      return pipe(
        indexIn(
          'section.index',
          pipe(
            command.at,
            O.getOrElse(() => project.sequence.length),
          ),
          project.sequence.length,
        ),
        E.map((index) => ({
          ...project,
          sectionDefinitions: [
            ...project.sectionDefinitions,
            { id: section, ...command.section, placements: [] },
          ],
          sequence: [
            ...project.sequence.slice(0, index),
            { id: instance, section, name: O.none, overrides: [], silencedTracks: [] },
            ...project.sequence.slice(index),
          ],
        })),
      );
    }
    case 'update-section':
      // Editing the part an instance shows, so every instance follows.
      return pipe(
        indexIn('section.index', command.sectionIndex, project.sequence.length - 1),
        E.chain((index) => {
          const instance = project.sequence[index];
          return instance === undefined
            ? E.left({ kind: 'not-found', field: 'section', value: String(index) })
            : pipe(
                withDefinition(project, instance.section, (section) => ({
                  ...section,
                  ...command.section,
                })),
                E.map((data) => ({
                  ...data,
                  sequence: data.sequence.map((candidate) =>
                    candidate.id === instance.id ? { ...candidate, name: O.none } : candidate,
                  ),
                })),
              );
        }),
      );
    case 'remove-section':
      // Removing a timeline section removes the instance; the part stays.
      return pipe(
        indexIn('section.index', command.sectionIndex, project.sequence.length - 1),
        E.map((index) => ({
          ...project,
          sequence: project.sequence.filter((_, position) => position !== index),
        })),
      );
    case 'place-clip':
      return placedAbsolute(project, command.placement, O.none);
    case 'move-placement':
      return pipe(
        editablePlacement(project, command.placement),
        E.chain((placement) =>
          placedAbsolute(
            project,
            {
              id: O.isSome(placement.source) ? placement.source.value : placement.id,
              track: command.track,
              clip: placement.clip,
              start: command.start,
              offset: placement.offset,
              length: placement.length,
            },
            placement.source,
          ),
        ),
      );
    case 'set-placement-span':
      return pipe(
        editablePlacement(project, command.placement),
        E.chain((placement) =>
          placedAbsolute(
            project,
            {
              id: O.isSome(placement.source) ? placement.source.value : placement.id,
              track: placement.track,
              clip: placement.clip,
              start: command.start,
              offset: command.offset,
              length: command.length,
            },
            placement.source,
          ),
        ),
      );
    case 'duplicate-placement':
      return pipe(
        existingPlacement(project, command.source),
        E.chain((source) =>
          placedAbsolute(
            project,
            {
              id: command.id,
              track: command.track,
              clip: source.clip,
              start: command.start,
              offset: source.offset,
              length: source.length,
            },
            O.none,
          ),
        ),
      );
    case 'remove-placement':
      return pipe(
        editablePlacement(project, command.placement),
        E.map((placement) => ({
          ...project,
          sectionDefinitions: project.sectionDefinitions.map((section) => ({
            ...section,
            placements: section.placements.filter(
              (candidate) => O.isNone(placement.source) || candidate.id !== placement.source.value,
            ),
          })),
        })),
      );
    case 'add-section-definition':
      return E.right({
        ...project,
        sectionDefinitions: [...project.sectionDefinitions, command.section],
      });
    case 'update-section-definition':
      return withDefinition(project, command.section.id, () => command.section);
    case 'remove-section-definition':
      return pipe(
        existingDefinition(project, command.section),
        E.map(() => ({
          ...project,
          sectionDefinitions: project.sectionDefinitions.filter(
            (section) => section.id !== command.section,
          ),
        })),
      );
    case 'place-in-section':
      return withDefinition(project, command.section, (section) => ({
        ...section,
        placements: [...section.placements, command.placement],
      }));
    case 'update-section-placement':
      return pipe(
        existingDefinition(project, command.section),
        E.chain((section) =>
          section.placements.some((candidate) => candidate.id === command.placement.id)
            ? withDefinition(project, command.section, (current) => ({
                ...current,
                placements: current.placements.map((candidate) =>
                  candidate.id === command.placement.id ? command.placement : candidate,
                ),
              }))
            : E.left({ kind: 'not-found', field: 'placement', value: command.placement.id }),
        ),
      );
    case 'remove-section-placement':
      return pipe(
        existingDefinition(project, command.section),
        E.chain((section) =>
          section.placements.some((candidate) => candidate.id === command.placement)
            ? withDefinition(project, command.section, (current) => ({
                ...current,
                placements: current.placements.filter(
                  (candidate) => candidate.id !== command.placement,
                ),
              }))
            : E.left({ kind: 'not-found', field: 'placement', value: command.placement }),
        ),
      );
    case 'insert-instance':
      return pipe(
        indexIn(
          'instance.index',
          pipe(
            command.at,
            O.getOrElse(() => project.sequence.length),
          ),
          project.sequence.length,
        ),
        E.map((index) => ({
          ...project,
          sequence: [
            ...project.sequence.slice(0, index),
            command.instance,
            ...project.sequence.slice(index),
          ],
        })),
      );
    case 'remove-instance':
      return pipe(
        existingInstance(project, command.instance),
        E.map(() => ({
          ...project,
          sequence: project.sequence.filter((instance) => instance.id !== command.instance),
        })),
      );
    case 'move-instance':
      return pipe(
        existingInstance(project, command.instance),
        E.chain((instance) =>
          pipe(
            indexIn('instance.index', command.to, project.sequence.length - 1),
            E.map((to) => {
              const rest = project.sequence.filter(
                (candidate) => candidate.id !== command.instance,
              );
              return {
                ...project,
                sequence: [...rest.slice(0, to), instance, ...rest.slice(to)],
              };
            }),
          ),
        ),
      );
    case 'set-instance-override':
      return withInstance(project, command.instance, (instance) => ({
        ...instance,
        overrides: [
          ...instance.overrides.filter(
            (override) =>
              override.track !== command.override.track || override.bar !== command.override.bar,
          ),
          command.override,
        ],
      }));
    case 'clear-instance-override':
      return withInstance(project, command.instance, (instance) => ({
        ...instance,
        overrides: instance.overrides.filter(
          (override) => override.track !== command.track || override.bar !== command.bar,
        ),
      }));
    case 'set-instance-silence':
      return withInstance(project, command.instance, (instance) => ({
        ...instance,
        silencedTracks:
          command.state === 'silenced'
            ? instance.silencedTracks.includes(command.track)
              ? instance.silencedTracks
              : [...instance.silencedTracks, command.track]
            : instance.silencedTracks.filter((track) => track !== command.track),
      }));
    case 'set-instance-label':
      // A label names one appearance only; the definition keeps its name.
      return withInstance(project, command.instance, (instance) => ({
        ...instance,
        name: command.name,
      }));
    case 'clear-instance-exceptions':
      // Back to the part whole in one gesture: overrides and silences go,
      // the label stands, because a label is a name, not an exception.
      return withInstance(project, command.instance, (instance) => ({
        ...instance,
        overrides: [],
        silencedTracks: [],
      }));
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
    case 'clear-scenes':
      // The reserved performance data whole, and nothing else: clips,
      // parts, and the sequence stand, so revalidation has no
      // reference left dangling by it.
      return E.right({ ...project, scenes: [] });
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
    case 'generate-draft':
      // One gesture, one undo step: the whole band, or the named
      // refusal and nothing (ADR 0043). Revalidation below judges the
      // result by the same invariants as a parser.
      return draftProjectData(project, command.draft);
    case 'apply-structure-template':
      // One gesture, one undo step: the whole skeleton, or the named
      // refusal and nothing (ADR 0044).
      return templateProjectData(project, command.template);
    case 'add-drum-pattern':
      // One gesture, one undo step: the pattern's clip in the
      // library, or the named refusal and nothing (ADR 0046).
      return drumPatternProjectData(project, command.pattern);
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
