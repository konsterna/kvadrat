import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

/**
 * Prepares what the static page fetches, before Next.js starts
 * (ADR 0017): the AudioWorklet bundled from the same pure core the
 * tests run, because the Next.js build copies a worklet as raw
 * TypeScript, and the acoustic samples and example song copied from
 * their one committed home into `apps/web/public`, generated and
 * git-ignored, so no megabyte stands in git twice and no copy can
 * drift. A missing source fails the build by name: a checkout
 * without the sample binaries cannot build the page, plainly, rather
 * than shipping one whose kit is quietly absent.
 *
 * The sample names are stated here rather than imported from the
 * core, because this script runs under Node's own type stripping and
 * the packages import each other by the `.js` specifier Node does not
 * rewrite; the CLI's runner states that hook for the CLI, and buying
 * it again to read twelve names is the wrong trade. The cost is real
 * and named: a renamed sound must be renamed here too, and the build
 * refusing the missing file is what catches it.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = join(root, 'apps', 'web', 'public');

const SOUNDS = [
  'kick',
  'snare',
  'clap',
  'rim',
  'hat',
  'open-hat',
  'tom-high',
  'tom-mid',
  'tom-low',
  'crash',
  'ride',
  'shaker',
] as const;

/** One generated file: where it stands committed, where the page fetches it. */
type Copy = { readonly from: string; readonly to: string };

const COPIES: readonly Copy[] = [
  ...SOUNDS.map((sound) => ({
    from: join(root, 'packages', 'audio-core', 'assets', 'acoustic-kit', `${sound}.wav`),
    to: join(publicDir, 'samples', 'acoustic-kit', `${sound}.wav`),
  })),
  {
    from: join(root, 'packages', 'project-format', 'fixtures', 'json', 'valid', 'neon-commute.json'),
    to: join(publicDir, 'example', 'neon-commute.json'),
  },
];

const missing = COPIES.filter((copy) => !existsSync(copy.from));
if (missing.length > 0) {
  throw new Error(
    `prepare-web: missing ${missing.map((copy) => copy.from).join(', ')} - the sample binaries are committed by the maintainer, and the page does not build without them`,
  );
}
COPIES.forEach((copy) => {
  mkdirSync(dirname(copy.to), { recursive: true });
  copyFileSync(copy.from, copy.to);
});
mkdirSync(join(publicDir, 'worklet'), { recursive: true });
await build({
  entryPoints: [join(root, 'apps', 'web', 'src', 'audio', 'worklet.ts')],
  outfile: join(publicDir, 'worklet', 'kvadrat-worklet.js'),
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  minify: true,
  sourcemap: false,
  logLevel: 'warning',
});
