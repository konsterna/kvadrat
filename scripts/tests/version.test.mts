import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { APP_VERSION } from '../../apps/web/src/state/version.ts';
import { CLI_VERSION } from '../../packages/cli/src/cli.ts';

/**
 * One release version, stated everywhere a person can read it.
 *
 * No shell restates it: the page reads `apps/web/package.json` and
 * the CLI reads `packages/cli/package.json`, each by a JSON import
 * with its type stated, which Node, the test runner, and the static
 * build all accept - and the build keeps the version string alone,
 * not the manifest (checked in the export when this landed). What
 * remains to hold together is the manifests themselves, so this
 * test holds every workspace manifest, the page, and the CLI to
 * the root version: a release that moves one and forgets another
 * fails here, by file name. The version itself is never written
 * here, so a bump does not edit this test.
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
  it('stands at the root version in every manifest, the page, and the CLI alike', () => {
    const found = manifests();
    // The root and the five workspaces standing now; a scan that
    // quietly found nothing would pass everything below.
    expect(found.length).toBeGreaterThanOrEqual(6);
    const root = versionOf(readFileSync(join(ROOT, 'package.json'), 'utf8'));
    const parts = root?.split('.') ?? [];
    expect(parts).toHaveLength(3);
    expect(parts.every((part) => Number.isInteger(Number(part)) && part !== '')).toBe(true);
    expect(
      found.map((manifest) => [manifest, versionOf(readFileSync(join(ROOT, manifest), 'utf8'))]),
    ).toEqual(found.map((manifest) => [manifest, root]));
    expect(APP_VERSION).toBe(root);
    expect(CLI_VERSION).toBe(root);
  });
});
