import type { Command } from '@kvadrat/domain/commands';
import type { Identifier } from '@kvadrat/domain/primitives';
import type { Clip, Project, Track } from '@kvadrat/domain/project';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import { pipe } from 'fp-ts/lib/function.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

/**
 * Scene editing as domain commands, and nothing else: a scene is
 * project data - it undoes, autosaves, and exports - where a
 * performance over it is not (ADR 0022 and 0024). The domain replaces
 * a scene whole, so an assignment or a name is read here as the scene
 * it leaves standing, and every rule - one clip a track, a clip of the
 * track's kind, a name that fits, the scene count - stays the
 * domain's refusal, shown in its words.
 */

/**
 * The clips a track can hold in a scene: note clips for a chip track,
 * patterns for the drum track, in project order. A reading for a
 * picker, not a second copy of the rule - a mismatch stated anyway is
 * refused by the domain.
 */
export const compatibleClips = (project: Project, track: Track): readonly Clip[] =>
  project.clips.filter((clip) => (track.kind === 'drums') === (clip.kind === 'drum'));

/**
 * A new empty scene under the first numbered name no scene holds, so
 * adding one beside a verse and a chorus never states a duplicate a
 * performer has to tell apart by position.
 */
export const newSceneCommand = (project: Project): Command => {
  const taken = new Set(project.scenes.map((scene) => scene.name));
  const number =
    Array.from({ length: project.scenes.length + 1 }, (_, index) => index + 1).find(
      (candidate) => !taken.has(`Scene ${String(candidate)}`),
    ) ?? project.scenes.length + 1;
  return { kind: 'add-scene', scene: { name: `Scene ${String(number)}`, clips: [] } };
};

/**
 * One track of one scene assigned a clip, or cleared where none is
 * stated, the rest of the scene whole. Absent where the song holds no
 * scene at that position, because there is no scene to state.
 */
export const assignClipCommand = (
  project: Project,
  sceneIndex: number,
  track: TrackIndex,
  clip: Option<Identifier>,
): Option<Command> =>
  pipe(
    O.fromNullable(project.scenes[sceneIndex]),
    O.map(
      (scene): Command => ({
        kind: 'update-scene',
        sceneIndex,
        scene: {
          name: scene.name,
          clips: [
            ...scene.clips.filter((slot) => slot.track !== track),
            ...(O.isSome(clip) ? [{ track, clip: clip.value }] : []),
          ],
        },
      }),
    ),
  );

/**
 * A scene renamed, its clips kept. The ends are trimmed, because a
 * name typed with a stray space is that name; what stands between is
 * the domain's to judge, an empty name its refusal rather than a quiet
 * keep of the old one.
 */
export const renameSceneCommand = (
  project: Project,
  sceneIndex: number,
  name: string,
): Option<Command> =>
  pipe(
    O.fromNullable(project.scenes[sceneIndex]),
    O.map(
      (scene): Command => ({
        kind: 'update-scene',
        sceneIndex,
        scene: { name: name.trim(), clips: scene.clips },
      }),
    ),
  );
