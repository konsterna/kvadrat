import * as E from 'fp-ts/lib/Either.js';
import { describe, expect, it } from 'vitest';

import {
  JSON_FORMAT_VERSION,
  parseJsonFormatVersion,
} from '../src/json-format-version.ts';

describe('parseJsonFormatVersion', () => {
  it('accepts the current JSON format version', () => {
    expect(JSON_FORMAT_VERSION).toEqual({ major: 0, minor: 2 });
    expect(parseJsonFormatVersion('0.2')).toEqual(E.right({ major: 0, minor: 2 }));
  });

  it('refuses a differing minor under major 0 as not guaranteed, not incompatible', () => {
    expect(parseJsonFormatVersion('0.1')).toEqual(
      E.left({ kind: 'json-format-version-not-guaranteed', found: '0.1', supported: '0.2' }),
    );
    expect(parseJsonFormatVersion('0.3')).toEqual(
      E.left({ kind: 'json-format-version-not-guaranteed', found: '0.3', supported: '0.2' }),
    );
  });

  it('refuses a different major as incompatible', () => {
    expect(parseJsonFormatVersion('1.0')).toEqual(
      E.left({ kind: 'json-format-version-incompatible', found: '1.0', supported: '0.2' }),
    );
    expect(parseJsonFormatVersion('2.3')).toEqual(
      E.left({ kind: 'json-format-version-incompatible', found: '2.3', supported: '0.2' }),
    );
  });

  it('refuses what is not an x.y string', () => {
    ['2', '1.2.3', '01.2', '0.02', 'a.b', '', '0,2'].forEach((value) => {
      expect(parseJsonFormatVersion(value)).toEqual(
        E.left({ kind: 'json-format-version-invalid', value }),
      );
    });
    expect(parseJsonFormatVersion(2)).toEqual(
      E.left({ kind: 'json-format-version-invalid', value: '2' }),
    );
    expect(parseJsonFormatVersion(undefined)).toEqual(
      E.left({ kind: 'json-format-version-invalid', value: '' }),
    );
  });

  it('states a non-string scalar as itself and names a composite by its JSON kind', () => {
    expect(parseJsonFormatVersion(2.5)).toEqual(
      E.left({ kind: 'json-format-version-invalid', value: '2.5' }),
    );
    expect(parseJsonFormatVersion(true)).toEqual(
      E.left({ kind: 'json-format-version-invalid', value: 'true' }),
    );
    expect(parseJsonFormatVersion(null)).toEqual(
      E.left({ kind: 'json-format-version-invalid', value: 'null' }),
    );
    expect(parseJsonFormatVersion({ major: 0, minor: 2 })).toEqual(
      E.left({ kind: 'json-format-version-invalid', value: 'an object' }),
    );
    expect(parseJsonFormatVersion(['0.2'])).toEqual(
      E.left({ kind: 'json-format-version-invalid', value: 'an array' }),
    );
  });
});
