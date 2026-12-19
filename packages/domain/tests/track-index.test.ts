import * as E from 'fp-ts/lib/Either.js';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { parseTrackIndex, TRACK_COUNT } from '../src/track-index.js';

describe('parseTrackIndex', () => {
  it('accepts every index of the eight tracks', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: TRACK_COUNT - 1 }), (value) => {
        expect(parseTrackIndex(value)).toEqual(E.right(value));
      }),
    );
  }, 30_000);

  it('rejects indices outside the eight tracks', () => {
    expect(parseTrackIndex(TRACK_COUNT)).toEqual(
      E.left({ kind: 'track-index-out-of-range', value: TRACK_COUNT }),
    );
    expect(parseTrackIndex(-1)).toEqual(
      E.left({ kind: 'track-index-out-of-range', value: -1 }),
    );
  });

  it('rejects non-integer input instead of rounding it', () => {
    expect(parseTrackIndex(1.5)).toEqual(
      E.left({ kind: 'track-index-not-an-integer', value: 1.5 }),
    );
    expect(parseTrackIndex(Number.NaN)).toEqual(
      E.left({ kind: 'track-index-not-an-integer', value: Number.NaN }),
    );
  });
});
