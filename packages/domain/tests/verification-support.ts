import * as O from 'fp-ts/lib/Option.js';

import type { TimeSignature } from '../src/music.ts';
import { barTicks, beatTicks, parseTimeSignature } from '../src/music.ts';
import type { Placement, Project } from '../src/project.ts';
import {
  resolveChords,
  resolveTimeline,
  sectionStartTicks,
  songBars,
  songTicks,
  timelineEventStart,
} from '../src/timeline.ts';
import { unwrap } from './project-fixtures.ts';

/**
 * Shared machinery for the verification tests: the propositions of
 * `docs/verification.md` stated once as checkers, so the property
 * tests, the exhaustive tests, and the stateful command sequences all
 * judge a project by the same sentences instead of three near-copies.
 *
 * A checker returns the sentences a project breaks, empty when it
 * breaks none. That keeps a fast-check counterexample readable: the
 * failure names the proposition, not only the generated value. The
 * checkers are written from the specification, pairwise and by
 * counting where the domain is cleverer, so they do not merely call
 * the code they are checking back.
 */

/**
 * fast-check parameters for one property: a stated seed and a bounded
 * run count, so CI is reproducible and a failure replays exactly.
 * Raising a count is a deliberate change with a runtime cost, never a
 * default that drifts.
 */
export const propertyRuns = (
  seed: number,
  numRuns: number,
): { readonly seed: number; readonly numRuns: number } => ({ seed, numRuns });

/**
 * Every legal meter, all 96 of them: numerators 1 to 32 over
 * denominators 2, 4, and 8, each through the parser. A domain this
 * small is enumerated, not sampled.
 */
export const LEGAL_METERS: readonly TimeSignature[] = [2, 4, 8].flatMap((denominator) =>
  Array.from({ length: 32 }, (_, index) =>
    unwrap(parseTimeSignature(index + 1, denominator)),
  ),
);

/** Whether two half-open tick spans share a tick. Touching does not. */
const overlaps = (
  first: { readonly start: number; readonly length: number },
  second: { readonly start: number; readonly length: number },
): boolean =>
  first.start < second.start + second.length && second.start < first.start + first.length;

/**
 * The placement propositions: unique ids, every reference resolving
 * to a clip of the track's kind, the window inside its clip, the span
 * inside the song, and no two placements on one track overlapping,
 * judged pairwise rather than by the sorted neighbors the domain
 * judges.
 */
export const placementViolations = (project: Project): readonly string[] => {
  const bar = barTicks(project.timeSignature);
  const ids = project.placements.map((placement) => placement.id);
  /** What one placement breaks on its own. */
  const own = (placement: Placement): readonly string[] => {
    const clip = project.clips.find((candidate) => candidate.id === placement.clip);
    const track = project.tracks.find((candidate) => candidate.index === placement.track);
    return [
      ...(clip === undefined ? [`placement ${placement.id} names no clip`] : []),
      ...(track === undefined ? [`placement ${placement.id} names no track`] : []),
      ...(clip !== undefined &&
      track !== undefined &&
      (track.kind === 'drums') !== (clip.kind === 'drum')
        ? [`placement ${placement.id} puts the wrong clip kind on its track`]
        : []),
      ...(clip !== undefined && placement.offset + placement.length > clip.bars * bar
        ? [`placement ${placement.id} runs past its clip`]
        : []),
      ...(placement.start + placement.length > songTicks(project)
        ? [`placement ${placement.id} runs past the song`]
        : []),
    ];
  };
  return [
    ...(new Set(ids).size === ids.length ? [] : ['placement ids are not unique']),
    ...project.placements.flatMap(own),
    ...project.placements.flatMap((placement, index) =>
      project.placements
        .slice(index + 1)
        .filter((other) => other.track === placement.track && overlaps(placement, other))
        .map(
          (other) =>
            `placements ${placement.id} and ${other.id} overlap on track ${String(placement.track)}`,
        ),
    ),
  ];
};

/**
 * How many events the placements state, counted from the boundary
 * rule alone: a note or hit sounds exactly when its clip-relative
 * start lies in its placement's half-open window.
 */
const statedEventCount = (project: Project): number =>
  project.placements.reduce((total, placement) => {
    const clip = project.clips.find((candidate) => candidate.id === placement.clip);
    if (clip === undefined) {
      return total;
    }
    const starts =
      clip.kind === 'note'
        ? clip.notes.map((note) => note.start)
        : clip.hits.map((hit) => hit.start);
    return (
      total +
      starts.filter(
        (start) => start >= placement.offset && start < placement.offset + placement.length,
      ).length
    );
  }, 0);

/**
 * The timeline propositions: events in start, track, then clip order;
 * every note ending by the song end and inside a placement of its own
 * clip on its own track, so nothing rings across a block end; every
 * hit starting inside such a placement and inside the song; and
 * exactly the events the placement windows state, no more and no
 * fewer.
 */
export const timelineViolations = (project: Project): readonly string[] => {
  const events = resolveTimeline(project);
  const end = songTicks(project);
  /** A placement of this clip on this track covering a tick span. */
  const covered = (track: number, clip: string, start: number, stop: number): boolean =>
    project.placements.some(
      (placement) =>
        placement.track === track &&
        placement.clip === clip &&
        start >= placement.start &&
        stop <= placement.start + placement.length,
    );
  return [
    ...(events.length === statedEventCount(project)
      ? []
      : [
          `timeline has ${String(events.length)} events, the windows state ${String(statedEventCount(project))}`,
        ]),
    ...events.flatMap((event, index) => {
      const next = events[index + 1];
      if (next === undefined) {
        return [];
      }
      const ordered =
        timelineEventStart(event) < timelineEventStart(next) ||
        (timelineEventStart(event) === timelineEventStart(next) &&
          (event.track < next.track ||
            (event.track === next.track && event.clip <= next.clip)));
      return ordered ? [] : [`timeline is out of order at event ${String(index)}`];
    }),
    ...events.flatMap((event) =>
      event.kind === 'note'
        ? [
            ...(event.note.start < end && event.note.start + event.note.duration <= end
              ? []
              : ['a note runs outside the song']),
            ...(covered(
              event.track,
              event.clip,
              event.note.start,
              event.note.start + event.note.duration,
            )
              ? []
              : ['a note is not inside a placement of its clip on its track']),
          ]
        : [
            ...(event.hit.start < end ? [] : ['a drum hit starts outside the song']),
            ...(covered(event.track, event.clip, event.hit.start, event.hit.start + 1)
              ? []
              : ['a drum hit is not inside a placement of its clip on its track']),
          ],
    ),
  ];
};

/**
 * The section and chord propositions: sections tiling the song from
 * tick zero with no gap, their bars summing to the song, and one
 * resolved chord state per beat, on the beat, numbered as a musician
 * counts, unstated exactly over the sections that state no chords.
 */
export const sectionViolations = (project: Project): readonly string[] => {
  const bar = barTicks(project.timeSignature);
  const beat = beatTicks(project.timeSignature);
  const starts = sectionStartTicks(project);
  const chords = resolveChords(project);
  const numerator = project.timeSignature.numerator;
  /** The beats a section that states no chords covers, by position. */
  const unstated = new Set(
    project.sections.flatMap((section, index) =>
      O.isSome(section.chords)
        ? []
        : Array.from(
            { length: section.bars * numerator },
            (_, within) => (starts[index] ?? 0) / beat + within,
          ),
    ),
  );
  return [
    ...(starts[0] === 0 ? [] : ['the first section does not start at tick zero']),
    ...project.sections.flatMap((section, index) => {
      const expected =
        index === 0
          ? 0
          : (starts[index - 1] ?? 0) + (project.sections[index - 1]?.bars ?? 0) * bar;
      return [
        ...(starts[index] === expected
          ? []
          : [`section ${String(index)} does not start where the previous ended`]),
        ...(index === project.sections.length - 1 &&
        (starts[index] ?? 0) + section.bars * bar !== songTicks(project)
          ? ['the sections do not end at the song end']
          : []),
      ];
    }),
    ...(songTicks(project) === songBars(project) * bar
      ? []
      : ['the song length is not its bars under the meter']),
    ...(chords.length === songBars(project) * numerator
      ? []
      : ['the progression is not one state per beat']),
    ...chords.flatMap((chord, index) => [
      ...(chord.start === index * beat ? [] : [`beat ${String(index)} is off the beat`]),
      ...(chord.bar === Math.floor(index / numerator) + 1 &&
      chord.beat === (index % numerator) + 1
        ? []
        : [`beat ${String(index)} is numbered wrongly`]),
      ...((chord.state.kind === 'unstated') === unstated.has(index)
        ? []
        : [`beat ${String(index)} is unstated exactly where no chords are stated, or is not`]),
    ]),
  ];
};

/**
 * Every proposition an accepted project must satisfy, as the
 * sentences it breaks. Revalidation through `createProject` is the
 * caller's own check, stated beside this one, because it is the
 * domain judging itself and these are not.
 */
export const acceptedProjectViolations = (project: Project): readonly string[] => [
  ...placementViolations(project),
  ...timelineViolations(project),
  ...sectionViolations(project),
];
