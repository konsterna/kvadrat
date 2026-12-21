import * as fc from 'fast-check';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import type { FollowWindow } from '../src/state/playhead-follow';
import { followPagePixels } from '../src/state/playhead-follow';

/**
 * A window a real scroller could stand in: a viewport of 240 to 1600
 * pixels, a sticky header of at most 200 (so the music area is never
 * empty), content from exactly fitting to 5000 pixels past the
 * viewport, the scroll anywhere a browser would leave it, and the
 * playhead anywhere in the music, header included in its coordinate.
 * It cannot produce a header swallowing the viewport, a scroll past
 * the end, or a playhead outside the content; those stand as examples.
 */
const anyWindow: fc.Arbitrary<FollowWindow> = fc
  .record({
    viewportPixels: fc.integer({ min: 240, max: 1600 }),
    stickyPixels: fc.integer({ min: 0, max: 200 }),
    pastViewport: fc.integer({ min: 0, max: 5000 }),
    scrollShare: fc.double({ min: 0, max: 1, noNaN: true }),
    playheadShare: fc.double({ min: 0, max: 1, noNaN: true }),
  })
  .map(({ viewportPixels, stickyPixels, pastViewport, scrollShare, playheadShare }) => {
    const contentPixels = viewportPixels + pastViewport;
    return {
      playheadPixels: stickyPixels + playheadShare * (contentPixels - stickyPixels),
      scrollPixels: scrollShare * pastViewport,
      viewportPixels,
      stickyPixels,
      contentPixels,
    };
  });

/** A wide desktop timeline: 800 pixels of music past a 200 pixel header. */
const wide = (standing: Partial<FollowWindow>): FollowWindow => ({
  playheadPixels: 500,
  scrollPixels: 0,
  viewportPixels: 1000,
  stickyPixels: 200,
  contentPixels: 5000,
  ...standing,
});

/** The target a move states, or NaN where no move stands, for close readings. */
const targetOf = (window: FollowWindow): number => {
  const target = followPagePixels(window);
  return O.isSome(target) ? target.value : Number.NaN;
};

describe('playhead follow, a page at a time', () => {
  it('leaves the page alone while the playhead is comfortably visible', () => {
    expect(followPagePixels(wide({}))).toEqual(O.none);
    // At the very edge of the sticky header is visible, not under it.
    expect(followPagePixels(wide({ playheadPixels: 200 }))).toEqual(O.none);
    // One pixel short of the trigger: the right edge less the 64 pixel margin.
    expect(followPagePixels(wide({ playheadPixels: 935 }))).toEqual(O.none);
    expect(followPagePixels(wide({ scrollPixels: 2000, playheadPixels: 2600 }))).toEqual(
      O.none,
    );
  });

  it('flips the page at the trigger, landing the playhead with lead-in context', () => {
    // Trigger 936; the playhead lands 12% of the 800 music pixels in: 936 - 200 - 96.
    expect(targetOf(wide({ playheadPixels: 936 }))).toBeCloseTo(640, 9);
    expect(targetOf(wide({ playheadPixels: 3000 }))).toBeCloseTo(2704, 9);
    // Play from far away is the same reading: one page, not a chase.
    expect(targetOf(wide({ scrollPixels: 4000, playheadPixels: 300 }))).toBeCloseTo(4, 9);
  });

  it('follows a loop wrap and a seek back to the left of the music area', () => {
    // Wrapped to the song start: the lead-in would go before zero, so zero.
    expect(targetOf(wide({ scrollPixels: 3000, playheadPixels: 200 }))).toBe(0);
    expect(targetOf(wide({ scrollPixels: 2000, playheadPixels: 400 }))).toBeCloseTo(104, 9);
    // Under the header by a pixel at scroll zero has nowhere better to go.
    expect(followPagePixels(wide({ playheadPixels: 199 }))).toEqual(O.none);
  });

  it('clamps at the end of the song and never oscillates there', () => {
    const ending = { contentPixels: 2500, playheadPixels: 2400 };
    expect(targetOf(wide({ ...ending, scrollPixels: 1000 }))).toBe(1500);
    // Already at the furthest scroll, playhead past the trigger and all: no move.
    expect(followPagePixels(wide({ ...ending, scrollPixels: 1500 }))).toEqual(O.none);
    expect(
      followPagePixels(wide({ contentPixels: 2500, playheadPixels: 2500, scrollPixels: 1500 })),
    ).toEqual(O.none);
    // Half a pixel of travel left is not a page flip.
    expect(followPagePixels(wide({ ...ending, scrollPixels: 1499.5 }))).toEqual(O.none);
  });

  it('scales the margin down for a phone, header and all', () => {
    // 360 viewport, 120 header, 240 of music: the margin is 15% of the
    // music (36), not the desktop 64, so the trigger stands at 324 and
    // most of the page is still music the eye has not reached.
    /** That phone, the playhead where stated. */
    const phone = (playheadPixels: number): FollowWindow => ({
      playheadPixels,
      scrollPixels: 0,
      viewportPixels: 360,
      stickyPixels: 120,
      contentPixels: 3000,
    });
    expect(followPagePixels(phone(323))).toEqual(O.none);
    expect(targetOf(phone(324))).toBeCloseTo(324 - 120 - 28.8, 9);
    // Narrower still: 40 pixels of music flip rather than never resting.
    const sliver: FollowWindow = {
      playheadPixels: 194,
      scrollPixels: 0,
      viewportPixels: 200,
      stickyPixels: 160,
      contentPixels: 3000,
    };
    expect(targetOf(sliver)).toBeCloseTo(29.2, 9);
    expect(followPagePixels({ ...sliver, scrollPixels: targetOf(sliver) })).toEqual(O.none);
  });

  it('moves nothing where there is nowhere to move', () => {
    expect(followPagePixels(wide({ contentPixels: 1000, playheadPixels: 999 }))).toEqual(
      O.none,
    );
    expect(followPagePixels(wide({ contentPixels: 900, playheadPixels: 899 }))).toEqual(O.none);
    expect(followPagePixels(wide({ viewportPixels: 200 }))).toEqual(O.none);
    expect(followPagePixels(wide({ viewportPixels: 199 }))).toEqual(O.none);
    expect(followPagePixels(wide({ viewportPixels: 0, stickyPixels: 0 }))).toEqual(O.none);
  });

  it('reads a non-finite measurement as no move, whichever field tore', () => {
    expect(followPagePixels(wide({ playheadPixels: Number.NaN }))).toEqual(O.none);
    expect(followPagePixels(wide({ scrollPixels: Number.NaN }))).toEqual(O.none);
    expect(followPagePixels(wide({ viewportPixels: Number.POSITIVE_INFINITY }))).toEqual(
      O.none,
    );
    expect(followPagePixels(wide({ stickyPixels: Number.NaN }))).toEqual(O.none);
    expect(followPagePixels(wide({ contentPixels: Number.POSITIVE_INFINITY }))).toEqual(
      O.none,
    );
  });

  it(
    'lands every move in range, the playhead visible, and then rests',
    async () => {
      await fc.assert(
        fc.property(anyWindow, (window) => {
          const target = followPagePixels(window);
          if (O.isSome(target)) {
            const furthest = Math.max(0, window.contentPixels - window.viewportPixels);
            expect(target.value).toBeGreaterThanOrEqual(0);
            expect(target.value).toBeLessThanOrEqual(furthest);
            expect(Math.abs(target.value - window.scrollPixels)).toBeGreaterThanOrEqual(1);
            // The playhead stands in the music area of the page it asked for.
            expect(window.playheadPixels).toBeGreaterThanOrEqual(
              target.value + window.stickyPixels,
            );
            expect(window.playheadPixels).toBeLessThanOrEqual(
              target.value + window.viewportPixels,
            );
            // And the same standing asked again asks for nothing: no chase,
            // no oscillation at either end.
            expect(followPagePixels({ ...window, scrollPixels: target.value })).toEqual(O.none);
          }
        }),
        { seed: 20261221, numRuns: 500 },
      );
    },
    30_000,
  );

  it(
    'never moves for a playhead in the first four fifths of the music area',
    async () => {
      await fc.assert(
        fc.property(
          anyWindow,
          fc.double({ min: 0, max: 0.8, noNaN: true }),
          (window, share) => {
            const music = window.viewportPixels - window.stickyPixels;
            const standing = {
              ...window,
              playheadPixels: window.scrollPixels + window.stickyPixels + share * music,
            };
            expect(followPagePixels(standing)).toEqual(O.none);
          },
        ),
        { seed: 20261222, numRuns: 500 },
      );
    },
    30_000,
  );
});
