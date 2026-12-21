/**
 * The service worker: one release, whole, offline (ADR 0037).
 *
 * Bundled by esbuild after the static export stands, because what it
 * precaches is that export - the hashed chunk names exist nowhere
 * earlier - with the plan `scripts/service-worker-plan.mts` decided
 * stated into it as constants. No dependency, no runtime route table:
 * a request is for a file of this release, a sample, a navigation, or
 * none of those, and each answer is stated below.
 *
 * A release is pinned, not chased. The document and every file beside
 * it come from this worker's own shell cache, never from a network
 * that may already hold the next release, because the worklet, the
 * demos, and the document keep their names across releases: a
 * network-first document over a cache-first worklet is a new page
 * speaking to an old engine, the mismatch `docs/deployment.md` names,
 * and no ordering of revalidation removes it while names are unhashed.
 * So an update installs whole beside the standing release, waits, and
 * takes over only when the page says so - the reload a person pressed
 * - or when every tab has closed and the browser activates it itself.
 * The cost is real: a tab left open and a prompt declined keep the old
 * release, working, until either gives way. That is the trade, chosen
 * over a page that updates under a song.
 *
 * Nothing here touches browser storage. The autosave and the settings
 * stand in localStorage under the origin, outside every cache this
 * file names, and deleting an old cache cannot reach them.
 */

/** This release's shell cache, named by the digest of what it holds. */
declare const KVADRAT_SHELL_CACHE: string;
/** The samples' cache, named by their own digest, kept across releases. */
declare const KVADRAT_SAMPLE_CACHE: string;
/** Every file of the export beside the samples, relative to its root. */
declare const KVADRAT_SHELL_URLS: readonly string[];
/** The acoustic samples, relative to the export root. */
declare const KVADRAT_SAMPLE_URLS: readonly string[];

/**
 * An event the browser holds the worker open for.
 */
type Extendable = {
  readonly waitUntil: (work: Promise<unknown>) => void;
};

/**
 * A fetch the worker may answer, or leave to the network by saying
 * nothing.
 */
type Fetching = Extendable & {
  readonly request: Request;
  readonly respondWith: (answer: Promise<Response>) => void;
};

/**
 * The service worker global scope, as far as this file touches it.
 * TypeScript's DOM library states the page side - the registration a
 * page holds - and not the worker side, and the worker library
 * contradicts the DOM library the rest of the app stands on, so the
 * seam is declared here, narrowly, as the AudioWorklet's was in
 * ADR 0017: the events, the caches, the scope, and the two verbs of
 * an update. Nothing wider is claimed.
 */
type Scope = {
  readonly addEventListener: {
    (kind: 'install' | 'activate', handle: (event: Extendable) => void): void;
    (kind: 'fetch', handle: (event: Fetching) => void): void;
    (kind: 'message', handle: (event: { readonly data: unknown }) => void): void;
  };
  readonly caches: CacheStorage;
  readonly clients: { readonly claim: () => Promise<void> };
  readonly location: { readonly origin: string };
  readonly registration: { readonly scope: string };
  readonly skipWaiting: () => Promise<void>;
};

/**
 * The scope, read from the global the platform handed over and judged
 * by the members this file needs standing there. A bundle run anywhere
 * else - a test, a page - finds no scope and does nothing, rather than
 * throwing at a global it assumed.
 */
const isScope = (value: unknown): value is Scope =>
  typeof value === 'object' &&
  value !== null &&
  'addEventListener' in value &&
  'caches' in value &&
  'clients' in value &&
  'registration' in value &&
  'skipWaiting' in value;

/** The scope where one stands, and nothing where none does. */
const scopeOf = (value: unknown): Scope | undefined => (isScope(value) ? value : undefined);

/**
 * The file a request names, relative to the export root, or nothing
 * where the request stands outside the scope. The query is dropped on
 * purpose: the framework asks for the favicon with its digest in the
 * query, and the file is the file either way.
 */
const relativePath = (scope: Scope, url: URL): string | undefined => {
  const root = new URL(scope.registration.scope).pathname;
  return url.pathname.startsWith(root) ? url.pathname.slice(root.length) : undefined;
};

/**
 * One precached file, or the network where the cache does not hold it.
 * A miss means the browser evicted part of a cache under storage
 * pressure; the network answer is returned and not stored, because
 * what the network holds today may be a later release, and writing it
 * into this release's shell would make the mismatch permanent instead
 * of momentary.
 */
const shellFile = async (scope: Scope, path: string, request: Request): Promise<Response> => {
  const cache = await scope.caches.open(KVADRAT_SHELL_CACHE);
  return (await cache.match(path)) ?? fetch(request);
};

/**
 * One sample: the cache first, and a network answer kept, because the
 * samples are fetched whole by name, a later sample under the same
 * name is still that drum, and an offline kit with a hole in it is
 * worse than either. Only a whole, successful answer is kept.
 */
const sampleFile = async (scope: Scope, path: string, request: Request): Promise<Response> => {
  const cache = await scope.caches.open(KVADRAT_SAMPLE_CACHE);
  const kept = await cache.match(path);
  if (kept !== undefined) {
    return kept;
  }
  const answer = await fetch(request);
  if (answer.ok) {
    await cache.put(path, answer.clone());
  }
  return answer;
};

/**
 * A navigation to somewhere this release is not: the host's answer
 * while there is a host, and the export's own 404 page offline, rather
 * than the instrument opened at an address that never held it.
 */
const elsewhere = async (scope: Scope, request: Request): Promise<Response> => {
  try {
    return await fetch(request);
  } catch {
    const cache = await scope.caches.open(KVADRAT_SHELL_CACHE);
    return (await cache.match('404.html')) ?? Response.error();
  }
};

/**
 * Installing: the shell whole and mandatory, so a release that cannot
 * be precached entire never activates and the standing one keeps
 * serving; then the samples this cache does not already hold, each on
 * its own, because some 3.3 MiB of audio over a poor connection must
 * not refuse an update, and a sample missed here is kept on first use
 * instead. No `skipWaiting`: waiting is the design.
 */
const install = async (scope: Scope): Promise<void> => {
  const shell = await scope.caches.open(KVADRAT_SHELL_CACHE);
  await shell.addAll([...KVADRAT_SHELL_URLS]);
  const samples = await scope.caches.open(KVADRAT_SAMPLE_CACHE);
  await Promise.allSettled(
    KVADRAT_SAMPLE_URLS.map(async (path) =>
      (await samples.match(path)) === undefined ? samples.add(path) : undefined,
    ),
  );
};

/**
 * Activating: every Kvadrat cache that is not this release's shell or
 * the standing samples goes, and the open pages come under this
 * worker. Claiming is safe here precisely because activation waited:
 * a first install claims the page that just fetched this same release,
 * and an update activates only on the reload a person pressed or with
 * no tab standing.
 */
const activate = async (scope: Scope): Promise<void> => {
  const standing = new Set([KVADRAT_SHELL_CACHE, KVADRAT_SAMPLE_CACHE]);
  const names = await scope.caches.keys();
  await Promise.all(
    names
      .filter((name) => name.startsWith('kvadrat-') && !standing.has(name))
      .map(async (name) => scope.caches.delete(name)),
  );
  await scope.clients.claim();
};

/**
 * Answering a fetch, or leaving it alone. Only a same-origin GET for a
 * file of this release, a sample, or a navigation is answered here;
 * a range request, another origin, and anything the export does not
 * hold go to the network untouched, so this worker can never invent a
 * file or hide a host's refusal.
 */
const answer = (scope: Scope, event: Fetching): void => {
  const { request } = event;
  const url = new URL(request.url);
  const path =
    request.method === 'GET' && url.origin === scope.location.origin && !request.headers.has('range')
      ? relativePath(scope, url)
      : undefined;
  if (path === undefined) {
    return;
  }
  if (request.mode === 'navigate') {
    event.respondWith(
      path === '' || path === 'index.html'
        ? shellFile(scope, 'index.html', request)
        : elsewhere(scope, request),
    );
  } else if (KVADRAT_SAMPLE_URLS.includes(path)) {
    event.respondWith(sampleFile(scope, path, request));
  } else if (KVADRAT_SHELL_URLS.includes(path)) {
    event.respondWith(shellFile(scope, path, request));
  }
};

const scope = scopeOf(globalThis);
if (scope !== undefined) {
  scope.addEventListener('install', (event) => {
    event.waitUntil(install(scope));
  });
  scope.addEventListener('activate', (event) => {
    event.waitUntil(activate(scope));
  });
  scope.addEventListener('fetch', (event) => {
    answer(scope, event);
  });
  scope.addEventListener('message', (event) => {
    if (
      typeof event.data === 'object' &&
      event.data !== null &&
      'kind' in event.data &&
      event.data.kind === 'skip-waiting'
    ) {
      void scope.skipWaiting();
    }
  });
}
