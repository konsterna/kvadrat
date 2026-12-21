import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

import { planServiceWorker } from './service-worker-plan.mts';

/**
 * Writes the service worker into the finished static export, after
 * Next.js (ADR 0037), where `scripts/prepare-web.mts` stands before
 * it. The order is the whole reason this is a second script: what the
 * worker precaches is the export itself, hashed chunk names and all,
 * and none of that exists until the build has run. A worker prepared
 * beforehand could only guess its own release, or discover it at run
 * time from a manifest fetched beside it - one more unhashed file to
 * disagree with the page.
 *
 * The judgment is pure in `service-worker-plan.mts` and tested there;
 * this shell walks the directory, digests the bytes, refuses an export
 * missing what an offline page needs, and bundles
 * `apps/web/src/pwa/service-worker.ts` with the plan stated into it as
 * constants, through the esbuild the worklet already bought
 * (ADR 0017). The output is `apps/web/out/sw.js`, beside the document
 * it serves, so its scope is the export root and a plain static host
 * needs no header, rewrite, or setting for it - only HTTPS, which the
 * AudioWorklet already required.
 *
 * Development runs none of this: `next dev` serves no export, the
 * registration stands down outside production, and a worker cached
 * over a dev server is the classic way to debug yesterday's page.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'apps', 'web', 'out');

if (!existsSync(outDir)) {
  throw new Error(
    'emit-service-worker: apps/web/out does not stand - the worker is written over a finished export, so build the page first',
  );
}

/**
 * Every file under a directory, absolute, the walk stated recursively
 * because the export is a handful of directories and a glob dependency
 * for it would be bought for one call.
 */
const filesUnder = (directory: string): readonly string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? filesUnder(join(directory, entry.name)) : [join(directory, entry.name)],
  );

const exported = filesUnder(outDir).map((file) => ({
  path: relative(outDir, file).split(sep).join('/'),
  digest: createHash('sha256').update(readFileSync(file)).digest('hex'),
}));

const plan = planServiceWorker(exported);
if (plan.kind === 'refused') {
  throw new Error(
    `emit-service-worker: the export is missing ${plan.missing.join(', ')} - an offline page that opens and cannot play is a build defect, not a deployment`,
  );
}

await build({
  entryPoints: [join(root, 'apps', 'web', 'src', 'pwa', 'service-worker.ts')],
  outfile: join(outDir, 'sw.js'),
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  minify: true,
  sourcemap: false,
  logLevel: 'warning',
  define: {
    KVADRAT_SHELL_CACHE: JSON.stringify(plan.shellCache),
    KVADRAT_SAMPLE_CACHE: JSON.stringify(plan.sampleCache),
    KVADRAT_SHELL_URLS: JSON.stringify(plan.shellUrls),
    KVADRAT_SAMPLE_URLS: JSON.stringify(plan.sampleUrls),
  },
});

process.stdout.write(
  `emit-service-worker: ${plan.shellCache} (${String(plan.shellUrls.length)} files), ${plan.sampleCache} (${String(plan.sampleUrls.length)} samples)\n`,
);
