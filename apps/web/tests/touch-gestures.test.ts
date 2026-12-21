import { describe, expect, it } from 'vitest';

import type { TapPress } from '../src/state/touch-gestures';
import {
  anchoredScrollPixels,
  longPressStanding,
  pinchSteps,
  pointDistance,
  pointMidpoint,
  tapClick,
  tapPressStep,
  wheelZoomSteps,
} from '../src/state/touch-gestures';

describe('a long press', () => {
  const origin = { xPixels: 100, yPixels: 200 };

  it('stands only after the hold, still where it landed', () => {
    expect(longPressStanding(origin, origin, 549)).toBe('waiting');
    expect(longPressStanding(origin, origin, 550)).toBe('standing');
    expect(longPressStanding(origin, { xPixels: 106, yPixels: 206 }, 900)).toBe('standing');
  });

  it('is a scroll or a drag the moment it travels, however long it held', () => {
    expect(longPressStanding(origin, { xPixels: 111, yPixels: 200 }, 900)).toBe('travelled');
    expect(longPressStanding(origin, { xPixels: 100, yPixels: 189 }, 100)).toBe('travelled');
  });
});

describe('a pinch over discrete zoom levels', () => {
  it('steps where the ratio crosses half a level, levels doubling', () => {
    expect(pinchSteps(100, 100)).toBe(0);
    expect(pinchSteps(100, 140)).toBe(0);
    expect(pinchSteps(100, 142)).toBe(1);
    expect(pinchSteps(100, 200)).toBe(1);
    expect(pinchSteps(100, 300)).toBe(2);
    expect(pinchSteps(100, 70)).toBe(-1);
    expect(pinchSteps(100, 25)).toBe(-2);
  });

  it('states nothing for a pinch with no span to read', () => {
    expect(pinchSteps(0, 100)).toBe(0);
    expect(pinchSteps(100, 0)).toBe(0);
    expect(pinchSteps(-5, 100)).toBe(0);
  });

  it('measures two fingers and the ground between them', () => {
    expect(pointDistance({ xPixels: 0, yPixels: 0 }, { xPixels: 3, yPixels: 4 })).toBe(5);
    expect(pointMidpoint({ xPixels: 10, yPixels: 20 }, { xPixels: 30, yPixels: 60 })).toEqual({
      xPixels: 20,
      yPixels: 40,
    });
  });
});

describe('the scroll a zoom leaves', () => {
  it('keeps the music under the anchor under the anchor', () => {
    // Scrolled 200, the anchor 300 into the window, a 200-pixel
    // header that does not zoom: the music at the anchor stands 300
    // pixels into the music, 600 after a doubling, so the scroll
    // that keeps it there is 200 + 600 - 300.
    expect(
      anchoredScrollPixels({
        scrollPixels: 200,
        anchorPixels: 300,
        fixedPixels: 200,
        ratio: 2,
      }),
    ).toBe(500);
    expect(
      anchoredScrollPixels({
        scrollPixels: 500,
        anchorPixels: 300,
        fixedPixels: 200,
        ratio: 0.5,
      }),
    ).toBe(200);
  });

  it('never scrolls before the start, and a ratio of one moves nothing', () => {
    expect(
      anchoredScrollPixels({ scrollPixels: 0, anchorPixels: 400, fixedPixels: 0, ratio: 0.25 }),
    ).toBe(0);
    expect(
      anchoredScrollPixels({ scrollPixels: 123, anchorPixels: 45, fixedPixels: 10, ratio: 1 }),
    ).toBe(123);
  });
});

describe('a modified wheel', () => {
  it('gathers a trackpad pinch into whole levels, keeping the rest', () => {
    expect(wheelZoomSteps(0, -30)).toEqual({ steps: 0, rest: -30 });
    expect(wheelZoomSteps(-30, -30)).toEqual({ steps: 1, rest: -10 });
    expect(wheelZoomSteps(0, 120)).toEqual({ steps: -2, rest: 20 });
    expect(wheelZoomSteps(0, 0)).toEqual({ steps: 0, rest: 0 });
  });
});

describe('a tap, answered on the release and never on the landing', () => {
  /** One client point on the row the presses stand on. */
  const at = (xPixels: number, yPixels = 200) => ({ xPixels, yPixels });
  /** A finger landing on a subject. */
  const down = (pointerId: number, xPixels: number, subject = 'block:a') =>
    ({ kind: 'down', pointerId, point: at(xPixels), subject }) as const;
  const idle: TapPress = { kind: 'idle' };
  /** One whole press read through the machine, event by event. */
  const press = (
    events: readonly Parameters<typeof tapPressStep>[1][],
  ): TapPress => events.reduce<TapPress>((standing, event) => tapPressStep(standing, event, 1000), idle);

  it('acts only where the finger let go still, on the subject it landed on', () => {
    const standing = press([
      down(1, 100),
      { kind: 'move', pointerId: 1, point: at(105, 204) },
      { kind: 'up', pointerId: 1, point: at(106, 204) },
    ]);
    expect(tapClick(standing, 'block:a', 1010, 'pointer').outcome).toBe('act');
    expect(tapClick(standing, 'block:b', 1010, 'pointer').outcome).toBe('refuse');
  });

  it('refuses a press that travelled, however the click arrives', () => {
    const swiped = press([
      down(1, 100),
      { kind: 'move', pointerId: 1, point: at(160) },
      { kind: 'up', pointerId: 1, point: at(160) },
    ]);
    expect(tapClick(swiped, 'block:a', 1010, 'pointer').outcome).toBe('refuse');
    // A release far from the landing is the same swipe, moves or none.
    const jumped = press([down(1, 100), { kind: 'up', pointerId: 1, point: at(111) }]);
    expect(tapClick(jumped, 'block:a', 1010, 'pointer').outcome).toBe('refuse');
    // Travelling back does not buy the tap back.
    const returned = press([
      down(1, 100),
      { kind: 'move', pointerId: 1, point: at(160) },
      { kind: 'move', pointerId: 1, point: at(100) },
      { kind: 'up', pointerId: 1, point: at(100) },
    ]);
    expect(tapClick(returned, 'block:a', 1010, 'pointer').outcome).toBe('refuse');
  });

  it('refuses a pinch: the second finger spends the press whole', () => {
    const pinched = press([
      down(1, 100),
      down(2, 220, 'row:3'),
      { kind: 'move', pointerId: 2, point: at(280) },
      { kind: 'up', pointerId: 1, point: at(100) },
      { kind: 'up', pointerId: 2, point: at(280) },
    ]);
    expect(tapClick(pinched, 'block:a', 1010, 'pointer').outcome).toBe('refuse');
    expect(tapClick(pinched, 'row:3', 1010, 'pointer').outcome).toBe('refuse');
    // A finger still standing states no click either.
    const holding = press([down(1, 100), down(2, 220), { kind: 'up', pointerId: 1, point: at(100) }]);
    expect(tapClick(holding, 'block:a', 1010, 'pointer').outcome).toBe('refuse');
  });

  it('refuses a cancelled press: a scroll taken, or a long press menu standing', () => {
    const cancelled = press([down(1, 100), { kind: 'cancel', pointerId: 1, point: at(100) }]);
    expect(tapClick(cancelled, 'block:a', 1010, 'pointer').outcome).toBe('refuse');
  });

  it('leaves the mouse and the keyboard whole', () => {
    // No touch stood: the click is the pointer's own, as it always was.
    expect(tapClick(idle, 'block:a', 1010, 'pointer').outcome).toBe('act');
    // A keyboard click acts whatever a finger left standing.
    const refused = press([down(1, 100), { kind: 'cancel', pointerId: 1, point: at(100) }]);
    expect(tapClick(refused, 'block:a', 1010, 'keyboard').outcome).toBe('act');
    // A verdict no click ever collected goes stale rather than
    // eating a later press.
    expect(tapClick(refused, 'block:a', 5000, 'pointer').outcome).toBe('act');
    // And a collected verdict is spent, never answered twice.
    const tapped = press([down(1, 100), { kind: 'up', pointerId: 1, point: at(100) }]);
    const first = tapClick(tapped, 'block:a', 1010, 'pointer');
    expect(first.outcome).toBe('act');
    expect(first.standing).toEqual({ kind: 'idle' });
  });

  it('starts clean on the next landing, whatever the last press left', () => {
    const refused = press([down(1, 100), { kind: 'cancel', pointerId: 1, point: at(100) }]);
    const again = tapPressStep(
      tapPressStep(refused, down(2, 300, 'row:1'), 1200),
      { kind: 'up', pointerId: 2, point: at(300) },
      1250,
    );
    expect(tapClick(again, 'row:1', 1260, 'pointer').outcome).toBe('act');
  });
});
