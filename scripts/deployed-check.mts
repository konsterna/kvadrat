/**
 * Whether a deployed page is the release about to be tagged, decided
 * purely over fetched answers. `check-deployed.mts` is the shell that
 * fetches; the rule it serves stands in `docs/releasing.md`: a release
 * is cut only from a commit already deployed and verified live.
 *
 * The version is looked for in the scripts the service worker
 * precaches, because the page reads it from its manifest at build
 * time and the static build keeps the string in a chunk. That proves
 * the live bundle carries the version; that Credits shows it, the
 * demo plays, and the console is clean stays a real browser's work,
 * stated in the checklist beside this check, never replaced by it.
 */

/** One fetched answer: its status, and its body as text. */
export type Fetched = {
  readonly status: number;
  readonly body: string;
};

/**
 * Every script path a service worker names, once each. The worker
 * states its precache as quoted relative paths; splitting on the
 * quote and keeping what ends in `.js` reads that shape without a
 * pattern, and a chunk renamed by a rebuild is found by its own
 * worker rather than guessed.
 */
export const scriptPathsOf = (worker: string): readonly string[] => [
  ...new Set(
    worker
      .split('"')
      .filter((part) => part.endsWith('.js') && !part.includes(' ') && !part.includes(':')),
  ),
];

/**
 * What is wrong with a deployment, by name, or nothing. The document,
 * the manifest, and the worker must each stand at 200 - a missing
 * manifest or worker is a partial upload, not a release - and some
 * precached script must carry the exact version string, quoted, so
 * an older bundle still live fails here rather than after a tag that
 * immutability will not move.
 */
export const deployedProblems = (live: {
  readonly version: string;
  readonly document: Fetched;
  readonly manifest: Fetched;
  readonly worker: Fetched;
  readonly scripts: readonly Fetched[];
}): readonly string[] => [
  ...(
    [
      ['the document', live.document],
      ['manifest.webmanifest', live.manifest],
      ['sw.js', live.worker],
    ] as const
  )
    .filter(([, answer]) => answer.status !== 200)
    .map(([what, answer]) => `${what} answered ${String(answer.status)}, not 200`),
  ...(live.scripts.some(
    (script) => script.status === 200 && script.body.includes(`"${live.version}"`),
  )
    ? []
    : [
        `no precached script carries version ${live.version} - the live page is not the release being tagged`,
      ]),
];
