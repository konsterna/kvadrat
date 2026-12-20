import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { clampSample } from '../src/sample.ts';

describe('clampSample', () => {
  it('keeps samples already inside the range unchanged', async () => {
    await fc.assert(
      fc.property(fc.double({ min: -1, max: 1, noNaN: true }), (value) => {
        expect(clampSample(value)).toBe(value);
      }),
    );
  }, 30_000);

  it('clamps samples outside the range to the nearer bound', () => {
    expect(clampSample(2.5)).toBe(1);
    expect(clampSample(-2.5)).toBe(-1);
  });

  it('maps NaN to silence rather than poisoning the mix', () => {
    expect(clampSample(Number.NaN)).toBe(0);
  });
});
