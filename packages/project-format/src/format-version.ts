/**
 * Format versions (ADR 0049): Semantic Versioning in `x.y` form,
 * and one compatibility rule for both formats. The two formats'
 * versions are **independent**: the binary format and the JSON
 * format each carry their own `x.y`, evolve on their own timelines,
 * and their numbers need not match — at this writing the binary
 * format is 0.1 and the JSON format is 0.2, and neither number says
 * anything about the other. What they share is only the rule that
 * judges a stated version.
 *
 * - Same major, major at least 1: compatible, any minor. A `1.y`
 *   reader opens every `1.z` document.
 * - Major 0: compatibility between minors is **not guaranteed**.
 *   Until 1.0, a differing minor under major 0 may break, so no
 *   guarantee is made either way; a reader accepts only its own
 *   minor and refuses the rest as not guaranteed, which is a
 *   distinct refusal from incompatible.
 * - Different majors: incompatible.
 *
 * In 0.x this is deliberately all the number says. Whether a given
 * 0.x change broke compatibility is stated in that release's notes
 * (the release-notes skill's Format compatibility section), not
 * derivable from the version number alone; that is accepted and
 * intentional, and it is why the not-guaranteed refusal exists.
 */

/** One format version: a major and a minor, both stated. */
export type FormatVersion = {
  readonly major: number;
  readonly minor: number;
};

/** A version as its `x.y` text. */
export const formatVersionText = (version: FormatVersion): string =>
  `${String(version.major)}.${String(version.minor)}`;

/**
 * Whether a reader at one version may open a document at another,
 * by the rule in this module's header: same major at least 1 always,
 * major 0 only the same minor, different majors never.
 */
export const isFormatCompatible = (reader: FormatVersion, found: FormatVersion): boolean =>
  reader.major === found.major && (reader.major >= 1 || reader.minor === found.minor);

/**
 * The binary format version this build writes and reads: **0.1**,
 * the first semver-stated binary format. Its content is the integer
 * version 1 format unchanged; what changed is the header's version
 * statement (two u16 fields, major and minor, with the semver flag
 * set) and the rule that judges it. Pre-semver files — integer
 * version 1, flag unset — are refused as legacy: before 1.0 nothing
 * is guaranteed, and the migration is to re-export the project from
 * a build that writes 0.1, as `docs/binary-format.md` states.
 */
export const BINARY_FORMAT_VERSION: FormatVersion = { major: 0, minor: 1 };

/** The binary version text this build writes: `"0.1"`. */
export const BINARY_FORMAT_VERSION_TEXT: string = formatVersionText(BINARY_FORMAT_VERSION);
