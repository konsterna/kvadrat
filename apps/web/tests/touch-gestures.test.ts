import { describe, expect, it } from 'vitest';

import {
  anchoredScrollPixels,
  longPressStanding,
  pinchSteps,
  pointDistance,
  pointMidpoint,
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
