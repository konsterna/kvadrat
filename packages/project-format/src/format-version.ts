import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';

declare const formatVersionBrand: unique symbol;

/**
 * The project format version this build writes and the newest it reads.
 *
 * The binary and JSON formats share one version number so that a project
 * means the same thing in both. Raising it requires a tested migration
 * or an explicit, documented rejection of older files.
 */
export const CURRENT_FORMAT_VERSION = 1;

/**
 * A project format version this build can read: a positive integer no
 * newer than {@link CURRENT_FORMAT_VERSION}. Construct it only through
 * {@link parseFormatVersion}.
 */
export type FormatVersion = number & { readonly [formatVersionBrand]: 'FormatVersion' };

/**
 * Why a format version cannot be read. A too-new file reports both
 * versions so the message can tell the user to update Kvadrat.
 */
export type FormatVersionError =
  | { readonly kind: 'format-version-invalid'; readonly value: number }
  | {
      readonly kind: 'format-version-too-new';
      readonly found: number;
      readonly supported: number;
    };

/**
 * Type predicate that carries the brand without a type assertion.
 *
 * @param value - A candidate format version.
 * @returns Whether the value is a readable format version.
 */
const isFormatVersion = (value: number): value is FormatVersion =>
  Number.isInteger(value) && value >= 1 && value <= CURRENT_FORMAT_VERSION;

/**
 * Parses the version field of an untrusted project file.
 *
 * @param value - The version as read from the file.
 * @returns The readable version, or the exact reason it cannot be read.
 */
export const parseFormatVersion = (
  value: number,
): Either<FormatVersionError, FormatVersion> => {
  if (!Number.isInteger(value) || value < 1) {
    return E.left({ kind: 'format-version-invalid', value });
  }
  return isFormatVersion(value)
    ? E.right(value)
    : E.left({ kind: 'format-version-too-new', found: value, supported: CURRENT_FORMAT_VERSION });
};
