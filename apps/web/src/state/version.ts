/**
 * The release this page is, shown in Credits so a report can name it.
 *
 * Stated here rather than imported from a manifest: the root
 * `package.json` would need a JSON import the static build and the
 * NodeNext CLI do not share, and the domain knows songs, not
 * releases. `scripts/tests/version.test.mts` holds this constant,
 * the CLI's, and every workspace manifest to the one version, so a
 * release that moves one and forgets another fails the suite.
 */
export const APP_VERSION = '0.1.0';
