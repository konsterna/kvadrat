import * as E from 'fp-ts/lib/Either.js';
import { describe, expect, it } from 'vitest';

import { CURRENT_FORMAT_VERSION, parseFormatVersion } from '../src/format-version.ts';

describe('parseFormatVersion', () => {
  it('accepts the current format version', () => {
    expect(parseFormatVersion(CURRENT_FORMAT_VERSION)).toEqual(
      E.right(CURRENT_FORMAT_VERSION),
    );
  });

  it('rejects a newer version with both versions in the error', () => {
    expect(parseFormatVersion(CURRENT_FORMAT_VERSION + 1)).toEqual(
      E.left({
        kind: 'format-version-too-new',
        found: CURRENT_FORMAT_VERSION + 1,
        supported: CURRENT_FORMAT_VERSION,
      }),
    );
  });

  it('rejects zero, negative, and non-integer versions', () => {
    expect(parseFormatVersion(0)).toEqual(E.left({ kind: 'format-version-invalid', value: 0 }));
    expect(parseFormatVersion(-2)).toEqual(
      E.left({ kind: 'format-version-invalid', value: -2 }),
    );
    expect(parseFormatVersion(1.5)).toEqual(
      E.left({ kind: 'format-version-invalid', value: 1.5 }),
    );
  });
});
