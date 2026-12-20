import type { TimeSignature } from '@kvadrat/domain/music';
import { barTicks } from '@kvadrat/domain/music';
import type { BarCount } from '@kvadrat/domain/primitives';
import type { Project, Track } from '@kvadrat/domain/project';
import { MAX_CLIP_BARS } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';
import type { DrumClip, DrumEdit } from './steps';

/**
 * What a step sequencer session needs from the project around its
 * clip, purely: the drum clips and the one drum track to choose
 * among, and a clip's length restated without cutting music off.
 * The grid and its gestures are the sibling module; looping a placed
 * clip is the piano roll module's one loop plan, stated over any
 * clip, because the transport loops song ticks and a second drum
 * reading of it would be a second truth.
 *
 * A project may hold no drum track - the domain says at most one -
 * and a drum clip may still stand in it unplaced. That is data here,
 * not an error: the pattern opens and auditions.
 */

/** The one drum track, where a project holds it. */
export type DrumTrack = Extract<Track, { readonly kind: 'drums' }>;

/** Every drum clip of a project, in project order: the patterns. */
export const drumClips = (project: Project): readonly DrumClip[] =>
  project.clips.flatMap((clip) => (clip.kind === 'drum' ? [clip] : []));

/** The project's drum track, absent where the song holds none. */
export const drumTrack = (project: Project): Option<DrumTrack> =>
  O.fromNullable(project.tracks.flatMap((track) => (track.kind === 'drums' ? [track] : []))[0]);

/**
 * Why a clip's bars were refused: more than a clip holds, or hits
 * standing past the stated end, counted - shortening never deletes
 * music quietly, so the refusal says how much stands in the way.
 */
export type DrumBarsError =
  | { readonly kind: 'clip-bars-out-of-range'; readonly bars: number; readonly max: number }
  | { readonly kind: 'hits-past-end'; readonly hits: number; readonly bars: number };

/** A bars refusal in words a screen can show. */
export const renderDrumBarsError = (error: DrumBarsError): string => {
  switch (error.kind) {
    case 'clip-bars-out-of-range':
      return `A clip holds at most ${String(error.max)} bars, not ${String(error.bars)}.`;
    case 'hits-past-end':
      return `${String(error.hits)} hits stand past bar ${String(error.bars)}. Erase them first, or keep the length.`;
  }
};

/**
 * A drum clip at a stated length, as one replace-clip command.
 * Growing keeps every hit; shortening past a hit is refused by count
 * rather than truncating the pattern, and a placement window the new
 * length no longer holds is the domain's refusal to make when the
 * command is applied, in its words.
 */
export const resizeDrumClipBars = (
  signature: TimeSignature,
  clip: DrumClip,
  bars: BarCount,
): Either<DrumBarsError, DrumEdit> => {
  if (bars > MAX_CLIP_BARS) {
    return E.left({ kind: 'clip-bars-out-of-range', bars, max: MAX_CLIP_BARS });
  }
  const past = clip.hits.filter((hit) => hit.start >= bars * barTicks(signature)).length;
  if (past > 0) {
    return E.left({ kind: 'hits-past-end', hits: past, bars });
  }
  const after: DrumClip = { ...clip, bars };
  return E.right({ clip: after, command: { kind: 'replace-clip', clip: after } });
};
