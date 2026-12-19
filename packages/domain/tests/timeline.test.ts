import * as O from 'fp-ts/lib/Option.js';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { ProjectData, Section } from '../src/project.js';
import type { PlacedNote, TimelineEvent } from '../src/timeline.js';
import {
  resolveChords,
  resolveTimeline,
  sectionStartTicks,
  songBars,
  songTicks,
} from '../src/timeline.js';
import {
  aMinor,
  drumClip,
  emptyData,
  fMajor,
  noteClip,
  noteOf,
  placementOf,
  projectOf,
  sectionOf,
} from './project-fixtures.js';

/** One 4/4 bar in ticks, the meter every fixture here uses. */
const BAR = 1920;

/** The note events of a timeline, as start, duration, and pitch triples. */
const notesOf = (events: readonly TimelineEvent[]): readonly (readonly number[])[] =>
  events
    .filter((event): event is PlacedNote => event.kind === 'note')
    .map((event) => [event.note.start, event.note.duration, event.note.pitch]);

/** A project of the given clips, sections, and placements, over the empty project. */
const songOf = (
  clips: ProjectData['clips'],
  sections: readonly Section[],
  placements: ProjectData['placements'] = [],
) => projectOf({ ...emptyData(), clips, sections, placements });

describe('song and section lengths', () => {
  it('adds sections up in bars and ticks, with each section start', () => {
    const project = songOf([], [sectionOf('Intro', 2), sectionOf('Verse', 4), sectionOf('End', 1)]);
    expect(songBars(project)).toBe(7);
    expect(songTicks(project)).toBe(7 * BAR);
    expect(sectionStartTicks(project)).toEqual([0, 2 * BAR, 6 * BAR]);
    // Markers tile the song with no gaps: each start is the previous
    // end, and the last section ends exactly at the song end.
    expect((sectionStartTicks(project)[2] ?? 0) + BAR).toBe(songTicks(project));
  });
});

describe('resolveTimeline placements', () => {
  it('repetition is placements, the last one truncated by its length', () => {
    // What JSON import must make of a two-bar base clip in a three-bar
    // section: one whole placement, then one cut to the bar that is
    // left. The note at 5280 is truncated at that placement end, and
    // the note that would start at the end does not sound at all.
    const project = songOf(
      [noteClip('lead-a', 2, [noteOf(0, 480, 60), noteOf(1440, 960, 64), noteOf(BAR, 480, 62)])],
      [sectionOf('Verse', 3)],
      [
        placementOf('lead-1', 0, 'lead-a', 0, 2 * BAR),
        placementOf('lead-2', 0, 'lead-a', 2 * BAR, BAR),
      ],
    );
    expect(notesOf(resolveTimeline(project))).toEqual([
      [0, 480, 60],
      [1440, 960, 64],
      [BAR, 480, 62],
      [2 * BAR, 480, 60],
      [2 * BAR + 1440, 480, 64],
    ]);
  });

  it('nothing placed and an empty clip placed both sound nothing', () => {
    expect(resolveTimeline(songOf([noteClip('lead-a', 1)], [sectionOf('Verse', 4)]))).toEqual([]);
    const project = songOf(
      [noteClip('lead-a', 1)],
      [sectionOf('Verse', 4)],
      [placementOf('lead-1', 0, 'lead-a', 0, BAR)],
    );
    expect(resolveTimeline(project)).toEqual([]);
  });

  it('places absolute ticks, drums included, sorted by start then track', () => {
    const project = songOf(
      [noteClip('lead-a', 1, [noteOf(480, 480)]), drumClip('drums-a', 1, [['kick', 0], ['snare', 960]])],
      [sectionOf('Intro', 2), sectionOf('Verse', 1)],
      [
        placementOf('drums-1', 7, 'drums-a', 2 * BAR, BAR),
        placementOf('lead-1', 0, 'lead-a', 2 * BAR, BAR),
      ],
    );
    const events = resolveTimeline(project);
    expect(events.map((event) => event.kind)).toEqual(['drum-hit', 'note', 'drum-hit']);
    expect(events.map((event) => (event.kind === 'note' ? event.note.start : event.hit.start))).toEqual([
      2 * BAR,
      2 * BAR + 480,
      2 * BAR + 960,
    ]);
    expect(events.map((event) => event.track)).toEqual([7, 0, 7]);
    expect(events.map((event) => event.clip)).toEqual(['drums-a', 'lead-a', 'drums-a']);
  });

  it('a placement may start on a beat or any tick, and cross a section', () => {
    // The domain does not snap: 123 ticks is a start, and a section
    // boundary is a marker, so a note rings across it untruncated.
    const project = songOf(
      [noteClip('lead-a', 2, [noteOf(480, 480, 60), noteOf(960, BAR, 62)])],
      [sectionOf('Intro', 1), sectionOf('Verse', 3)],
      [
        placementOf('lead-1', 0, 'lead-a', 123, BAR),
        placementOf('lead-2', 1, 'lead-a', 480, 2 * BAR),
      ],
    );
    // Pitch 62 on the second track starts before the section boundary
    // at one bar and rings a whole bar across it; on the first track the
    // placement itself ends sooner, and only that truncates it.
    expect(notesOf(resolveTimeline(project))).toEqual([
      [603, 480, 60],
      [960, 480, 60],
      [1083, 960, 62],
      [1440, BAR, 62],
    ]);
  });

  it('an override and a mid-clip resume are placements with an offset', () => {
    // What JSON import must make of a two-bar base clip in six bars with a
    // two-bar fill replacing bars 2 and 3: the base cut at the fill,
    // the fill, then the base resuming at the position it would have
    // reached without the override, which is its second bar, stated as
    // an offset of one bar, and only then a whole repetition.
    const project = songOf(
      [
        noteClip('lead-a', 2, [noteOf(0, 480, 60), noteOf(BAR, 480, 62)]),
        noteClip('lead-fill', 2, [noteOf(0, 240, 72)]),
      ],
      [sectionOf('Verse', 6)],
      [
        placementOf('lead-1', 0, 'lead-a', 0, BAR),
        placementOf('fill-1', 0, 'lead-fill', BAR, 2 * BAR),
        placementOf('lead-2', 0, 'lead-a', 3 * BAR, BAR, BAR),
        placementOf('lead-3', 0, 'lead-a', 4 * BAR, 2 * BAR),
      ],
    );
    // Bar 4 is pitch 62, the second bar of the base clip; resuming the
    // clip from its start after the fill would put 60 there.
    expect(notesOf(resolveTimeline(project))).toEqual([
      [0, 480, 60],
      [BAR, 240, 72],
      [3 * BAR, 480, 62],
      [4 * BAR, 480, 60],
      [5 * BAR, 480, 62],
    ]);
  });

  it('a silenced bar is a gap: nothing placed there, nothing rings into it', () => {
    // What JSON import must make of a null override on bar 2 of a three-bar
    // clip. The note starting before the gap is truncated at it, the
    // long note starting inside it is gone whole even though it would
    // have rung out the other side, and the clip resumes by offset.
    const project = songOf(
      [noteClip('lead-a', 3, [noteOf(1440, BAR, 60), noteOf(2400, 2880, 62), noteOf(2 * BAR, 480, 65)])],
      [sectionOf('Verse', 3)],
      [
        placementOf('lead-1', 0, 'lead-a', 0, BAR),
        placementOf('lead-2', 0, 'lead-a', 2 * BAR, BAR, 2 * BAR),
      ],
    );
    expect(notesOf(resolveTimeline(project))).toEqual([
      [1440, 480, 60],
      [2 * BAR, 480, 65],
    ]);
  });

  it('trimmed at both ends: the start alone decides, the end truncates', () => {
    const project = songOf(
      [
        noteClip('lead-a', 2, [
          noteOf(0, BAR, 60),
          noteOf(480, 480, 62),
          noteOf(1440, BAR, 64),
          noteOf(BAR, 480, 65),
        ]),
      ],
      [sectionOf('Verse', 4)],
      [placementOf('lead-1', 0, 'lead-a', 960, 1440, 480)],
    );
    // The window inside the clip is [480, 1920). Pitch 60 starts before
    // the offset and would extend in, so it is silent; 62 starts exactly
    // at the offset; 64 is truncated at the placement end; 65 starts
    // exactly at the end, so it is silent. Absolute starts are the
    // placement start plus the clip start minus the offset.
    expect(notesOf(resolveTimeline(project))).toEqual([
      [960, 480, 62],
      [1920, 480, 64],
    ]);
  });

  it('hits are decided by their start and never truncated', () => {
    const project = songOf(
      [drumClip('drums-a', 2, [['kick', 0], ['snare', 480], ['hat', BAR - 1], ['crash', BAR]])],
      [sectionOf('Verse', 4)],
      [placementOf('drums-1', 7, 'drums-a', 960, 1440, 480)],
    );
    // The kick is before the offset and the crash at the placement end;
    // the hat one tick before the end sounds and rings out past it.
    const events = resolveTimeline(project);
    expect(events.map((event) => (event.kind === 'drum-hit' ? event.hit.sound : 'note'))).toEqual([
      'snare',
      'hat',
    ]);
    expect(events.map((event) => (event.kind === 'drum-hit' ? event.hit.start : -1))).toEqual([
      960,
      960 + 1439,
    ]);
  });

  it('random non-overlapping placements resolve inside their spans and the song', async () => {
    await fc.assert(
      fc.property(
        // One cell is one bar of one chip track in a 16-bar song, so
        // distinct cells can never overlap however they are trimmed.
        fc.uniqueArray(fc.integer({ min: 0, max: 111 }), { maxLength: 24 }),
        fc.integer({ min: 0, max: 480 }),
        fc.integer({ min: 1, max: 1440 }),
        fc.integer({ min: 0, max: 2400 }),
        (cells, jitter, length, offset) => {
          const placements = cells.map((cell, index) =>
            placementOf(
              `p-${String(index)}`,
              Math.floor(cell / 16),
              'lead-a',
              (cell % 16) * BAR + jitter,
              length,
              offset,
            ),
          );
          const project = songOf(
            [
              noteClip('lead-a', 2, [
                noteOf(0, 2 * BAR, 60),
                noteOf(480, 2880, 62),
                noteOf(2400, 1440, 64),
                noteOf(2 * BAR - 1, 1, 65),
              ]),
            ],
            [sectionOf('Verse', 16)],
            placements,
          );
          const events = resolveTimeline(project);
          const starts = events.map((event) =>
            event.kind === 'note' ? event.note.start : event.hit.start,
          );
          expect(starts).toEqual([...starts].sort((a, b) => a - b));
          events.forEach((event) => {
            if (event.kind === 'note') {
              expect(event.note.duration).toBeGreaterThan(0);
              expect(event.note.start + event.note.duration).toBeLessThanOrEqual(songTicks(project));
              expect(
                placements.some(
                  (placement) =>
                    placement.track === event.track &&
                    event.note.start >= placement.start &&
                    event.note.start + event.note.duration <= placement.start + placement.length,
                ),
              ).toBe(true);
            }
          });
        },
      ),
    );
  }, 30_000);
});

describe('resolveChords', () => {
  it('resolves every beat: stated, continued, no chord, and unstated', () => {
    const project = songOf(
      [],
      [
        {
          ...sectionOf('Verse', 2),
          chords: O.some([
            [aMinor, { kind: 'continuation' }, fMajor, { kind: 'continuation' }],
            [{ kind: 'continuation' }],
          ]),
        },
        sectionOf('Break', 1),
        {
          ...sectionOf('End', 2),
          chords: O.some([[{ kind: 'no-chord' }], [{ kind: 'continuation' }]]),
        },
      ],
    );
    const chords = resolveChords(project);
    expect(chords).toHaveLength(5 * 4);
    expect(chords.map((beat) => beat.state.kind)).toEqual([
      'chord', 'chord', 'chord', 'chord',
      'chord', 'chord', 'chord', 'chord',
      'unstated', 'unstated', 'unstated', 'unstated',
      'no-chord', 'no-chord', 'no-chord', 'no-chord',
      'no-chord', 'no-chord', 'no-chord', 'no-chord',
    ]);
    // A minor, A minor, F, F, then F carried through the whole next bar.
    expect(
      chords.slice(0, 8).map((beat) => (beat.state.kind === 'chord' ? beat.state.chord.root : -1)),
    ).toEqual([9, 9, 5, 5, 5, 5, 5, 5]);
    expect(chords[4]).toMatchObject({ start: BAR, bar: 2, beat: 1 });
    expect(chords[19]).toMatchObject({ start: 4 * BAR + 1440, bar: 5, beat: 4 });
  });

  it('one slot covers the whole bar in any meter', () => {
    const project = projectOf({
      ...emptyData(),
      timeSignature: { numerator: 6, denominator: 8 },
      sections: [{ ...sectionOf('Verse', 1), chords: O.some([[aMinor]]) }],
    });
    const chords = resolveChords(project);
    expect(chords).toHaveLength(6);
    expect(chords.map((beat) => beat.start)).toEqual([0, 240, 480, 720, 960, 1200]);
  });
});
