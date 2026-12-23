import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

import { PWA_ICONS, pwaIconPng } from './pwa-icons.mts';

/**
 * Prepares what the static page fetches, before Next.js starts
 * (ADR 0017): the AudioWorklet bundled from the same pure core the
 * tests run, because the Next.js build copies a worklet as raw
 * TypeScript, and the acoustic samples, demo songs, and social
 * preview image copied from their one committed home into
 * `apps/web/public`, generated and git-ignored, so no megabyte
 * stands in git twice and no copy can drift. The preview image's
 * home is `docs/assets/`, where the repository card and the README
 * read it; the copy here is the one the page's Open Graph metadata
 * names, at the origin root beside the document. A missing source fails the build by name: a checkout
 * without the sample binaries cannot build the page, plainly, rather
 * than shipping one whose kit is quietly absent.
 *
 * The sample names are stated here rather than imported from the
 * core, because this script runs under Node's own type stripping and
 * the packages import each other by the `.js` specifier Node does not
 * rewrite; the CLI's runner states that hook for the CLI, and buying
 * it again to read twelve names is the wrong trade. The demo files
 * are stated here for the same reason, beside the catalog in
 * `apps/web/src/state/demos.ts` that the tests hold against the
 * `demos/` directory. The cost is real and named: a renamed sound
 * or demo must be renamed here too, and the build refusing the
 * missing file by name is what catches it.
 *
 * The install icons are drawn here too (ADR 0037), from the one
 * geometry in `pwa-icons.mts` that the committed SVG is held to, so
 * no PNG binary stands in git for a drawing the build reproduces
 * exactly. The service worker is the one generated file this script
 * does not write: it precaches the finished export, so
 * `emit-service-worker.mts` writes it after Next.js.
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
  ...['soda-pop-heart.json', 'square-heart.json'].map((fileName) => ({
    from: join(root, 'demos', fileName),
    to: join(publicDir, 'demos', fileName),
  })),
  {
    from: join(root, 'docs', 'assets', 'social-preview.png'),
    to: join(publicDir, 'social-preview.png'),
  },
];

const missing = COPIES.filter((copy) => !existsSync(copy.from));
if (missing.length > 0) {
  throw new Error(
    `prepare-web: missing ${missing.map((copy) => copy.from).join(', ')} - the sample binaries, the demo songs, and the social preview image are committed in the repository, and the page does not build without every one`,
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

mkdirSync(join(publicDir, 'icons'), { recursive: true });
PWA_ICONS.forEach((icon) => {
  writeFileSync(join(publicDir, 'icons', icon.fileName), pwaIconPng(icon.size, icon.framing));
});
