import { barTicks, DRUM_SOUNDS } from '@kvadrat/domain/music';
import { parseBarCount } from '@kvadrat/domain/primitives';
import type { DrumHit } from '@kvadrat/domain/project';
import * as fc from 'fast-check';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import type { DrumClip } from '../src/drums/steps';
import {
  cellStateAt,
  cellView,
  clipStepCount,
  deleteHit,
  gestureModeFor,
  levelVelocity,
  moveCellFocus,
  offGridHits,
  positionsOnPage,
  soundLabel,
  stepAtClipTick,
  stepGestureEdit,
  stepPages,
  stepPositions,
  stepTicks,
  stepsPerBar,
  toggleStep,
  velocityLevel,
} from '../src/drums/steps';
import { ALL_METERS, FOUR_FOUR, idOf, meterOf, tickOf, unwrap } from './arrange-fixtures';
import { velocityOf } from './piano-roll-fixtures';

/** One drum hit from plain numbers. */
const hitOf = (
  sound: DrumHit['sound'],
  start: number,
  velocity = 100,
): DrumHit => ({ sound, start: tickOf(start), velocity: velocityOf(velocity) });

/** One drum clip, two bars of `beat` unless a test states its bars. */
const clipOf = (hits: readonly DrumHit[], bars = 2): DrumClip => ({
  kind: 'drum',
  id: idOf('beat'),
  bars: unwrap(parseBarCount(bars)),
  hits,
});

describe('step grid', () => {
  it('states sixteenths and thirty-seconds in ticks, whatever the meter', () => {
    expect(stepTicks('sixteenth')).toBe(120);
    expect(stepTicks('thirty-second')).toBe(60);
    expect(stepsPerBar(FOUR_FOUR, 'sixteenth')).toBe(16);
    expect(stepsPerBar(FOUR_FOUR, 'thirty-second')).toBe(32);
    expect(stepsPerBar(meterOf(13, 8), 'sixteenth')).toBe(26);
    expect(stepsPerBar(meterOf(1, 8), 'sixteenth')).toBe(2);
    expect(stepsPerBar(meterOf(3, 2), 'thirty-second')).toBe(48);
    expect(clipStepCount(FOUR_FOUR, clipOf([], 2), 'sixteenth')).toBe(32);
  });

  it('tiles every legal meter exactly at both resolutions', () => {
    // Exhaustive over the 96 meters: steps a bar times ticks a step is
    // the domain bar, so no meter needs a table or a rounding rule.
    ALL_METERS.forEach((signature) => {
      (['sixteenth', 'thirty-second'] as const).forEach((resolution) => {
        expect(stepsPerBar(signature, resolution) * stepTicks(resolution)).toBe(
          barTicks(signature),
        );
        expect(Number.isInteger(stepsPerBar(signature, resolution))).toBe(true);
      });
    });
  });

  it('reads positions with bar, step in bar, and emphasis', () => {
    const positions = stepPositions(FOUR_FOUR, clipOf([], 2), 'sixteenth');
    expect(positions).toHaveLength(32);
    expect(positions[0]).toEqual({
      step: 0, tick: 0, bar: 1, stepInBar: 0, emphasis: 'bar',
    });
    expect(positions[1]?.emphasis).toBe('step');
    expect(positions[2]?.emphasis).toBe('eighth');
    expect(positions[4]).toEqual({
      step: 4, tick: 480, bar: 1, stepInBar: 4, emphasis: 'beat',
    });
    expect(positions[16]).toEqual({
      step: 16, tick: 1920, bar: 2, stepInBar: 0, emphasis: 'bar',
    });
    // An eighth-note meter: every second sixteenth opens a beat.
    const odd = stepPositions(meterOf(13, 8), clipOf([], 1), 'sixteenth');
    expect(odd).toHaveLength(26);
    expect(odd[2]?.emphasis).toBe('beat');
    expect(odd[25]?.tick).toBe(3000);
  });

  it('pages a clip two bars at a time and clamps the page asked for', () => {
    expect(stepPages(clipOf([], 1))).toEqual([{ page: 0, firstBar: 1, bars: 1 }]);
    expect(stepPages(clipOf([], 5))).toEqual([
      { page: 0, firstBar: 1, bars: 2 },
      { page: 1, firstBar: 3, bars: 2 },
      { page: 2, firstBar: 5, bars: 1 },
    ]);
    const clip = clipOf([], 5);
    expect(positionsOnPage(FOUR_FOUR, clip, 'sixteenth', 1)[0]?.step).toBe(32);
    expect(positionsOnPage(FOUR_FOUR, clip, 'sixteenth', 2)).toHaveLength(16);
    expect(positionsOnPage(FOUR_FOUR, clip, 'sixteenth', 99)).toEqual(
      positionsOnPage(FOUR_FOUR, clip, 'sixteenth', 2),
    );
    expect(positionsOnPage(FOUR_FOUR, clip, 'sixteenth', -3)[0]?.step).toBe(0);
  });

  it('reads the step a fractional clip tick stands in, absent outside', () => {
    expect(stepAtClipTick(FOUR_FOUR, clipOf([], 1), 'sixteenth', 0)).toEqual(O.some(0));
    expect(stepAtClipTick(FOUR_FOUR, clipOf([], 1), 'sixteenth', 479.9)).toEqual(O.some(3));
    expect(stepAtClipTick(FOUR_FOUR, clipOf([], 1), 'thirty-second', 480)).toEqual(O.some(8));
    expect(stepAtClipTick(FOUR_FOUR, clipOf([], 1), 'sixteenth', 1920)).toEqual(O.none);
    expect(stepAtClipTick(FOUR_FOUR, clipOf([], 1), 'sixteenth', -1)).toEqual(O.none);
    expect(stepAtClipTick(FOUR_FOUR, clipOf([], 1), 'sixteenth', Number.NaN)).toEqual(O.none);
  });

  it('labels the twelve sounds in layout order', () => {
    expect(DRUM_SOUNDS.map(soundLabel)).toEqual([
      'Kick', 'Snare', 'Clap', 'Rim', 'Hat', 'Open hat',
      'Tom high', 'Tom mid', 'Tom low', 'Crash', 'Ride', 'Shaker',
    ]);
  });
});

describe('levels and cells', () => {
  it('states accent, normal, and ghost as the JSON velocities', () => {
    expect(levelVelocity('accent')).toBe(127);
    expect(levelVelocity('normal')).toBe(100);
    expect(levelVelocity('ghost')).toBe(55);
    expect(velocityLevel(velocityOf(127))).toBe('accent');
    expect(velocityLevel(velocityOf(100))).toBe('normal');
    expect(velocityLevel(velocityOf(55))).toBe('ghost');
    expect(velocityLevel(velocityOf(80))).toBe('custom');
  });

  it('reads empty, one hit with its level, and stacked hits whole', () => {
    const clip = clipOf([
      hitOf('kick', 0, 127),
      hitOf('snare', 480, 80),
      hitOf('hat', 240, 100),
      hitOf('hat', 240, 55),
    ]);
    expect(cellStateAt(clip, 'kick', tickOf(120))).toEqual({ kind: 'empty' });
    expect(cellStateAt(clip, 'kick', tickOf(0))).toEqual({
      kind: 'hit', level: 'accent', velocity: 127,
    });
    expect(cellStateAt(clip, 'snare', tickOf(480))).toEqual({
      kind: 'hit', level: 'custom', velocity: 80,
    });
    const stacked = cellStateAt(clip, 'hat', tickOf(240));
    expect(stacked.kind).toBe('multiple');
    expect(stacked.kind === 'multiple' ? stacked.hits.length : 0).toBe(2);
  });

  it('keeps off-grid hits visible in the step they fall in, never merged', () => {
    // A triplet hat at 160 and a thirty-second kick at 60: off the
    // sixteenth grid, inside step 1 and step 0. The domain allows any
    // tick, so the grid must say they stand there, not lose them.
    const clip = clipOf([hitOf('hat', 160), hitOf('kick', 60), hitOf('kick', 0)]);
    expect(offGridHits(clip, 'sixteenth').map((hit) => hit.start)).toEqual([160, 60]);
    expect(offGridHits(clip, 'thirty-second').map((hit) => hit.start)).toEqual([160]);
    const positions = stepPositions(FOUR_FOUR, clip, 'sixteenth');
    const first = positions[0];
    const second = positions[1];
    if (first === undefined || second === undefined) {
      throw new Error('positions missing');
    }
    expect(cellView(clip, 'kick', first, 'sixteenth').offGrid.map((h) => h.start)).toEqual([60]);
    expect(cellView(clip, 'kick', first, 'sixteenth').state.kind).toBe('hit');
    expect(cellView(clip, 'hat', second, 'sixteenth').offGrid.map((h) => h.start)).toEqual([160]);
    expect(cellView(clip, 'hat', second, 'sixteenth').state).toEqual({ kind: 'empty' });
  });
});

describe('step gestures', () => {
  it('reads the gesture a press means: paint, erase the same level, repaint another', () => {
    const clip = clipOf([hitOf('kick', 0, 100), hitOf('snare', 480, 80)]);
    expect(gestureModeFor(clip, 'kick', tickOf(120), 'accent')).toEqual({
      kind: 'paint', level: 'accent',
    });
    expect(gestureModeFor(clip, 'kick', tickOf(0), 'normal')).toEqual({ kind: 'erase' });
    expect(gestureModeFor(clip, 'kick', tickOf(0), 'ghost')).toEqual({
      kind: 'paint', level: 'ghost',
    });
    // A custom velocity is not the brush level, so a press restates it
    // rather than deleting music the brush never wrote.
    expect(gestureModeFor(clip, 'snare', tickOf(480), 'normal')).toEqual({
      kind: 'paint', level: 'normal',
    });
    expect(gestureModeFor(clip, 'kick', tickOf(120), 'erase')).toEqual({ kind: 'erase' });
  });

  it('paints many cells as one replace-clip command, duplicates stated once', () => {
    const clip = clipOf([hitOf('hat', 160)]);
    const edit = stepGestureEdit(FOUR_FOUR, clip, { kind: 'paint', level: 'accent' }, [
      { sound: 'snare', tick: tickOf(480) },
      { sound: 'kick', tick: tickOf(0) },
      { sound: 'kick', tick: tickOf(0) },
      { sound: 'kick', tick: tickOf(960) },
    ]);
    expect(O.isSome(edit)).toBe(true);
    if (O.isNone(edit)) {
      throw new Error('edit missing');
    }
    expect(edit.value.command).toEqual({ kind: 'replace-clip', clip: edit.value.clip });
    // Untouched hits keep their place; painted hits land in tick order.
    expect(
      edit.value.clip.hits.map((hit) => `${hit.sound}@${String(hit.start)}:${String(hit.velocity)}`),
    ).toEqual(['hat@160:100', 'kick@0:127', 'snare@480:127', 'kick@960:127']);
  });

  it('replaces stacked and custom hits at a painted cell, touches no neighbor', () => {
    const clip = clipOf([
      hitOf('hat', 240, 100), hitOf('hat', 240, 55), hitOf('hat', 360, 80), hitOf('hat', 300),
    ]);
    const edit = stepGestureEdit(FOUR_FOUR, clip, { kind: 'paint', level: 'ghost' }, [
      { sound: 'hat', tick: tickOf(240) },
    ]);
    if (O.isNone(edit)) {
      throw new Error('edit missing');
    }
    expect(edit.value.clip.hits.map((hit) => [hit.start, hit.velocity])).toEqual([
      [360, 80], [300, 100], [240, 55],
    ]);
  });

  it('erases exact cells only and states no edit where nothing changed', () => {
    const clip = clipOf([hitOf('kick', 0), hitOf('kick', 60), hitOf('snare', 480)]);
    const edit = stepGestureEdit(FOUR_FOUR, clip, { kind: 'erase' }, [
      { sound: 'kick', tick: tickOf(0) },
      { sound: 'clap', tick: tickOf(0) },
    ]);
    if (O.isNone(edit)) {
      throw new Error('edit missing');
    }
    expect(edit.value.clip.hits.map((hit) => hit.start)).toEqual([60, 480]);
    expect(
      stepGestureEdit(FOUR_FOUR, clip, { kind: 'erase' }, [{ sound: 'clap', tick: tickOf(0) }]),
    ).toEqual(O.none);
    expect(
      stepGestureEdit(FOUR_FOUR, clip, { kind: 'paint', level: 'normal' }, [
        { sound: 'kick', tick: tickOf(0) },
      ]),
    ).toEqual(O.none);
    expect(stepGestureEdit(FOUR_FOUR, clip, { kind: 'erase' }, [])).toEqual(O.none);
  });

  it('ignores cells past the clip end rather than stating an illegal clip', () => {
    const clip = clipOf([], 1);
    expect(
      stepGestureEdit(FOUR_FOUR, clip, { kind: 'paint', level: 'normal' }, [
        { sound: 'kick', tick: tickOf(1920) },
      ]),
    ).toEqual(O.none);
  });

  it('toggles one step with the brush, for the keyboard', () => {
    const empty = clipOf([]);
    const written = toggleStep(FOUR_FOUR, empty, 'kick', tickOf(0), 'ghost');
    if (O.isNone(written)) {
      throw new Error('edit missing');
    }
    expect(written.value.clip.hits).toEqual([hitOf('kick', 0, 55)]);
    const cleared = toggleStep(FOUR_FOUR, written.value.clip, 'kick', tickOf(0), 'ghost');
    if (O.isNone(cleared)) {
      throw new Error('edit missing');
    }
    expect(cleared.value.clip.hits).toEqual([]);
  });

  it('deletes one stated hit, the first exact match, absent where none stands', () => {
    const clip = clipOf([hitOf('hat', 160), hitOf('hat', 160), hitOf('kick', 0)]);
    const edit = deleteHit(clip, hitOf('hat', 160));
    if (O.isNone(edit)) {
      throw new Error('edit missing');
    }
    expect(edit.value.clip.hits.map((hit) => hit.start)).toEqual([160, 0]);
    expect(deleteHit(clip, hitOf('clap', 160))).toEqual(O.none);
  });

  it('never loses an off-grid hit to a paint or erase, over generated clips', async () => {
    const hit = fc.record({
      sound: fc.constantFrom(...DRUM_SOUNDS),
      start: fc.integer({ min: 0, max: 3839 }),
      velocity: fc.integer({ min: 1, max: 127 }),
    });
    await fc.assert(
      fc.property(
        fc.array(hit, { maxLength: 40 }),
        fc.array(
          fc.record({
            sound: fc.constantFrom(...DRUM_SOUNDS),
            step: fc.integer({ min: 0, max: 31 }),
          }),
          { maxLength: 12 },
        ),
        fc.constantFrom('paint' as const, 'erase' as const),
        (stated, cells, kind) => {
          const clip = clipOf(stated.map((h) => hitOf(h.sound, h.start, h.velocity)));
          const before = offGridHits(clip, 'sixteenth');
          const edit = stepGestureEdit(
            FOUR_FOUR,
            clip,
            kind === 'paint' ? { kind: 'paint', level: 'accent' } : { kind: 'erase' },
            cells.map((cell) => ({ sound: cell.sound, tick: tickOf(cell.step * 120) })),
          );
          const after = O.isSome(edit) ? edit.value.clip : clip;
          // Off-grid music survives whole, in order, whatever the grid did.
          expect(offGridHits(after, 'sixteenth')).toEqual(before);
          if (kind === 'paint') {
            cells.forEach((cell) => {
              const standing = after.hits.filter(
                (h) => h.sound === cell.sound && h.start === cell.step * 120,
              );
              expect(standing).toHaveLength(1);
              expect(standing[0]?.velocity).toBe(127);
            });
          }
        },
      ),
      { seed: 20261231, numRuns: 300 },
    );
  }, 30_000);
});

describe('grid focus', () => {
  it('walks rows and steps, clamped to the twelve sounds and the page', () => {
    const bounds = { firstStep: 16, lastStep: 47 };
    expect(moveCellFocus({ soundIndex: 0, step: 16 }, 'right', bounds)).toEqual({
      soundIndex: 0, step: 17,
    });
    expect(moveCellFocus({ soundIndex: 0, step: 16 }, 'left', bounds)).toEqual({
      soundIndex: 0, step: 16,
    });
    expect(moveCellFocus({ soundIndex: 0, step: 20 }, 'up', bounds)).toEqual({
      soundIndex: 0, step: 20,
    });
    expect(moveCellFocus({ soundIndex: 11, step: 20 }, 'down', bounds)).toEqual({
      soundIndex: 11, step: 20,
    });
    expect(moveCellFocus({ soundIndex: 3, step: 20 }, 'down', bounds)).toEqual({
      soundIndex: 4, step: 20,
    });
    expect(moveCellFocus({ soundIndex: 3, step: 20 }, 'home', bounds)).toEqual({
      soundIndex: 3, step: 16,
    });
    expect(moveCellFocus({ soundIndex: 3, step: 20 }, 'end', bounds)).toEqual({
      soundIndex: 3, step: 47,
    });
  });
});
