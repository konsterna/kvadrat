import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { APP_VERSION } from '../../apps/web/src/state/version.ts';
import { CLI_VERSION } from '../../packages/cli/src/cli.ts';

/**
 * One release version, stated everywhere a person can read it.
 *
 * There is no single module every surface can import without a
 * boundary paying for it: the root `package.json` would need JSON
 * imports the NodeNext CLI and the static web build do not share,
 * and a version constant in the domain would put a release fact in
 * the pure model, which knows songs, not releases. So each shell
 * states its own constant beside the surface that shows it, every
 * `package.json` states the workspace version, and this test is the
 * one place that holds them together: a release that moves one and
 * forgets another fails here, by file name, rather than shipping a
 * page and a CLI that disagree about what they are.
 */

/** The repository root, two levels over this file. */
const ROOT = join(import.meta.dirname, '..', '..');

/** A manifest's version, or absent where the text states none. */
const versionOf = (text: string): string | undefined => {
  const parsed: unknown = JSON.parse(text);
  return typeof parsed === 'object' &&
    parsed !== null &&
    'version' in parsed &&
    typeof parsed.version === 'string'
    ? parsed.version
    : undefined;
};

/**
 * Every manifest in the workspace: the root, and each package and
 * application found where it stands, so a package added later joins
 * this check without this file being remembered.
 */
const manifests = (): readonly string[] =>
  [
    'package.json',
    ...['packages', 'apps'].flatMap((folder) =>
      readdirSync(join(ROOT, folder), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => join(folder, entry.name, 'package.json'))
        .filter((manifest) => existsSync(join(ROOT, manifest))),
    ),
  ].sort();

describe('the release version', () => {
  it('stands at 0.1.0 in every manifest, the page, and the CLI alike', () => {
    const found = manifests();
    // The root and the five workspaces standing now; a scan that
    // quietly found nothing would pass everything below.
    expect(found.length).toBeGreaterThanOrEqual(6);
    expect(
      found.map((manifest) => [manifest, versionOf(readFileSync(join(ROOT, manifest), 'utf8'))]),
    ).toEqual(found.map((manifest) => [manifest, '0.1.0']));
    expect(APP_VERSION).toBe('0.1.0');
    expect(CLI_VERSION).toBe('0.1.0');
  });
});
