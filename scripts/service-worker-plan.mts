import { createHash } from 'node:crypto';

/**
 * What a static export precaches, decided purely (ADR 0037): the
 * shell whole under one cache name, the acoustic samples under
 * another, each name a digest of exactly the files it holds.
 *
 * Two caches because the two halves change at different rates and
 * cost different amounts. The shell - the document, the hashed
 * framework chunks, the unhashed worklet, the demo songs, the
 * manifest, and the icons - is one release, and its parts are only
 * correct together: a new page speaking to a cached worklet from an
 * earlier release is the protocol mismatch `docs/deployment.md`
 * warns about, so the shell is versioned whole and replaced whole.
 * The samples are some 3.3 MiB of committed audio that a release
 * ordinarily does not touch; naming their cache by their own digest
 * means an ordinary update neither downloads them again nor deletes
 * them, and a replaced sample still renames the cache, because the
 * digest is of the bytes and not of the names alone.
 *
 * The version is a digest, never a clock or a counter: the same
 * export plans the same caches on any machine, a rebuild that
 * changed nothing a visitor can fetch asks nobody to reload, and no
 * release step has to remember to bump a number. The honest limit is
 * the framework's own build identifier, which stands in a directory
 * name under `_next/`; where a rebuild renames that directory, the
 * export genuinely differs and the shell cache is renamed with it.
 *
 * URLs stand relative to the export root, as the worklet, demo, and
 * sample fetches already do, so the worker resolves them against its
 * own scope rather than assuming the origin root. That does not make
 * a subpath deployment work - the framework's assets are absolute,
 * as `docs/deployment.md` states - it only keeps this layer from
 * being a second reason it does not.
 */

/**
 * One file of the finished export: its path relative to the export
 * root, in forward slashes, and a digest of its bytes.
 */
export type ExportedFile = {
  readonly path: string;
  readonly digest: string;
};

/**
 * The plan, or the refusal naming what an export is missing. An
 * export without its document, manifest, worklet, demos, or samples
 * must fail the build by name rather than ship an offline page that
 * opens and cannot play.
 */
export type ServiceWorkerPlan =
  | {
      readonly kind: 'planned';
      readonly shellCache: string;
      readonly sampleCache: string;
      readonly shellUrls: readonly string[];
      readonly sampleUrls: readonly string[];
    }
  | { readonly kind: 'refused'; readonly missing: readonly string[] };

/**
 * The files no export may lack, by name, beside the two directories
 * judged by their prefix below. The demo and sample names themselves
 * stand in `prepare-web.mts`, which refuses a missing one before
 * Next.js starts; stating them a third time here would buy a list to
 * keep in step, not a check.
 */
const REQUIRED_FILES: readonly string[] = [
  'index.html',
  'manifest.webmanifest',
  'worklet/kvadrat-worklet.js',
];

/**
 * The directories that must hold something: an offline page without a
 * demo to open on or a kit to sound is a build defect, not a page.
 */
const REQUIRED_DIRECTORIES: readonly string[] = ['demos/', 'samples/'];

/**
 * One cache name: what it holds, and sixteen hex digits of the digest
 * of every path and byte digest in it, sorted, so the order a
 * directory was walked in decides nothing and a rename counts as
 * surely as a changed byte.
 */
const cacheName = (what: string, files: readonly ExportedFile[]): string =>
  `kvadrat-${what}-${createHash('sha256')
    .update(files.map((file) => `${file.path}\n${file.digest}`).join('\n'))
    .digest('hex')
    .slice(0, 16)}`;

/**
 * The precache plan for one finished export. The service worker
 * itself is never precached - the browser owns its update check, and
 * a cached copy could only be a stale one - and everything else the
 * export holds is, the 404 page and the framework's text payloads
 * included: the whole directory is some 1.4 MB beside the samples,
 * and a list of exceptions would be a list of guesses about what the
 * framework fetches.
 */
export const planServiceWorker = (exported: readonly ExportedFile[]): ServiceWorkerPlan => {
  const files = exported
    .filter((file) => file.path !== 'sw.js')
    .toSorted((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const missing = [
    ...REQUIRED_FILES.filter((path) => !files.some((file) => file.path === path)),
    ...REQUIRED_DIRECTORIES.filter(
      (prefix) => !files.some((file) => file.path.startsWith(prefix)),
    ),
  ];
  if (missing.length > 0) {
    return { kind: 'refused', missing };
  }
  const samples = files.filter((file) => file.path.startsWith('samples/'));
  const shell = files.filter((file) => !file.path.startsWith('samples/'));
  return {
    kind: 'planned',
    shellCache: cacheName('shell', shell),
    sampleCache: cacheName('samples', samples),
    shellUrls: shell.map((file) => file.path),
    sampleUrls: samples.map((file) => file.path),
  };
};
