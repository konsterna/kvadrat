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
    .toSorted((first, second) => (first.id < second.id ? -1 : 1))
    .map((clip) => ({
      clip,
      use: clipUse(project, clip.id),
      track: earliestTrack(project, clip),
    }));
