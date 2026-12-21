import { parseBarCount, parsePitch } from '@kvadrat/domain/primitives';
import type { Project } from '@kvadrat/domain/project';
import { createEmptyProject, createProject } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import type { PianoRollSession } from '../src/app/piano-roll';
import { chordMarkAt, chordMarksFor, isChordTone } from '../src/piano-roll/chord-tones';
import { durationOf, idOf, tickOf, trackOf, unwrap } from './arrange-fixtures';

/** The value of a result a test states must succeed, or a loud failure. */
const rightOf = <Left, Right>(result: Either<Left, Right>): Right => {
  if (E.isLeft(result)) {
    throw new Error(`Expected success, got ${JSON.stringify(result.left)}`);
  }
  return result.right;
};

/**
 * A project whose one part states C then F, one chord per bar over
 * two bars, with a two-bar clip placed whole at the part's start.
 */
const placed = (): Project => {
  const base = rightOf(createEmptyProject('Chord Tones'));
  return rightOf(
    createProject({
      ...base,
      clips: [
        {
          kind: 'note',
          id: idOf('lead-a'),
          bars: unwrap(parseBarCount(2)),
          notes: [],
        },
      ],
      sectionDefinitions: base.sectionDefinitions.map((section) => ({
        ...section,
        bars: unwrap(parseBarCount(2)),
        chords: O.some([
          [{ kind: 'chord' as const, chord: { root: 0, quality: 'major' as const, bass: O.none } }],
          [{ kind: 'chord' as const, chord: { root: 5, quality: 'major' as const, bass: O.none } }],
        ]),
        placements: [
          {
            id: idOf('block-1'),
            track: trackOf(0),
            clip: idOf('lead-a'),
            start: tickOf(0),
            offset: tickOf(0),
            length: durationOf(3840),
          },
        ],
      })),
      sequence: base.sequence,
    }),
  );
};

/** The session of the placed clip. */
const session = (): PianoRollSession => ({
  clip: idOf('lead-a'),
  track: trackOf(0),
  placement: O.some(idOf('block-1')),
});

describe('chord tones in the piano roll', () => {
  it('states the part chords over the clip, one mark per chord', () => {
    const marks = chordMarksFor(placed(), session());
    expect(marks.map((mark) => [mark.start, mark.end, mark.label])).toEqual([
      [0, 1920, 'C'],
      [1920, 3840, 'F'],
    ]);
    expect(marks[0]?.pitchClasses).toEqual([0, 4, 7]);
    expect(marks[1]?.pitchClasses).toEqual([5, 9, 0]);
  });

  it('judges a pitch against the chord standing at its start', () => {
    const marks = chordMarksFor(placed(), session());
    const at100 = chordMarkAt(marks, 100);
    expect(O.isSome(at100) ? at100.value.label : undefined).toBe('C');
    expect(isChordTone(marks, 0, unwrap(parsePitch(60)))).toBe(true);
    expect(isChordTone(marks, 0, unwrap(parsePitch(62)))).toBe(false);
    // Under F, the same D is still outside; A is a tone there.
    expect(isChordTone(marks, 2000, unwrap(parsePitch(62)))).toBe(false);
    expect(isChordTone(marks, 2000, unwrap(parsePitch(69)))).toBe(true);
  });

  it('states no marks where the clip is unplaced or the part states no chords', () => {
    const project = placed();
    expect(chordMarksFor(project, { ...session(), placement: O.none })).toEqual([]);
    const chordless = rightOf(
      createProject({
        ...project,
        sectionDefinitions: project.sectionDefinitions.map((section) => ({
          ...section,
          chords: O.none,
        })),
      }),
    );
    expect(chordMarksFor(chordless, session())).toEqual([]);
  });
});
