import manifest from '../../package.json' with { type: 'json' };

/**
 * The release this page is, shown in Credits so a report can name it.
 *
 * Read from this application's own `package.json`, never restated:
 * a constant here is one more place a release can forget.
 * `scripts/tests/version.test.mts` holds every workspace manifest
 * to the one version, so the page, the CLI, and the tag cannot
 * disagree.
 */
export const APP_VERSION: string = manifest.version;
