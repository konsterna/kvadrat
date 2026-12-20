import type { DomainError } from '@kvadrat/domain/errors';
import type { DrumKit } from '@kvadrat/domain/music';
import type { Identifier, PresetSlot, Tick } from '@kvadrat/domain/primitives';
import type { Clip, Project, Track } from '@kvadrat/domain/project';
import { createProject } from '@kvadrat/domain/project';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import { clipLengthTicks, tickOfProven } from '../arrange/geometry';
import { chipTracks } from '../piano-roll/clips';
import { freshIdentifier } from '../state/editor-state';

/**
 * One clip heard alone, purely. A clip holds no sound (ADR 0028), so
 * hearing one outside a placement takes a temporary assignment - a
 * track and, for notes, a preset slot, for a pattern, a kit - that is
 * screen state only:
 * never a command, never saved in the clip, never written to the
 * track. This module states that assignment and builds the throwaway
 * project the shell renders and loops: the song's tempo, meter,
 * swing, effects, presets, and tracks, one part holding only
 * this clip whole on the temporary track (a pattern through its
 * temporary kit, never the song's by the back door), sequenced twice
 * so the
 * second pass carries the first pass's tails and a loop of it does
 * not chop a cymbal or a reverb at the join. The domain judges the
 * copy whole through `createProject`, so an audition can never state
 * a project a file could not hold; the song being edited is not
 * touched, which is what makes an unplaced clip playable without
 * inventing a placement in it.
 */

/**
 * The temporary sound a clip is heard through: a chip track and a
 * preset slot for notes (the slot may differ from the track's own,
 * which is the point of trying sounds), or the drum track and a kit
 * for a pattern (the kit may differ from the project's the same way;
 * the project's own changes only on the drum track, in Song, ADR
 * 0031). View state; no command states it, so trying a sound is
 * never an edit, an undo step, or an autosave.
 */
export type TemporarySound =
  | { readonly kind: 'chip'; readonly track: TrackIndex; readonly preset: PresetSlot }
  | { readonly kind: 'drums'; readonly track: TrackIndex; readonly kit: DrumKit };

/**
 * Why a clip audition was refused: the temporary track is the wrong
 * kind for the clip, or the domain refused the copy, in its own error.
 */
export type ClipAuditionError =
  | { readonly kind: 'track-mismatch'; readonly clip: Identifier }
  | { readonly kind: 'domain'; readonly error: DomainError };

/**
 * A clip audition ready to render: the two-pass throwaway project,
 * and one pass of the clip in ticks, so the shell loops exactly the
 * second pass without re-deriving a length.
 */
export type ClipAudition = {
  readonly project: Project;
  readonly clipTicks: Tick;
};

/**
 * The temporary sound a clip opens with: the preferred track where
 * its kind fits - the track it was opened from, usually - with that
 * track's own preset slot, else the first track of the fitting kind;
 * a pattern opens through the project kit, so it sounds as the song
 * plays it until a hand tries the other one. Absent only where the
 * song holds no track of that kind at all.
 */
export const defaultTemporarySound = (
  project: Project,
  clip: Clip,
  preferred: Option<TrackIndex>,
): Option<TemporarySound> => {
  if (clip.kind === 'drum') {
    const drums = project.tracks.find((track) => track.kind === 'drums');
    return drums === undefined ? O.none : O.some({ kind: 'drums', track: drums.index, kit: project.drumKit });
  }
  const tracks = chipTracks(project);
  const chosen =
    (O.isSome(preferred)
      ? tracks.find((track) => track.index === preferred.value)
      : undefined) ?? tracks[0];
  return chosen === undefined
    ? O.none
    : O.some({ kind: 'chip', track: chosen.index, preset: chosen.preset });
};

/**
 * Whether the temporary sound can be heard: an empty preset slot is
 * silence by the model, and a screen must say so rather than playing
 * nothing and calling it a preview. The kit always sounds.
 */
export const temporarySoundStanding = (
  project: Project,
  sound: TemporarySound,
): 'sounding' | 'empty-slot' =>
  sound.kind === 'drums' || project.presets[sound.preset]?.kind === 'occupied'
    ? 'sounding'
    : 'empty-slot';

/**
 * One track as the audition copy holds it: open, whatever the song's
 * mute or solo says - a clip previewed alone is not the mix - and,
 * for the temporary chip track, the temporary preset slot in place
 * of its own. Volume, pan, and sends stay the track's, so the clip
 * is heard where it would sit.
 */
const auditionTrack = (track: Track, sound: TemporarySound): Track => {
  const mixer = { ...track.mixer, state: 'on' as const };
  return track.kind === 'chip' && sound.kind === 'chip' && track.index === sound.track
    ? { ...track, mixer, preset: sound.preset }
    : { ...track, mixer };
};

/**
 * The throwaway two-pass project for one clip through one temporary
 * sound, or the refusal as data. Only the clip stands in it, whole,
 * in a part of its own bars; scenes and the song's parts stay behind,
 * because a preview of everything else is the transport's job.
 */
export const clipAuditionProject = (
  project: Project,
  clip: Clip,
  sound: TemporarySound,
): Either<ClipAuditionError, ClipAudition> => {
  const track = project.tracks.find((candidate) => candidate.index === sound.track);
  const fits =
    track !== undefined &&
    ((clip.kind === 'note' && track.kind === 'chip' && sound.kind === 'chip') ||
      (clip.kind === 'drum' && track.kind === 'drums' && sound.kind === 'drums'));
  if (!fits) {
    return E.left({ kind: 'track-mismatch', clip: clip.id });
  }
  const section = freshIdentifier(project, 'audition-section');
  const length = clipLengthTicks(project.timeSignature, clip);
  const made = createProject({
    title: project.title,
    author: project.author,
    comment: project.comment,
    tempo: project.tempo,
    timeSignature: project.timeSignature,
    key: project.key,
    swing: project.swing,
    drumKit: sound.kind === 'drums' ? sound.kit : project.drumKit,
    tracks: project.tracks.map((candidate) => auditionTrack(candidate, sound)),
    clips: [clip],
    sectionDefinitions: [
      {
        id: section,
        name: 'Audition',
        bars: clip.bars,
        chords: O.none,
        placements: [
          {
            id: freshIdentifier(project, 'audition-block'),
            track: sound.track,
            clip: clip.id,
            start: tickOfProven(0),
            offset: tickOfProven(0),
            length,
          },
        ],
      },
    ],
    sequence: [
      {
        id: freshIdentifier(project, 'audition-first'),
        section,
        name: O.none,
        overrides: [],
        silencedTracks: [],
      },
      {
        id: freshIdentifier(project, 'audition-second'),
        section,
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
    ? E.left({ kind: 'domain', error: made.left })
    : E.right({ project: made.right, clipTicks: tickOfProven(length) });
};
