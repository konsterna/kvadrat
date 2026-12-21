import { chordPitchClasses, resolveChordLane } from '@kvadrat/domain/harmony';
import { beatTicks, pitchClassOf } from '@kvadrat/domain/music';
import type { Pitch } from '@kvadrat/domain/primitives';
import type { Project } from '@kvadrat/domain/project';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import { chordSymbolLabel } from '../arrange/geometry';
import type { PianoRollSession } from '../app/piano-roll';

/**
 * The chord lane standing over a piano roll clip (ADR 0044,
 * `docs/future.md` section 4). The roll edits a clip; the part that
 * places the clip states the chords. Where the session names a
 * placement, its part's lane is read - resolved once in the domain
 * (`resolveChordLane`), so the roll, the draft band, and the arrange
 * screen can never disagree about which chord stands where - and
 * aligned to clip ticks through the placement's own window: a clip
 * tick sounds at the section tick the placement reaches it, which
 * is the placement's start, minus the offset into the clip, plus
 * the clip tick.
 *
 * This is assistance, not correction: marks state which chord
 * stands over a beat and which pitch classes it names, and the
 * drawing dims a note outside its chord rather than forbidding it.
 * A clip with no placement, or a part stating no chords, has no
 * marks, and the roll is exactly as it was.
 */

/**
 * One chord standing over a span of the clip: clip ticks, the label
 * the arrange screen spells, and the pitch classes it names.
 */
export type ChordMark = {
  readonly start: number;
  readonly end: number;
  readonly label: string;
  readonly pitchClasses: readonly number[];
};

/**
 * The chord marks over the session's clip, in clip ticks, adjacent
 * beats of one chord merged into one mark. Empty where the clip is
 * unplaced, its part states no chords, or the placement's window
 * misses the lane - never a guessed lane.
 */
export const chordMarksFor = (project: Project, session: PianoRollSession): readonly ChordMark[] => {
  if (O.isNone(session.placement)) {
    return [];
  }
  const placementId = session.placement.value;
  const home = project.sectionDefinitions
    .map((section) => ({
      section,
      placement: section.placements.find((candidate) => candidate.id === placementId),
    }))
    .find((entry) => entry.placement !== undefined);
  if (home?.placement === undefined || O.isNone(home.section.chords)) {
    return [];
  }
  const beat = beatTicks(project.timeSignature);
  const clip = project.clips.find((candidate) => candidate.id === session.clip);
  if (clip === undefined) {
    return [];
  }
  const placement = home.placement;
  const clipTicks = clip.bars * project.timeSignature.numerator * beat;
  /** A section tick as the clip tick that sounds there. */
  const clipTickOf = (sectionTick: number): number =>
    sectionTick - placement.start + placement.offset;
  const lane = resolveChordLane(project.timeSignature, home.section.chords.value);
  return lane.reduce<readonly ChordMark[]>((marks, state, beatIndex) => {
    if (O.isNone(state)) {
      return marks;
    }
    const start = Math.max(0, clipTickOf(beatIndex * beat));
    const end = Math.min(clipTicks, clipTickOf((beatIndex + 1) * beat));
    if (end <= 0 || start >= clipTicks) {
      return marks;
    }
    const label = chordSymbolLabel(state.value);
    const previous = marks[marks.length - 1];
    return previous?.label === label && previous.end === start
      ? [...marks.slice(0, -1), { ...previous, end }]
      : [
          ...marks,
          { start, end, label, pitchClasses: chordPitchClasses(state.value) },
        ];
  }, []);
};

/** The mark standing over one clip tick, if any stands there. */
export const chordMarkAt = (marks: readonly ChordMark[], tick: number): Option<ChordMark> =>
  O.fromNullable(marks.find((mark) => tick >= mark.start && tick < mark.end));

/**
 * Whether a pitch sounds a tone of the mark standing over its
 * start: stated as data so the drawing dims, and a test judges,
 * the same reading. No mark means no judgment, never a dim.
 */
export const isChordTone = (marks: readonly ChordMark[], tick: number, pitch: Pitch): boolean => {
  const mark = chordMarkAt(marks, tick);
  return O.isNone(mark) || mark.value.pitchClasses.includes(pitchClassOf(pitch));
};
