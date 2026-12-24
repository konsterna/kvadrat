import type { Clip, Project } from '@kvadrat/domain/project';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import type { Option } from 'fp-ts/lib/Option.js';
import * as O from 'fp-ts/lib/Option.js';

import type { ClipUse } from '../settings/settings';
import { clipUse } from '../settings/settings';

/**
 * The clip dock read off the one project, purely: which clips stand
 * in it, in what order, what uses each, and whose color a row wears.
 * A demo song holds more than thirty clips, so the dock is a wide
 * multi-column list of one-line rows rather than a narrow column of
 * cards; this module is the reading those rows state, and the screen
 * only dresses it.
 */

/**
 * One clip as its dock row states it: the clip whole, its uses
 * counted over placements and scenes, and the track whose color the
 * row wears - the earliest placement's, so a row matches the first
 * block of it on the timeline. A clip nothing places has no track,
 * said as none rather than guessed from its kind.
 */
export type ClipPaletteRow = {
  readonly clip: Clip;
  readonly use: ClipUse;
  readonly track: Option<TrackIndex>;
};

/**
 * The track of a clip's earliest placement, the lower track where two
 * blocks start together, or none where nothing places it. Stated over
 * the placements themselves, so a clip moved to another track wears
 * that track's color on the next reading and no color is stored.
 */
const earliestTrack = (project: Project, clip: Clip): Option<TrackIndex> =>
  O.map((placement: Project['placements'][number]) => placement.track)(
    O.fromNullable(
      project.placements
        .filter((placement) => placement.clip === clip.id)
        .toSorted((first, second) =>
          first.start === second.start ? first.track - second.track : first.start - second.start,
        )[0],
    ),
  );

/**
 * Whether a clip answers the dock's filter: a piece of its name, or
 * its kind, so a drum pattern not named drums is still found by
 * writing drum. Case and stray spaces are the typist's, not the
 * clip's - a clip name is a lowercase identifier - and an empty
 * filter answers everything.
 */
const answers = (clip: Clip, filter: string): boolean => {
  const wanted = filter.trim().toLowerCase();
  return wanted === '' || clip.id.includes(wanted) || clip.kind.includes(wanted);
};

/** One clip as its row states it, counted and colored off the project. */
const rowOf = (project: Project, clip: Clip): ClipPaletteRow => ({
  clip,
  use: clipUse(project, clip.id),
  track: earliestTrack(project, clip),
});

/** Name order: one name before another by its letters, code point by code point. */
const byName = (first: Clip, second: Clip): number => (first.id < second.id ? -1 : 1);

/**
 * Every clip the filter leaves, by name. Name order, not the order
 * clips were added in: the dock reads down one column and into the
 * next, a clip's place in it is where its name stands, and a clip
 * created mid-song joins its family - the leads, the basses - instead
 * of standing alone at the end.
 */
export const clipPaletteRows = (
  project: Project,
  filter: string,
): readonly ClipPaletteRow[] =>
  project.clips
    .filter((clip) => answers(clip, filter))
    .toSorted(byName)
    .map((clip) => rowOf(project, clip));

/**
 * The order the library's rows stand in, a view choice beside the
 * name order the dock states (ADR 0056): the project's own order,
 * the name order, or the clips grouped by their kind. Screen state
 * only; the project holds no order but its own, and no sort writes
 * one into it.
 */
export type ClipSort = 'project' | 'name' | 'category';

/** A clip's rank in the category order: note clips stand before drum patterns. */
const categoryRank = (clip: Clip): number => (clip.kind === 'note' ? 0 : 1);

/**
 * Every clip the filter leaves, in the order the library asks for:
 * the project's order as it stands, the name order
 * {@link clipPaletteRows} states, or by category - the note clips
 * first and the drum patterns after, each kind keeping the
 * project's order inside itself, because the grouping is the only
 * thing the choice claims. Uses and colors are read per row as
 * the other readings read them, so a row states the same facts
 * under every order.
 */
export const sortedClipPaletteRows = (
  project: Project,
  filter: string,
  sort: ClipSort,
): readonly ClipPaletteRow[] => {
  const clips = project.clips.filter((clip) => answers(clip, filter));
  const ordered =
    sort === 'project'
      ? clips
      : sort === 'name'
        ? clips.toSorted(byName)
        : clips.toSorted((first, second) => categoryRank(first) - categoryRank(second));
  return ordered.map((clip) => rowOf(project, clip));
};
