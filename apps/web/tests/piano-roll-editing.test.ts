import { applyCommand } from '@kvadrat/domain/commands';
import { barTicks } from '@kvadrat/domain/music';
import { parseBarCount } from '@kvadrat/domain/primitives';
import { createEmptyProject, createProject } from '@kvadrat/domain/project';
import * as fc from 'fast-check';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import {
  addNote,
  deleteSelectedNotes,
  duplicateSelectedNotes,
  moveSelectedNotes,
  quantizeSelectedStarts,
  renderNoteEditError,
  replaceClipCommand,
  resizeNoteClipBars,
  resizeSelectedNotes,
  selectedNotesBounds,
  setSelectedVelocity,
  shiftSelectedVelocity,
} from '../src/piano-roll/editing';
import { noteSnapStepTicks } from '../src/piano-roll/geometry';
import { ALL_METERS, durationOf, FOUR_FOUR, tickOf, unwrap } from './arrange-fixtures';
import {
  noteClipOf,
  noteIndexOf,
  noteOf,
  plainNote,
  selectionOfNumbers,
  velocityOf,
} from './piano-roll-fixtures';

/** Two bars of 4/4 is 3840 ticks; most examples stand in it. */
const riff = noteClipOf([
  noteOf({ pitch: 60, start: 0, duration: 240, velocity: 100 }),
  noteOf({ pitch: 64, start: 480, duration: 240, velocity: 80 }),
  noteOf({ pitch: 67, start: 960, duration: 480, velocity: 120 }),
]);

describe('adding notes', () => {
  it('appends the note, selects it, and states one replace-clip command', () => {
    const edit = unwrap(addNote(FOUR_FOUR, riff, noteOf({ pitch: 72, start: 1920 })));
    expect(edit.clip.notes).toHaveLength(4);
    expect(edit.clip.notes.slice(0, 3)).toEqual(riff.notes);
    expect(edit.selection).toEqual({ indices: [3] });
    expect(edit.command).toEqual({ kind: 'replace-clip', clip: edit.clip });
    expect(replaceClipCommand(riff)).toEqual({ kind: 'replace-clip', clip: riff });
  });

  it('holds a drawn note inside the clip and refuses one starting at its end', () => {
    const held = unwrap(addNote(FOUR_FOUR, riff, noteOf({ start: 3720, duration: 1920 })));
    expect(plainNote(held.clip.notes[3] ?? noteOf({ start: 0 }))).toMatchObject({
      start: 3720,
      duration: 120,
    });
    expect(addNote(FOUR_FOUR, riff, noteOf({ start: 3840 }))).toEqual(
      E.left({ kind: 'note-outside-clip', start: 3840, clipLength: 3840 }),
    );
  });

  it('allows overlapping and identical notes, because the domain does', () => {
    const edit = unwrap(addNote(FOUR_FOUR, riff, riff.notes[0] ?? noteOf({ start: 0 })));
    expect(edit.clip.notes).toHaveLength(4);
    expect(edit.clip.notes[3]).toEqual(edit.clip.notes[0]);
    // Identity is the index: the twins are different notes to an edit.
    const deleted = unwrap(deleteSelectedNotes(edit.clip, selectionOfNumbers([3])));
    expect(deleted.clip.notes).toEqual(riff.notes);
  });
});

describe('selection refusals', () => {
  it('refuses an empty selection and a stale one by exact name', () => {
    expect(deleteSelectedNotes(riff, selectionOfNumbers([]))).toEqual(
      E.left({ kind: 'empty-selection' }),
    );
    expect(
      moveSelectedNotes(FOUR_FOUR, riff, selectionOfNumbers([1, 7]), {
        deltaTicks: 120,
        deltaPitch: 0,
      }),
    ).toEqual(E.left({ kind: 'stale-selection', index: 7, noteCount: 3 }));
    expect(setSelectedVelocity(riff, selectionOfNumbers([]), velocityOf(90))).toEqual(
      E.left({ kind: 'empty-selection' }),
    );
  });

  it('refuses to bound notes already outside the clip under this meter', () => {
    // Legal in 4/4, outside a two-bar clip read in 3/4: no clamp is honest.
    const threeFour = { numerator: 3, denominator: 4 } as const;
    const clip = noteClipOf([noteOf({ start: 3000, duration: 480 })]);
    expect(
      moveSelectedNotes(threeFour, clip, selectionOfNumbers([0]), {
        deltaTicks: 0,
        deltaPitch: 1,
      }),
    ).toEqual(E.left({ kind: 'selected-notes-outside-clip', clipLength: 2880 }));
  });

  it('renders every refusal in words a screen can show', () => {
    expect(renderNoteEditError({ kind: 'empty-selection' })).toContain('No notes');
    expect(
      renderNoteEditError({ kind: 'stale-selection', index: noteIndexOf(7), noteCount: 3 }),
    ).toContain('3');
    expect(
      renderNoteEditError({
        kind: 'note-outside-clip',
        start: tickOf(3840),
        clipLength: durationOf(3840),
      }),
    ).toContain('3840');
    expect(
      renderNoteEditError({ kind: 'selected-notes-outside-clip', clipLength: durationOf(2880) }),
    ).toContain('2880');
    expect(
      renderNoteEditError({ kind: 'duplicate-outside-clip', clipLength: durationOf(3840) }),
    ).toContain('fit');
    expect(renderNoteEditError({ kind: 'clip-bars-out-of-range', bars: 33, max: 32 })).toContain(
      '32',
    );
    expect(
      renderNoteEditError({ kind: 'notes-past-new-clip-end', bars: 1, noteCount: 2 }),
    ).toContain(
      '2',
    );
  });
});

describe('moving notes', () => {
  it('moves a group in place, order and selection kept, others untouched', () => {
    const edit = unwrap(
      moveSelectedNotes(FOUR_FOUR, riff, selectionOfNumbers([0, 2]), {
        deltaTicks: 240,
        deltaPitch: 2,
      }),
    );
    expect(edit.clip.notes.map(plainNote)).toEqual([
      { pitch: 62, start: 240, duration: 240, velocity: 100 },
      { pitch: 64, start: 480, duration: 240, velocity: 80 },
      { pitch: 69, start: 1200, duration: 480, velocity: 120 },
    ]);
    expect(edit.selection).toEqual({ indices: [0, 2] });
  });

  it('clamps the group as one shape at clip and pitch edges', () => {
    // Note 2 ends at 1440, so the group can move 2400 right at the most,
    // and note 0 at pitch 60 is not the pitch bound - note 2 at 67 is.
    const right = unwrap(
      moveSelectedNotes(FOUR_FOUR, riff, selectionOfNumbers([0, 2]), {
        deltaTicks: 99_999,
        deltaPitch: 99,
      }),
    );
    expect(right.clip.notes.map(plainNote)).toMatchObject([
      { pitch: 112, start: 2400 },
      { pitch: 64, start: 480 },
      { pitch: 119, start: 3360, duration: 480 },
    ]);
    const left = unwrap(
      moveSelectedNotes(FOUR_FOUR, riff, selectionOfNumbers([1, 2]), {
        deltaTicks: -99_999,
        deltaPitch: -99,
      }),
    );
    expect(left.clip.notes.map(plainNote)).toMatchObject([
      { pitch: 60, start: 0 },
      { pitch: 12, start: 0 },
      { pitch: 15, start: 480 },
    ]);
  });

  it('reads a fractional or non-finite delta as whole ticks or no drag', () => {
    const edit = unwrap(
      moveSelectedNotes(FOUR_FOUR, riff, selectionOfNumbers([1]), {
        deltaTicks: 120.6,
        deltaPitch: Number.NaN,
      }),
    );
    expect(edit.clip.notes[1]?.start).toBe(601);
    expect(edit.clip.notes[1]?.pitch).toBe(64);
  });
});

describe('resizing notes', () => {
  it('resizes the end edge of a group by one delta, clamped to the clip', () => {
    const edit = unwrap(
      resizeSelectedNotes(FOUR_FOUR, riff, selectionOfNumbers([0, 2]), {
        edge: 'end',
        deltaTicks: 99_999,
        minimumDuration: durationOf(120),
      }),
    );
    // Note 2 can grow 2400; note 0 grows the same delta, no more.
    expect(edit.clip.notes.map(plainNote)).toMatchObject([
      { start: 0, duration: 2640 },
      { start: 480, duration: 240 },
      { start: 960, duration: 2880 },
    ]);
  });

  it('never shrinks a note through the minimum, nor grows a shorter note by shrinking', () => {
    const clip = noteClipOf([
      noteOf({ start: 0, duration: 60 }),
      noteOf({ pitch: 64, start: 480, duration: 480 }),
    ]);
    const edit = unwrap(
      resizeSelectedNotes(FOUR_FOUR, clip, selectionOfNumbers([0, 1]), {
        edge: 'end',
        deltaTicks: -99_999,
        minimumDuration: durationOf(120),
      }),
    );
    // The 60-tick note under a 120 minimum cannot shrink at all, so the
    // group delta stops at zero rather than the short note growing.
    expect(edit.clip.notes.map(plainNote)).toMatchObject([{ duration: 60 }, { duration: 480 }]);
    const alone = unwrap(
      resizeSelectedNotes(FOUR_FOUR, clip, selectionOfNumbers([1]), {
        edge: 'end',
        deltaTicks: -99_999,
        minimumDuration: durationOf(120),
      }),
    );
    expect(alone.clip.notes[1]?.duration).toBe(120);
  });

  it('resizes the start edge with the end standing exactly where it was', () => {
    const edit = unwrap(
      resizeSelectedNotes(FOUR_FOUR, riff, selectionOfNumbers([2]), {
        edge: 'start',
        deltaTicks: -480,
        minimumDuration: durationOf(120),
      }),
    );
    expect(plainNote(edit.clip.notes[2] ?? noteOf({ start: 0 }))).toMatchObject({
      start: 480,
      duration: 960,
    });
    const stopped = unwrap(
      resizeSelectedNotes(FOUR_FOUR, riff, selectionOfNumbers([2]), {
        edge: 'start',
        deltaTicks: 99_999,
        minimumDuration: durationOf(120),
      }),
    );
    expect(plainNote(stopped.clip.notes[2] ?? noteOf({ start: 0 }))).toMatchObject({
      start: 1320,
      duration: 120,
    });
  });
});

describe('deleting, velocity, duplicating, and quantizing', () => {
  it('deletes the selected notes and selects nothing after them', () => {
    const edit = unwrap(deleteSelectedNotes(riff, selectionOfNumbers([0, 2])));
    expect(edit.clip.notes.map(plainNote)).toEqual([
      { pitch: 64, start: 480, duration: 240, velocity: 80 },
    ]);
    expect(edit.selection).toEqual({ indices: [] });
  });

  it('sets velocity outright and shifts it as one shape between 1 and 127', () => {
    const set = unwrap(setSelectedVelocity(riff, selectionOfNumbers([0, 2]), velocityOf(90)));
    expect(set.clip.notes.map((note) => note.velocity)).toEqual([90, 80, 90]);
    const shifted = unwrap(shiftSelectedVelocity(riff, selectionOfNumbers([0, 2]), 99));
    // Note 2 at 120 can rise 7; the difference between the two stands.
    expect(shifted.clip.notes.map((note) => note.velocity)).toEqual([107, 80, 127]);
    const quiet = unwrap(shiftSelectedVelocity(riff, selectionOfNumbers([0, 2]), -999));
    expect(quiet.clip.notes.map((note) => note.velocity)).toEqual([1, 80, 21]);
  });

  it('duplicates by an exact delta, copies appended and selected', () => {
    const edit = unwrap(
      duplicateSelectedNotes(FOUR_FOUR, riff, selectionOfNumbers([0, 1]), {
        deltaTicks: 1920,
        deltaPitch: 12,
      }),
    );
    expect(edit.clip.notes).toHaveLength(5);
    expect(edit.clip.notes.slice(3).map(plainNote)).toEqual([
      { pitch: 72, start: 1920, duration: 240, velocity: 100 },
      { pitch: 76, start: 2400, duration: 240, velocity: 80 },
    ]);
    expect(edit.selection).toEqual({ indices: [3, 4] });
  });

  it('refuses a duplication that would not fit, rather than clamping it onto music', () => {
    expect(
      duplicateSelectedNotes(FOUR_FOUR, riff, selectionOfNumbers([2]), {
        deltaTicks: 2880,
        deltaPitch: 0,
      }),
    ).toEqual(E.left({ kind: 'duplicate-outside-clip', clipLength: 3840 }));
    expect(
      duplicateSelectedNotes(FOUR_FOUR, riff, selectionOfNumbers([2]), {
        deltaTicks: 0,
        deltaPitch: 60,
      }),
    ).toEqual(E.left({ kind: 'duplicate-outside-clip', clipLength: 3840 }));
  });

  it('quantizes starts to the grid, pulling a last note back to the line that fits', () => {
    const clip = noteClipOf([
      noteOf({ start: 130, duration: 120 }),
      noteOf({ pitch: 64, start: 3700, duration: 120 }),
      noteOf({ pitch: 67, start: 500, duration: 120 }),
    ]);
    const edit = unwrap(
      quantizeSelectedStarts(FOUR_FOUR, clip, selectionOfNumbers([0, 1]), 'sixteenth'),
    );
    // 3700 snaps to 3720, whose note would end at 3840 exactly - it fits.
    expect(edit.clip.notes.map((note) => note.start)).toEqual([120, 3720, 500]);
    const long = noteClipOf([noteOf({ start: 3700, duration: 140 })]);
    const pulled = unwrap(
      quantizeSelectedStarts(FOUR_FOUR, long, selectionOfNumbers([0]), 'sixteenth'),
    );
    // 3720 + 140 passes the clip; the last sixteenth that fits is 3600.
    expect(pulled.clip.notes[0]?.start).toBe(3600);
    const off = unwrap(quantizeSelectedStarts(FOUR_FOUR, clip, selectionOfNumbers([0]), 'off'));
    expect(off.clip.notes[0]?.start).toBe(130);
  });
});

describe('selection bounds', () => {
  it('states the span and pitch range a duplication or a zoom reads', () => {
    expect(selectedNotesBounds(riff, selectionOfNumbers([0, 2]))).toEqual(
      O.some({ startTick: 0, endTick: 1440, lowestPitch: 60, highestPitch: 67 }),
    );
    expect(selectedNotesBounds(riff, selectionOfNumbers([]))).toEqual(O.none);
    // Stale indexes name no notes and bound nothing.
    expect(selectedNotesBounds(riff, selectionOfNumbers([9]))).toEqual(O.none);
    expect(selectedNotesBounds(riff, selectionOfNumbers([1, 9]))).toEqual(
      O.some({ startTick: 480, endTick: 720, lowestPitch: 64, highestPitch: 64 }),
    );
  });
});

describe('clip length in bars', () => {
  it('grows a clip with notes and selection standing', () => {
    const edit = unwrap(
      resizeNoteClipBars(FOUR_FOUR, riff, selectionOfNumbers([1]), unwrap(parseBarCount(4))),
    );
    expect(edit.clip.bars).toBe(4);
    expect(edit.clip.notes).toEqual(riff.notes);
    expect(edit.selection).toEqual({ indices: [1] });
  });

  it('refuses more bars than a clip holds and a shrink past written notes', () => {
    expect(
      resizeNoteClipBars(FOUR_FOUR, riff, selectionOfNumbers([]), unwrap(parseBarCount(33))),
    ).toEqual(E.left({ kind: 'clip-bars-out-of-range', bars: 33, max: 32 }));
    const clip = noteClipOf([noteOf({ start: 0 }), noteOf({ pitch: 64, start: 2000 })]);
    expect(
      resizeNoteClipBars(FOUR_FOUR, clip, selectionOfNumbers([]), unwrap(parseBarCount(1))),
    ).toEqual(E.left({ kind: 'notes-past-new-clip-end', bars: 1, noteCount: 1 }));
  });
});

describe('edits meet the domain', () => {
  it('applies a gesture command to a project whose placement uses the clip', () => {
    const project = unwrap(
      createProject({
        ...unwrap(createEmptyProject('Riff')),
        clips: [riff],
      }),
    );
    const edit = unwrap(
      moveSelectedNotes(FOUR_FOUR, riff, selectionOfNumbers([0, 1, 2]), {
        deltaTicks: 99_999,
        deltaPitch: 99,
      }),
    );
    const applied = applyCommand(project, edit.command);
    expect(E.isRight(applied)).toBe(true);
  });
});

/**
 * One generated clip and a non-empty selection of it, in any legal
 * meter. Raw numbers are folded into the clip the meter states, so the
 * generator produces valid clips in every meter rather than mostly
 * refusals; it cannot produce a note outside its clip, which the
 * examples above judge by name.
 */
const generatedClip = fc
  .record({
    signature: fc.constantFrom(...ALL_METERS),
    bars: fc.integer({ min: 1, max: 4 }),
    notes: fc.array(
      fc.record({
        pitch: fc.integer({ min: 12, max: 119 }),
        start: fc.nat({ max: 100_000 }),
        duration: fc.integer({ min: 1, max: 4000 }),
        velocity: fc.integer({ min: 1, max: 127 }),
        chosen: fc.boolean(),
      }),
      { minLength: 1, maxLength: 8 },
    ),
  })
  .map(({ signature, bars, notes }) => {
    const length = bars * barTicks(signature);
    const clip = noteClipOf(
      notes.map((note) => {
        const start = note.start % length;
        return noteOf({
          pitch: note.pitch,
          start,
          duration: Math.min(note.duration, length - start),
          velocity: note.velocity,
        });
      }),
      bars,
    );
    const chosen = notes.flatMap((note, index) => (note.chosen ? [index] : []));
    return {
      signature,
      length,
      clip,
      selection: selectionOfNumbers(chosen.length === 0 ? [0] : chosen),
    };
  });

describe('edit invariants', () => {
  it(
    'moves any group in any meter inside the clip, its shape and order standing',
    async () => {
      await fc.assert(
        fc.property(
          generatedClip,
          fc.integer({ min: -100_000, max: 100_000 }),
          fc.integer({ min: -200, max: 200 }),
          ({ signature, length, clip, selection }, deltaTicks, deltaPitch) => {
            const edit = unwrap(
              moveSelectedNotes(signature, clip, selection, { deltaTicks, deltaPitch }),
            );
            expect(edit.clip.notes).toHaveLength(clip.notes.length);
            expect(edit.selection).toEqual(selection);
            edit.clip.notes.forEach((note, index) => {
              const before = clip.notes[index];
              expect(before).toBeDefined();
              expect(note.start + note.duration).toBeLessThanOrEqual(length);
              expect(note.pitch).toBeGreaterThanOrEqual(12);
              expect(note.pitch).toBeLessThanOrEqual(119);
              if (before !== undefined && !selection.indices.some((held) => held === index)) {
                expect(note).toEqual(before);
              }
            });
            // One delta for the group: distances inside it never change.
            const deltas = selection.indices.map((index) => {
              const before = clip.notes[index];
              const after = edit.clip.notes[index];
              return before === undefined || after === undefined
                ? 'missing'
                : `${String(after.start - before.start)}/${String(after.pitch - before.pitch)}`;
            });
            expect(new Set(deltas).size).toBe(1);
          },
        ),
        { seed: 20261228, numRuns: 300 },
      );
    },
    30_000,
  );

  it(
    'resizes any group inside the clip, no note through its minimum',
    async () => {
      await fc.assert(
        fc.property(
          generatedClip,
          fc.constantFrom('start' as const, 'end' as const),
          fc.integer({ min: -100_000, max: 100_000 }),
          fc.constantFrom(1, 60, 120, 480, 1920),
          ({ signature, length, clip, selection }, edge, deltaTicks, minimum) => {
            const edit = unwrap(
              resizeSelectedNotes(signature, clip, selection, {
                edge,
                deltaTicks,
                minimumDuration: durationOf(minimum),
              }),
            );
            edit.clip.notes.forEach((note, index) => {
              const before = clip.notes[index];
              expect(note.start + note.duration).toBeLessThanOrEqual(length);
              if (before !== undefined && selection.indices.some((held) => held === index)) {
                expect(note.duration).toBeGreaterThanOrEqual(Math.min(minimum, before.duration));
                // The edge not grabbed stands exactly where it was.
                expect(edge === 'end' ? note.start : note.start + note.duration).toBe(
                  edge === 'end' ? before.start : before.start + before.duration,
                );
              }
            });
          },
        ),
        { seed: 20261229, numRuns: 300 },
      );
    },
    30_000,
  );

  it(
    'quantizes any selection onto its grid, inside the clip, durations standing',
    async () => {
      await fc.assert(
        fc.property(
          generatedClip,
          fc.constantFrom('bar' as const, 'beat' as const, 'sixteenth' as const),
          ({ signature, length, clip, selection }, snap) => {
            const edit = unwrap(quantizeSelectedStarts(signature, clip, selection, snap));
            selection.indices.forEach((index) => {
              const before = clip.notes[index];
              const after = edit.clip.notes[index];
              expect(after).toBeDefined();
              if (before !== undefined && after !== undefined) {
                expect(after.start + after.duration).toBeLessThanOrEqual(length);
                expect(after.start % noteSnapStepTicks(snap, signature)).toBe(0);
                expect(after.duration).toBe(before.duration);
                expect(after.pitch).toBe(before.pitch);
              }
            });
          },
        ),
        { seed: 20261230, numRuns: 300 },
      );
    },
    30_000,
  );
});
