import type { DomainError } from '@kvadrat/domain/errors';
import type { DrumKit } from '@kvadrat/domain/music';
import { defaultMixer } from '@kvadrat/domain/preset';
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
 * hearing one outside a placement takes a temporary sound - one
 * source, a track, a preset slot, or a kit (ADR 0054) - that is
 * screen state only: never a command, never saved in the clip,
 * never written to the track. This module states that source and
 * builds the throwaway project the shell renders and loops: the
 * song's tempo, meter, swing, effects, presets, and tracks, one
 * part holding only this clip whole on the source's carrier track,
 * sequenced twice so the second pass carries the first pass's tails
 * and a loop of it does not chop a cymbal or a reverb at the join.
 * The domain judges the copy whole through `createProject`, so an
 * audition can never state a project a file could not hold; the
 * song being edited is not touched, which is what makes an unplaced
 * clip playable without inventing a placement in it.
 */

/**
 * The temporary sound a clip is heard through: one source, never a
 * pair (ADR 0054). A track states the clip exactly as that track
 * plays it in the song - a chip track through its own preset slot,
 * the drum track through the project's kit, its mixer opened. A
 * preset slot states the sound itself, for a note clip: the clip
 * sits on a neutral seat, the first chip track with its preset
 * replaced by the slot and the default mixer in place of its own,
 * because no track's place in the mix is being claimed - only the
 * sound is being tried. A kit states the drum kit itself, for a
 * pattern: the chosen kit sounding through the project's drum
 * track, its mixer opened. The final sound is always decided by a
 * track (ADR 0028); this sound is temporary, for hearing the clip
 * only. View state; no command states it, so trying a sound is
 * never an edit, an undo step, or an autosave.
 */
export type TemporarySound =
  | { readonly kind: 'track'; readonly track: TrackIndex }
  | { readonly kind: 'preset'; readonly preset: PresetSlot }
  | { readonly kind: 'kit'; readonly kit: DrumKit };

/**
 * Why a clip audition was refused: the stated source has no track
 * that can carry the clip - a track of the wrong kind, a preset for
 * a pattern, a kit for notes, or no fitting track at all - or the
 * domain refused the copy, in its own error.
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
 * The temporary sound a clip opens with: its track - the preferred
 * track where its kind fits, the track it was opened from usually,
 * else the first track of the fitting kind - so the clip sounds as
 * the song plays it until a hand chooses a preset slot or a kit
 * instead. Absent only where the song holds no track of that kind
 * at all: a pattern with no drum track, a note clip with no chip
 * track.
 */
export const defaultTemporarySound = (
  project: Project,
  clip: Clip,
  preferred: Option<TrackIndex>,
): Option<TemporarySound> => {
  if (clip.kind === 'drum') {
    const drums = project.tracks.find((track) => track.kind === 'drums');
    return drums === undefined ? O.none : O.some({ kind: 'track', track: drums.index });
  }
  const tracks = chipTracks(project);
  const chosen =
    (O.isSome(preferred)
      ? tracks.find((track) => track.index === preferred.value)
      : undefined) ?? tracks[0];
  return chosen === undefined ? O.none : O.some({ kind: 'track', track: chosen.index });
};

/**
 * Whether the temporary sound can be heard: an empty preset slot is
 * silence by the model, and a screen must say so rather than playing
 * nothing and calling it a preview. A preset source states its own
 * slot; a track source states the standing of the slot its chip
 * track carries, the drum track always sounding; a kit always
 * sounds; a track that stands nowhere is silence, as an empty
 * slot is.
 */
export const temporarySoundStanding = (
  project: Project,
  sound: TemporarySound,
): 'sounding' | 'empty-slot' => {
  switch (sound.kind) {
    case 'kit':
      return 'sounding';
    case 'preset':
      return project.presets[sound.preset]?.kind === 'occupied' ? 'sounding' : 'empty-slot';
    case 'track': {
      const track = project.tracks.find((candidate) => candidate.index === sound.track);
      return track === undefined ||
        (track.kind === 'chip' && project.presets[track.preset]?.kind !== 'occupied')
        ? 'empty-slot'
        : 'sounding';
    }
  }
};

/**
 * What a temporary sound resolves to in the copy: the carrier, the
 * one track the clip stands on, and the kit the copy states. A
 * track source carries on the track itself, through the project's
 * kit; a preset source carries on the first chip track, through
 * the project's kit; a kit source carries on the drum track,
 * through its own kit. Absent where no track can carry the clip
 * through the stated source.
 */
type Carrier = {
  readonly track: Track;
  readonly kit: DrumKit;
};

/**
 * The carrier a clip and a temporary sound resolve to, or none
 * where the source cannot hold the clip: a track of the wrong
 * kind, a preset source for a pattern, a kit source for notes, or
 * no track of the fitting kind standing in the song.
 */
const carrierOf = (project: Project, clip: Clip, sound: TemporarySound): Option<Carrier> => {
  switch (sound.kind) {
    case 'track': {
      const track = project.tracks.find((candidate) => candidate.index === sound.track);
      return track !== undefined &&
        ((clip.kind === 'note' && track.kind === 'chip') ||
          (clip.kind === 'drum' && track.kind === 'drums'))
        ? O.some({ track, kit: project.drumKit })
        : O.none;
    }
    case 'preset': {
      const carrier = chipTracks(project)[0];
      return clip.kind === 'note' && carrier !== undefined
        ? O.some({ track: carrier, kit: project.drumKit })
        : O.none;
    }
    case 'kit': {
      const carrier = project.tracks.find((candidate) => candidate.kind === 'drums');
      return clip.kind === 'drum' && carrier !== undefined
        ? O.some({ track: carrier, kit: sound.kit })
        : O.none;
    }
  }
};

/**
 * One track as the audition copy holds it: open, whatever the song's
 * mute or solo says - a clip previewed alone is not the mix. The
 * carrier of a preset source sits on the neutral seat instead: the
 * slot in place of its own preset and the default mixer in place of
 * its place in the mix, because only the sound is being tried. A
 * track or kit source's carrier keeps its own volume, pan, and
 * sends, opened, so the clip is heard where that track sits.
 */
const auditionTrack = (track: Track, carrier: TrackIndex, sound: TemporarySound): Track =>
  sound.kind === 'preset' && track.kind === 'chip' && track.index === carrier
    ? { ...track, mixer: defaultMixer(), preset: sound.preset }
    : { ...track, mixer: { ...track.mixer, state: 'on' as const } };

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
  const carrier = carrierOf(project, clip, sound);
  if (O.isNone(carrier)) {
    return E.left({ kind: 'track-mismatch', clip: clip.id });
  }
  const { track, kit } = carrier.value;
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
    drumKit: kit,
    tracks: project.tracks.map((candidate) => auditionTrack(candidate, track.index, sound)),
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
            track: track.index,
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
