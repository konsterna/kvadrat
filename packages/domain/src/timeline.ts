import { pipe } from 'fp-ts/lib/function.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { ChordSlot, ChordSymbol } from './music.ts';
import { barTicks, barsToTicks, beatTicks } from './music.ts';
import type { DurationTicks, Identifier, Tick } from './primitives.ts';
import { isDurationTicks, isTick } from './primitives.ts';
import type { Clip, DrumHit, Note, Placement, Project } from './project.ts';
import type { TrackIndex } from './track-index.ts';

/**
 * One note placed on the song timeline. The note's start is absolute,
 * in ticks from the song start, and its duration may be shorter than in
 * its clip, truncated at its placement end: see the boundary rule on
 * {@link resolveTimeline}.
 */
export type PlacedNote = {
  readonly kind: 'note';
  readonly track: TrackIndex;
  readonly clip: Identifier;
  readonly note: Note;
};

/**
 * One drum hit placed on the song timeline, its start absolute in ticks
 * from the song start. Hits are never truncated; only their start
 * decides whether they sound.
 */
export type PlacedDrumHit = {
  readonly kind: 'drum-hit';
  readonly track: TrackIndex;
  readonly clip: Identifier;
  readonly hit: DrumHit;
};

/**
 * Everything that sounds in a song, flat. Swing is not applied here: it
 * is a rendering rule over absolute positions, never baked into them,
 * and neither are mute, solo, or mixer state, which are the renderer's
 * to apply over this same timeline.
 */
export type TimelineEvent = PlacedNote | PlacedDrumHit;

/**
 * What one beat of the progression states: a chord, deliberately no
 * chord, or nothing at all. Continuation is already resolved away, and
 * unstated is kept distinct from no chord, because a section that says
 * nothing and a drum break that says `N.C.` are different music.
 */
export type ChordState =
  | { readonly kind: 'chord'; readonly chord: ChordSymbol }
  | { readonly kind: 'no-chord' }
  | { readonly kind: 'unstated' };

/**
 * One beat of the resolved progression: its absolute start in ticks,
 * its 1-based bar in the song, its 1-based beat in the bar, and its
 * state.
 */
export type PlacedChord = {
  readonly start: Tick;
  readonly bar: number;
  readonly beat: number;
  readonly state: ChordState;
};

/**
 * Brands a tick a formula in this module has already proven, from a
 * valid project's own lengths. Reaching the throw is a programmer bug.
 */
const tickOfProven = (value: number): Tick => {
  if (!isTick(value)) {
    throw new Error(`Proven tick was not a tick: ${String(value)}`);
  }
  return value;
};

/**
 * Brands a duration this module has already proven positive: a note
 * that starts inside its window has time left in it.
 */
const durationOfProven = (value: number): DurationTicks => {
  if (!isDurationTicks(value)) {
    throw new Error(`Proven duration was not a duration: ${String(value)}`);
  }
  return value;
};

/**
 * The length of the song in bars, across all sections.
 */
export const songBars = (project: Project): number =>
  project.sections.reduce((total, section) => total + section.bars, 0);

/**
 * The tick the song ends at: the end of its last section, before any
 * effect tail a renderer may add.
 */
export const songTicks = (project: Project): Tick =>
  barsToTicks(project.timeSignature, songBars(project));

/**
 * The absolute start tick of every section, in song order. Sections
 * are markers tiling the song with no gaps, so each start is derived:
 * the previous section's end, never a stored position.
 */
export const sectionStartTicks = (project: Project): readonly Tick[] =>
  project.sections.map((_, index) =>
    barsToTicks(
      project.timeSignature,
      project.sections.slice(0, index).reduce((total, section) => total + section.bars, 0),
    ),
  );

/**
 * The absolute start of a timeline event, whichever kind it is.
 */
export const timelineEventStart = (event: TimelineEvent): Tick =>
  event.kind === 'note' ? event.note.start : event.hit.start;

/**
 * The clip an identifier names in a valid project, as an option because
 * this module does not re-prove what the project brand already says.
 */
const clipNamed = (project: Project, clip: Identifier): Option<Clip> =>
  O.fromNullable(project.clips.find((candidate) => candidate.id === clip));

/**
 * The events of one placement, absolute. Sounding is decided by the
 * clip-relative start alone, inside the half-open window
 * `[offset, offset + length)`, and a note that sounds is truncated at
 * the placement end. Hits have no written duration and ring out.
 */
const placementEvents = (project: Project, placement: Placement): readonly TimelineEvent[] => {
  /** Whether a clip-relative start falls in the placement window. */
  const inside = (start: number): boolean =>
    start >= placement.offset && start < placement.offset + placement.length;
  /** A clip-relative start as an absolute song tick. */
  const absolute = (start: number): Tick =>
    tickOfProven(placement.start + start - placement.offset);
  return pipe(
    clipNamed(project, placement.clip),
    O.match(
      (): readonly TimelineEvent[] => [],
      (clip) =>
        clip.kind === 'note'
          ? clip.notes
              .filter((note) => inside(note.start))
              .map(
                (note): TimelineEvent => ({
                  kind: 'note',
                  track: placement.track,
                  clip: clip.id,
                  note: {
                    ...note,
                    start: absolute(note.start),
                    duration: durationOfProven(
                      Math.min(
                        note.duration,
                        placement.offset + placement.length - note.start,
                      ),
                    ),
                  },
                }),
              )
          : clip.hits
              .filter((hit) => inside(hit.start))
              .map(
                (hit): TimelineEvent => ({
                  kind: 'drum-hit',
                  track: placement.track,
                  clip: clip.id,
                  hit: { ...hit, start: absolute(hit.start) },
                }),
              ),
    ),
  );
};

/**
 * Timeline order: by start, then track, then clip, so a render and a
 * test see the same sequence every time.
 */
const byStart = (a: TimelineEvent, b: TimelineEvent): number => {
  const byTick = timelineEventStart(a) - timelineEventStart(b);
  const byTrack = a.track - b.track;
  return byTick !== 0 ? byTick : byTrack !== 0 ? byTrack : a.clip < b.clip ? -1 : a.clip > b.clip ? 1 : 0;
};

/**
 * The whole arrangement as flat events in start order, resolved from
 * the expanded placements alone: no section boundary
 * truncates, repeats, or silences anything, and scenes never affect
 * the arrangement.
 *
 * The boundary rule, chosen once here (ADR 0011, kept by ADR 0028): **an event sounds
 * exactly when its clip-relative start lies in its placement window,
 * `[offset, offset + length)`, and a note never rings across a
 * placement end.** A note starting before the offset is silent even if
 * it would have sustained into the window, so trimming the front of a
 * clip never produces a note that starts from nowhere mid-envelope; a
 * note starting inside is truncated at the end; a note starting at or
 * past the end does not sound at all. Drum hits have no written
 * duration, so a hit inside the window rings out past the end, as a
 * drum does. Repetition, a fill, a mid-clip resume, and a silenced bar
 * are already placements and gaps by the time this runs, so there is
 * no repetition or override arithmetic here to get wrong.
 */
export const resolveTimeline = (project: Project): readonly TimelineEvent[] =>
  project.placements
    .flatMap((placement) => placementEvents(project, placement))
    .toSorted(byStart);

/**
 * One slot resolved against the state the chain carries. A continuation
 * with nothing to continue cannot occur in a valid project; it reads as
 * unstated rather than being re-proved here.
 */
const slotState = (carrying: Option<ChordState>, slot: ChordSlot): ChordState => {
  switch (slot.kind) {
    case 'chord':
      return { kind: 'chord', chord: slot.chord };
    case 'no-chord':
      return { kind: 'no-chord' };
    case 'continuation':
      return pipe(
        carrying,
        O.getOrElse((): ChordState => ({ kind: 'unstated' })),
      );
  }
};

/**
 * The slots of one chord bar, one per beat: a one-slot bar states its
 * slot on the first beat and continues it, so the chain sees the same
 * music either spelling wrote.
 */
const beatSlots = (project: Project, bar: readonly ChordSlot[]): readonly ChordSlot[] => {
  const only = bar[0];
  return bar.length === 1 && only !== undefined
    ? [
        only,
        ...Array.from(
          { length: project.timeSignature.numerator - 1 },
          (): ChordSlot => ({ kind: 'continuation' }),
        ),
      ]
    : bar;
};

/**
 * The progression so far: the beats resolved, and the state a
 * continuation would carry, absent after an unstated section.
 */
type ChordFold = {
  readonly beats: readonly PlacedChord[];
  readonly carrying: Option<ChordState>;
};

/**
 * The progression resolved to one state per beat of the song, in order.
 * Continuation runs across bar and section boundaries, no chord is a
 * state a continuation can carry, and a section that states no chords
 * is unstated beat by beat and breaks the chain. A beat is the
 * denominator unit of the meter, so 6/8 resolves to six eighth-note
 * beats, not two dotted quarters.
 */
export const resolveChords = (project: Project): readonly PlacedChord[] => {
  const bar = barTicks(project.timeSignature);
  const beat = beatTicks(project.timeSignature);
  const starts = sectionStartTicks(project);
  return project.sections.reduce<ChordFold>(
    (fold, section, sectionIndex) => {
      const sectionStart = starts[sectionIndex] ?? 0;
      const firstBar = sectionStart / bar;
      /** One beat of this section, placed in the song. */
      const placed = (barIndex: number, beatIndex: number, state: ChordState): PlacedChord => ({
        start: tickOfProven(sectionStart + barIndex * bar + beatIndex * beat),
        bar: firstBar + barIndex + 1,
        beat: beatIndex + 1,
        state,
      });
      return pipe(
        section.chords,
        O.match(
          (): ChordFold => ({
            beats: [
              ...fold.beats,
              ...Array.from({ length: section.bars }, (_, barIndex) => barIndex).flatMap(
                (barIndex) =>
                  Array.from({ length: project.timeSignature.numerator }, (_, beatIndex) =>
                    placed(barIndex, beatIndex, { kind: 'unstated' }),
                  ),
              ),
            ],
            carrying: O.none,
          }),
          (bars) =>
            bars.reduce<ChordFold>(
              (sectionFold, chordBar, barIndex) =>
                beatSlots(project, chordBar).reduce<ChordFold>((barFold, slot, beatIndex) => {
                  const state = slotState(barFold.carrying, slot);
                  return {
                    beats: [...barFold.beats, placed(barIndex, beatIndex, state)],
                    carrying: O.some(state),
                  };
                }, sectionFold),
              fold,
            ),
        ),
      );
    },
    { beats: [], carrying: O.none },
  ).beats;
};
