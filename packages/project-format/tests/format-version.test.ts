import { describe, expect, it } from 'vitest';

import {
  BINARY_FORMAT_VERSION,
  formatVersionText,
  isFormatCompatible,
} from '../src/format-version.ts';

describe('format version compatibility (ADR 0049)', () => {
  it('states the binary format version, independent of the JSON one', () => {
    expect(BINARY_FORMAT_VERSION).toEqual({ major: 0, minor: 1 });
    expect(formatVersionText(BINARY_FORMAT_VERSION)).toBe('0.1');
    expect(formatVersionText({ major: 1, minor: 12 })).toBe('1.12');
  });

  it('same major at least 1 is compatible at any minor', () => {
    expect(isFormatCompatible({ major: 1, minor: 2 }, { major: 1, minor: 5 })).toBe(true);
    expect(isFormatCompatible({ major: 1, minor: 5 }, { major: 1, minor: 2 })).toBe(true);
    expect(isFormatCompatible({ major: 2, minor: 0 }, { major: 2, minor: 9 })).toBe(true);
  });

  it('under major 0 only the same minor is compatible; the rest is not guaranteed', () => {
    expect(isFormatCompatible({ major: 0, minor: 2 }, { major: 0, minor: 2 })).toBe(true);
    expect(isFormatCompatible({ major: 0, minor: 2 }, { major: 0, minor: 1 })).toBe(false);
    expect(isFormatCompatible({ major: 0, minor: 2 }, { major: 0, minor: 3 })).toBe(false);
  });

  it('different majors are incompatible, on either side of 1', () => {
    expect(isFormatCompatible({ major: 1, minor: 0 }, { major: 2, minor: 0 })).toBe(false);
    expect(isFormatCompatible({ major: 0, minor: 2 }, { major: 1, minor: 0 })).toBe(false);
    expect(isFormatCompatible({ major: 1, minor: 0 }, { major: 0, minor: 9 })).toBe(false);
  });
});
