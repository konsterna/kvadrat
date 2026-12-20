import type { Command } from '@kvadrat/domain/commands';
import type { TimeSignature } from '@kvadrat/domain/music';
import { barTicks } from '@kvadrat/domain/music';
import type { BarCount, Identifier } from '@kvadrat/domain/primitives';
import type { Placement, Project, Track } from '@kvadrat/domain/project';
import { MAX_CLIP_BARS, MAX_CLIPS } from '@kvadrat/domain/project';
import { songTicks } from '@kvadrat/domain/timeline';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import { clipLengthTicks, tickOfProven } from '../arrange/geometry';
import { freshIdentifier } from '../state/editor-state';
import type { DrumClip, DrumEdit } from './steps';

/**
 * What a step sequencer session needs from the project around its
 * clip, purely: a new empty pattern to write in, the drum clips and
 * the one drum track to choose among, the first free home for a
 * pattern, and a clip's length restated without cutting music off.
 * The grid and its gestures are the sibling module; looping a placed
 * clip is the piano roll module's one loop plan, stated over any
 * clip, because the transport loops song ticks and a second drum
 * reading of it would be a second truth.
 *
 * A project may hold no drum track - the domain says at most one -
 * and a drum clip may still stand in it unplaced. That is data here,
 * not an error: the pattern opens and auditions, and only placing it
 * has nowhere to go, which the screen states in words.
 */

/** The one drum track, where a project holds it. */
export type DrumTrack = Extract<Track, { readonly kind: 'drums' }>;

/** The domain command adding a clip whole. */
export type AddClipCommand = Extract<Command, { readonly kind: 'add-clip' }>;

/**
 * Why a new drum clip was refused: more bars than a clip holds, or a
 * project already at the domain's clip count, each with its bound.
 */
export type NewDrumClipError =
  | { readonly kind: 'clip-bars-out-of-range'; readonly bars: number; readonly max: number }
  | { readonly kind: 'clip-count'; readonly count: number; readonly max: number };

/** A new pattern and the one command that adds it, stated together. */
export type NewDrumClip = { readonly clip: DrumClip; readonly command: AddClipCommand };

/**
 * A new empty drum clip of the stated bars, under an identifier no
 * track, clip, or placement uses - the prefix numbered from one
 * until one is free, by the editor state's own rule. Empty is legal
 * material about to be written, and placing it is the arrangement's
 * gesture, never bundled in: one gesture, one undoable command, and
 * a screen that does both says two undo steps.
 */
export const newDrumClip = (
  project: Project,
  prefix: string,
  bars: BarCount,
): Either<NewDrumClipError, NewDrumClip> => {
  if (bars > MAX_CLIP_BARS) {
    return E.left({ kind: 'clip-bars-out-of-range', bars, max: MAX_CLIP_BARS });
  }
  if (project.clips.length >= MAX_CLIPS) {
    return E.left({ kind: 'clip-count', count: project.clips.length, max: MAX_CLIPS });
  }
  const clip: DrumClip = { kind: 'drum', id: freshIdentifier(project, prefix), bars, hits: [] };
  return E.right({ clip, command: { kind: 'add-clip', clip } });
};

/** Every drum clip of a project, in project order: the patterns. */
export const drumClips = (project: Project): readonly DrumClip[] =>
  project.clips.flatMap((clip) => (clip.kind === 'drum' ? [clip] : []));

/** The project's drum track, absent where the song holds none. */
export const drumTrack = (project: Project): Option<DrumTrack> =>
  O.fromNullable(project.tracks.flatMap((track) => (track.kind === 'drums' ? [track] : []))[0]);

/**
 * The first bar-aligned home for a whole drum clip on the drum track,
 * bars in order, the clip entire and overlapping nothing, or absent
 * where the song holds no such gap or no drum track. A convenience
 * reading for a new or unplaced pattern, never a rule - the domain
 * still judges the placement command, and a person may move the
 * block anywhere a placement may stand.
 */
export const freeDrumPlacementFor = (
  project: Project,
  clip: DrumClip,
  id: Identifier,
): Option<Placement> => {
  const track = drumTrack(project);
  if (O.isNone(track)) {
    return O.none;
  }
  const length = clipLengthTicks(project.timeSignature, clip);
  const bar = barTicks(project.timeSignature);
  const total = songTicks(project);
  const starts = Array.from(
    { length: Math.max(0, Math.floor((total - length) / bar) + 1) },
    (_, index) => index * bar,
  );
  const free = starts.find(
    (start) =>
      !project.placements.some(
        (placed) =>
          placed.track === track.value.index &&
          placed.start < start + length &&
          start < placed.start + placed.length,
      ),
  );
  return free === undefined
    ? O.none
    : O.some({
        id,
        track: track.value.index,
        clip: clip.id,
        start: tickOfProven(free),
        offset: tickOfProven(0),
        length,
      });
};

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
