import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';

import type { FormatVersion } from './format-version.ts';
import { formatVersionText, isFormatCompatible } from './format-version.ts';

/**
 * The JSON composition format's own version, in Semantic Versioning
 * `x.y` form (ADR 0049). It is stated in every JSON song as the
 * required string field `formatVersion`, and it versions the JSON
 * format only. The binary format carries its own independent `x.y`
 * version: the two evolve on separate timelines and their numbers
 * need not match (binary 0.1, JSON 0.2 at this writing); only the
 * compatibility rule is shared (`format-version.ts`).
 *
 * The compatibility rule, stated once and enforced here:
 *
 * - Same major, major at least 1: compatible, any minor. A `1.y`
 *   reader opens every `1.z` document.
 * - Major 0: compatibility between minors is **not guaranteed**.
 *   Until 1.0, a differing minor under major 0 may break, so no
 *   guarantee is made either way; this build refuses such documents
 *   with the distinct `json-format-version-not-guaranteed` error
 *   rather than guessing. Only the same minor is read.
 * - Different majors (either side of 1 included): incompatible,
 *   refused with `json-format-version-incompatible`.
 *
 * The format before this field existed stated an integer `version`;
 * that was format **0.1** in this numbering. This build writes and
 * reads **0.2**: the expressiveness change of ADR 0048 (fraction
 * durations, drum velocity suffixes) under a 0 major, where a minor
 * bump may break, so 0.1 documents are refused as not guaranteed
 * rather than silently read. The migration note in `docs/json-format.md`
 * states how an author moves a 0.1 document forward.
 */

/** One JSON format version: a major and a minor, both stated. */
export type JsonFormatVersion = FormatVersion;

/** The JSON format version this build writes and reads. */
export const JSON_FORMAT_VERSION: JsonFormatVersion = { major: 0, minor: 2 };

/** A version as its `x.y` text. */
export const jsonFormatVersionText = (version: JsonFormatVersion): string =>
  formatVersionText(version);

/** The version text this build writes: `"0.2"`. */
export const JSON_FORMAT_VERSION_TEXT: string = jsonFormatVersionText(JSON_FORMAT_VERSION);

/**
 * Why a stated JSON format version cannot be read: it is not an
 * `x.y` string at all, it is a different major (incompatible), it is
 * a differing minor under major 0 (compatibility not guaranteed
 * until 1.0), or the document states the pre-semver integer
 * `version` field (the legacy 0.1 shape), named so the author gets
 * the migration, not a missing-field error.
 */
export type JsonFormatVersionError =
  | { readonly kind: 'json-format-version-invalid'; readonly value: string }
  | {
      readonly kind: 'json-format-version-incompatible';
      readonly found: string;
      readonly supported: string;
    }
  | {
      readonly kind: 'json-format-version-not-guaranteed';
      readonly found: string;
      readonly supported: string;
    }
  | { readonly kind: 'json-format-version-legacy'; readonly found: number };

/**
 * Whether a reader at one version may open a document at another:
 * the shared rule of `format-version.ts`.
 */
export const isJsonFormatCompatible = (
  reader: JsonFormatVersion,
  found: JsonFormatVersion,
): boolean => isFormatCompatible(reader, found);

/**
 * One version component as written: ASCII digits, no leading zero
 * unless the component is exactly `0`, at most six digits so the
 * number parse is bounded. Structural decomposition, not a pattern.
 */
const componentOf = (text: string): number | undefined => {
  if (text.length === 0 || text.length > 6) {
    return undefined;
  }
  if (text.length > 1 && text.startsWith('0')) {
    return undefined;
  }
  return Array.from(text).every((character) => '0123456789'.includes(character))
    ? Number(text)
    : undefined;
};

/**
 * A stated `formatVersion` value parsed structurally, absent when
 * the value is not an `x.y` string of two bounded components.
 */
export const jsonFormatVersionOf = (value: unknown): JsonFormatVersion | undefined => {
  if (typeof value !== 'string') {
    return undefined;
  }
  const parts = value.split('.');
  if (parts.length !== 2) {
    return undefined;
  }
  const major = parts[0] === undefined ? undefined : componentOf(parts[0]);
  const minor = parts[1] === undefined ? undefined : componentOf(parts[1]);
  return major === undefined || minor === undefined ? undefined : { major, minor };
};

/**
 * A stated `formatVersion` value that is not an `x.y` string, as the
 * text the invalid-version error carries: a string states itself, a
 * scalar states itself as its digits or its literal, an absent value
 * states nothing, and a composite — an array, an object, or a value
 * that is not JSON at all — is named by its JSON kind, the terms
 * `song-errors.ts` reports wrong types in. Never Object's default
 * stringification: "[object Object]" tells the author nothing about
 * what they wrote.
 */
const statedValueOf = (value: unknown): string => {
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  if (value === null) {
    return 'null';
  }
  if (value === undefined) {
    return '';
  }
  return Array.isArray(value) ? 'an array' : 'an object';
};

/**
 * Judges a stated `formatVersion` value against this build: parsed,
 * then the compatibility rule, with incompatible and not-guaranteed
 * kept distinct because they tell the author different things.
 *
 * @param value - The raw `formatVersion` field of an untrusted document.
 * @returns The stated version when this build reads it, or the reason.
 */
export const parseJsonFormatVersion = (
  value: unknown,
): Either<JsonFormatVersionError, JsonFormatVersion> => {
  const found = jsonFormatVersionOf(value);
  if (found === undefined) {
    return E.left({
      kind: 'json-format-version-invalid',
      value: statedValueOf(value),
    });
  }
  if (isJsonFormatCompatible(JSON_FORMAT_VERSION, found)) {
    return E.right(found);
  }
  return E.left(
    found.major === JSON_FORMAT_VERSION.major
      ? {
          kind: 'json-format-version-not-guaranteed' as const,
          found: jsonFormatVersionText(found),
          supported: JSON_FORMAT_VERSION_TEXT,
        }
      : {
          kind: 'json-format-version-incompatible' as const,
          found: jsonFormatVersionText(found),
          supported: JSON_FORMAT_VERSION_TEXT,
        },
  );
};
