import { createEmptyProject } from '@kvadrat/domain/project';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import {
  commandStanding,
  cueTickInside,
  dragStanding,
  dropRowAt,
  insertionIndexAt,
  moveIndexForInsertion,
} from '../src/editing/drag';
import { idOf, tickOf, trackOf, unwrap } from './arrange-fixtures';

/**
 * The drag readings a hand states: where a reorder would land, which
 * track row a clip hangs over, whether a press became a drag, and a
 * cue held inside the material it cues.
 */

describe('drag readings, purely', () => {
  it('reads an insertion place from chip centers, either way round', () => {
    const centers = [50, 150, 250, 350];
    expect(insertionIndexAt(centers, 0)).toBe(0);
    expect(insertionIndexAt(centers, 49)).toBe(0);
    expect(insertionIndexAt(centers, 50)).toBe(1);
    expect(insertionIndexAt(centers, 200)).toBe(2);
    expect(insertionIndexAt(centers, 999)).toBe(4);
    expect(insertionIndexAt([], 100)).toBe(0);
    expect(insertionIndexAt(centers, Number.NaN)).toBe(0);
  });

  it('states the one move an insertion means, absent where nothing moves', () => {
    // Dragging the first chip past the second center lands it second:
    // the domain removes it first, so the insertion shifts by one.
    expect(moveIndexForInsertion(0, 2, 4)).toEqual(O.some(1));
    expect(moveIndexForInsertion(0, 4, 4)).toEqual(O.some(3));
    expect(moveIndexForInsertion(3, 0, 4)).toEqual(O.some(0));
    expect(moveIndexForInsertion(3, 2, 4)).toEqual(O.some(2));
    // Its own place, stated from either side, is no command at all.
    expect(moveIndexForInsertion(1, 1, 4)).toEqual(O.none);
    expect(moveIndexForInsertion(1, 2, 4)).toEqual(O.none);
    expect(moveIndexForInsertion(0, 0, 4)).toEqual(O.none);
    expect(moveIndexForInsertion(9, 0, 4)).toEqual(O.none);
    expect(moveIndexForInsertion(0, 9, 4)).toEqual(O.some(3));
  });

  it('finds the track row under a pointer, with the pixels into it', () => {
    const rows = [
      { track: trackOf(0), left: 180, right: 900, top: 100, bottom: 144 },
      { track: trackOf(1), left: 180, right: 900, top: 144, bottom: 188 },
    ];
    expect(dropRowAt(rows, 300, 150)).toEqual(O.some({ track: 1, xPixels: 120 }));
    expect(dropRowAt(rows, 300, 100)).toEqual(O.some({ track: 0, xPixels: 120 }));
    // Over the headers, under the last row, or past the timeline: no
    // drop stands there, however near a row the pointer is.
    expect(dropRowAt(rows, 100, 120)).toEqual(O.none);
    expect(dropRowAt(rows, 300, 188)).toEqual(O.none);
    expect(dropRowAt(rows, 950, 120)).toEqual(O.none);
    expect(dropRowAt([], 300, 120)).toEqual(O.none);
  });

  it('calls a press a drag only past the threshold, any direction', () => {
    expect(dragStanding({ x: 10, y: 10 }, { x: 12, y: 12 }, 4)).toBe('press');
    expect(dragStanding({ x: 10, y: 10 }, { x: 14, y: 10 }, 4)).toBe('drag');
    expect(dragStanding({ x: 10, y: 10 }, { x: 10, y: 6 }, 4)).toBe('drag');
    expect(dragStanding({ x: 10, y: 10 }, { x: Number.NaN, y: 10 }, 4)).toBe('press');
  });

  it('holds a cue inside the material, the end cueing the start', () => {
    expect(cueTickInside(tickOf(480), 1920)).toBe(480);
    expect(cueTickInside(tickOf(0), 1920)).toBe(0);
    // A looped audition standing exactly at its end stands at its
    // start; past it is held to the last tick that sounds.
    expect(cueTickInside(tickOf(1920), 1920)).toBe(0);
    expect(cueTickInside(tickOf(4000), 1920)).toBe(1919);
    expect(cueTickInside(tickOf(480), 0)).toBe(0);
  });

  it('judges a drop by the domain itself, no second copy of its rules', () => {
    const project = unwrap(createEmptyProject('Drops'));
    expect(commandStanding(project, { kind: 'set-title', title: 'Dropped' })).toBe('legal');
    expect(
      commandStanding(project, { kind: 'remove-section-definition', section: idOf('missing') }),
    ).toBe('refused');
  });
});
