/**
 * The live check a release waits for, the shell: fetch the deployed
 * page, its manifest, its service worker, and the scripts that
 * worker precaches, and let `deployed-check.mts` judge them against
 * the version in the root manifest. The rule stands in
 * `docs/releasing.md`: no tag before this passes on the exact commit
 * being released, deployed.
 *
 * Usage: `pnpm check:deployed [url]`, the preview address by
 * default, the final domain the day it stands. A cache-busting query
 * rides on the document, manifest, and worker, because those names
 * are unhashed and a generous host cache must not answer for a
 * deployment that has not arrived; the chunks are content-hashed and
 * are fetched by their own names.
 */
import manifest from '../package.json' with { type: 'json' };
import { deployedProblems, scriptPathsOf, type Fetched } from './deployed-check.mts';

/** The deployed origin, stated once here and in the documents. */
const base = new URL(process.argv[2] ?? 'https://kvadrat-5fo.pages.dev');

/** One answer, or a named failure where the network itself refused. */
const fetched = async (url: URL): Promise<Fetched> => {
  const answer = await fetch(url, { redirect: 'follow' });
  return { status: answer.status, body: await answer.text() };
};

/** An unhashed file, asked past any cache between here and the host. */
const fresh = (path: string): URL =>
  new URL(`${path}?release-check=${manifest.version}`, base);

const [document, webManifest, worker] = await Promise.all([
  fetched(fresh('/')),
  fetched(fresh('/manifest.webmanifest')),
  fetched(fresh('/sw.js')),
]);
const scripts = await Promise.all(
  scriptPathsOf(worker.body).map((path) => fetched(new URL(path, base))),
);
const problems = deployedProblems({
  version: manifest.version,
  document,
  manifest: webManifest,
  worker,
  scripts,
});

if (problems.length > 0) {
  process.stderr.write(
    `Deployed check failed at ${base.href}:\n${problems.map((problem) => `- ${problem}`).join('\n')}\n`,
  );
  process.exitCode = 1;
} else {
  process.stdout.write(
    `Deployed check passed: ${base.href} carries Kvadrat ${manifest.version}, manifest and worker at 200.\n`,
  );
}
