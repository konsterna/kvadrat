import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { APP_VERSION } from '../../apps/web/src/state/version.ts';
import { CLI_VERSION } from '../../packages/cli/src/cli.ts';

/**
 * One release version, stated in one place: the root manifest.
 *
 * The root `package.json` is the only manifest whose version means
 * the release. The page and the CLI both read that manifest by JSON
 * import, never their own, so a bump edits one file. Every other
 * workspace manifest states `0.0.0`, a version that means nothing:
 * the packages are private and are never released separately, and a
 * second meaningful version is a second place a release can forget.
 * This test holds that shape: the shells agree with the root, and no
 * other manifest states a version but the meaningless one. The
 * version itself is never written here, so a bump does not edit this
 * test.
 */

/** The repository root, two levels over this file. */
const ROOT = join(import.meta.dirname, '..', '..');

/** The version a manifest states when its version means nothing. */
const MEANINGLESS_VERSION = '0.0.0';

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
  it('is stated only in the root manifest, and the page and the CLI read it there', () => {
    const found = manifests();
    // The root and the five workspaces standing now; a scan that
    // quietly found nothing would pass everything below.
    expect(found.length).toBeGreaterThanOrEqual(6);
    const root = versionOf(readFileSync(join(ROOT, 'package.json'), 'utf8'));
    const parts = root?.split('.') ?? [];
    expect(parts).toHaveLength(3);
    expect(parts.every((part) => Number.isInteger(Number(part)) && part !== '')).toBe(true);
    const others = found.filter((manifest) => manifest !== 'package.json');
    expect(
      others.map((manifest) => [manifest, versionOf(readFileSync(join(ROOT, manifest), 'utf8'))]),
    ).toEqual(others.map((manifest) => [manifest, MEANINGLESS_VERSION]));
    expect(APP_VERSION).toBe(root);
    expect(CLI_VERSION).toBe(root);
  });
});
