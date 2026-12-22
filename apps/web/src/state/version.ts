import manifest from '../../../../package.json' with { type: 'json' };

/**
 * The release this page is, shown in Credits so a report can name it.
 *
 * Read from the root `package.json`, the one place the release
 * version is stated, never restated: a constant here, or a version in
 * this application's own manifest, is one more place a release can
 * forget. `scripts/tests/version.test.mts` holds the page and the
 * CLI to the root version and every other manifest to a meaningless
 * `0.0.0`, so the page, the CLI, and the tag cannot disagree.
 */
export const APP_VERSION: string = manifest.version;

/** The characters a commit hash is stated in, lowercase. */
const HASH_CHARACTERS = '0123456789abcdef';

/** How many characters of a hash name a build: the short hash. */
const SHORT_HASH_LENGTH = 7;

/**
 * Whether every character of a text is a hash character, read one
 * at a time so no character of an uncontrolled value is ever spread
 * or split into pieces it did not state.
 *
 * @param text - The text being read.
 * @param index - The character being read.
 * @returns True where every character from there on is a hash character.
 */
const isHashText = (text: string, index: number): boolean =>
  index >= text.length ||
  (HASH_CHARACTERS.includes(text.charAt(index)) && isHashText(text, index + 1));

/**
 * A build revision stated as a short hash, or `dev` where the build
 * stated none. The build may state a full hash or a short one, in
 * either case, with space a shell left around it; anything else -
 * absent, too short to name a commit, or not a hash at all - is a
 * build that cannot name its commit, and `dev` says exactly that
 * rather than dressing a guess as a revision.
 *
 * @param raw - The revision the build environment stated, if any.
 * @returns The short hash, or `dev`.
 */
export const shortRevisionOf = (raw: string | undefined): string => {
  const cleaned = (raw ?? '').trim().toLowerCase();
  return cleaned.length >= SHORT_HASH_LENGTH && isHashText(cleaned, 0)
    ? cleaned.slice(0, SHORT_HASH_LENGTH)
    : 'dev';
};

/**
 * The revision this page was built from, as a short hash or `dev`.
 *
 * The build states it in `NEXT_PUBLIC_KVADRAT_REVISION`: CI sets it
 * from the commit being built, and the Next configuration falls back
 * to the checkout's own `.git` where one stands (see
 * `docs/ci.md`). A build with neither - an exported tree, a fork's
 * plain build - states `dev`, honestly.
 */
export const APP_REVISION: string = shortRevisionOf(
  process.env['NEXT_PUBLIC_KVADRAT_REVISION'],
);

/**
 * The build stamp the header states: the release version with the
 * revision beside it, so a screenshot or a report names the exact
 * build, not only the release it belongs to.
 *
 * @param version - The release version.
 * @param revision - The short hash, or `dev`.
 * @returns The stamp, as one line of text.
 */
export const buildStampOf = (version: string, revision: string): string =>
  `${version} (${revision})`;

/** This build's stamp, stated whole in the header. */
export const APP_BUILD_STAMP: string = buildStampOf(APP_VERSION, APP_REVISION);
