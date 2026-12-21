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
 * over a page that updates under a song. One narrow exception stands
 * in the addendum: a standing shell whose document was kept as a
 * redirected response serves no page at all, so there is no page to
 * offer the reload to, and an install that finds one takes over
 * unasked rather than wait beside a door that does not open.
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
 * One answer restated as a response of this worker's own, over a
 * stated body: the same status and headers, and no redirect it may
 * have arrived through, because a response stated by hand arrived
 * through none.
 *
 * A clean-URL host - Cloudflare Pages is one - never serves an
 * `.html` name itself. `index.html` answers 308 to the root,
 * `404.html` to `404`, and a fetch follows, so what arrives is the
 * file whole under a response the platform marks redirected. Kept
 * as it stands, that mark is fatal in exactly one place: a
 * navigation asks with redirect mode manual, and a browser refuses
 * a redirected response from a worker to such a request. The first
 * visit, before any worker stood, opened; every reload under the
 * worker failed whole, which is the defect ADR 0037's addendum
 * records. Plain hosting serves the names directly and redirects
 * nothing, so the names stay the export's own - precaching the
 * clean addresses instead would trade one host for the other - and
 * the redirect, where a host states one, is taken off here.
 *
 * `content-encoding` and `content-length` go with it. The body a
 * fetch hands over is already decoded, while those two headers
 * described the wire - a gzip length over plain bytes - and a
 * response restated by hand must not carry a description of bytes
 * it does not hold. A status that holds no body (204, 205, 304)
 * is restated with none, because the constructor refuses one, and
 * an opaque answer (status 0, which no same-origin fetch here can
 * produce) is left to `withoutRedirect` below, which stands it
 * untouched rather than guess at it, as it stands an answer that
 * arrived directly, stream and all.
 */
const restated = (answer: Response, body: BodyInit | null): Response => {
  const headers = new Headers(answer.headers);
  headers.delete('content-encoding');
  headers.delete('content-length');
  return new Response([204, 205, 304].includes(answer.status) ? null : body, {
    status: answer.status,
    statusText: answer.statusText,
    headers,
  });
};

/** One answer with any redirect taken off it, or as it stands where none does. */
const withoutRedirect = (answer: Response): Response =>
  !answer.redirected || answer.status === 0 ? answer : restated(answer, answer.body);

/**
 * One precached file, or the network where the cache does not hold it.
 * A miss means the browser evicted part of a cache under storage
 * pressure; the network answer is returned and not stored, because
 * what the network holds today may be a later release, and writing it
 * into this release's shell would make the mismatch permanent instead
 * of momentary. The kept copy is stated without its redirect again
 * here, though install already took it off: a cache written by an
 * earlier worker under this same name - the digest is of the export,
 * and the worker is not in it - must not be able to break a
 * navigation either. The network answer stands untouched, because a
 * navigation's own request states redirect mode manual, and a
 * redirect the host answers it with is the browser's to follow, not
 * this worker's to flatten.
 */
const shellFile = async (scope: Scope, path: string, request: Request): Promise<Response> => {
  const cache = await scope.caches.open(KVADRAT_SHELL_CACHE);
  const kept = await cache.match(path);
  return kept === undefined ? fetch(request) : withoutRedirect(kept);
};

/**
 * One sample: the cache first, and a network answer kept, because the
 * samples are fetched whole by name, a later sample under the same
 * name is still that drum, and an offline kit with a hole in it is
 * worse than either. Only a whole, successful answer is kept, and
 * kept without any redirect it arrived through, as the shell is; the
 * network answer itself goes back untouched.
 */
const sampleFile = async (scope: Scope, path: string, request: Request): Promise<Response> => {
  const cache = await scope.caches.open(KVADRAT_SAMPLE_CACHE);
  const kept = await cache.match(path);
  if (kept !== undefined) {
    return withoutRedirect(kept);
  }
  const answer = await fetch(request);
  if (answer.ok) {
    await cache.put(path, withoutRedirect(answer.clone()));
  }
  return answer;
};

/**
 * A navigation to somewhere this release is not: the host's answer
 * while there is a host, and the export's own 404 page offline, rather
 * than the instrument opened at an address that never held it. The
 * host's answer stands untouched - a navigation's redirect is the
 * browser's to follow - and the kept 404 is stated without the
 * redirect a clean-URL host precached it through, or the offline
 * refusal would itself be refused.
 */
const elsewhere = async (scope: Scope, request: Request): Promise<Response> => {
  try {
    return await fetch(request);
  } catch {
    const cache = await scope.caches.open(KVADRAT_SHELL_CACHE);
    const kept = await cache.match('404.html');
    return kept === undefined ? Response.error() : withoutRedirect(kept);
  }
};

/**
 * Whether another shell cache stands whose document was kept
 * redirected: the broken standing release of ADR 0037's addendum.
 *
 * Only another cache is judged. This release's own was just written
 * clean, and where a rebuild changed the worker alone its name is
 * the standing shell's name too - the digest is of the export - so
 * that install has already repaired the standing shell in place and
 * waiting is right again. A shell whose document is missing is not
 * this defect either: the standing worker falls to the network for
 * it and the page opens. Activation deletes every other Kvadrat
 * cache, so a shell beside this one is the standing release or one
 * left waiting; which of the two the platform does not say here, and
 * a redirected document in either is a release no navigation can
 * open.
 */
const brokenShellStands = async (scope: Scope): Promise<boolean> => {
  const names = await scope.caches.keys();
  const documents = await Promise.all(
    names
      .filter((name) => name.startsWith('kvadrat-shell-') && name !== KVADRAT_SHELL_CACHE)
      .map(async (name) => (await scope.caches.open(name)).match('index.html')),
  );
  return documents.some((kept) => kept?.redirected === true);
};

/**
 * Installing: the shell whole and mandatory, so a release that cannot
 * be precached entire never activates and the standing one keeps
 * serving; then the samples this cache does not already hold, each on
 * its own, because some 3.3 MiB of audio over a poor connection must
 * not refuse an update, and a sample missed here is kept on first use
 * instead.
 *
 * The shell is fetched by hand rather than by `addAll`, for the one
 * thing `addAll` cannot do: take a clean-URL host's redirect off an
 * answer before it is kept. Its terms stand otherwise. Every file is
 * fetched first, past the HTTP cache's word alone as `addAll` asks
 * (`no-cache`: revalidate, never a stale copy of an unhashed name),
 * and any answer that is not a success refuses the install whole,
 * by name, before one file is written; a write that then fails still
 * refuses the install, and a partly written cache under a name no
 * worker activated serves nobody. Each body is read whole as it
 * arrives, some 1.4 MB across the shell, and not left standing as a
 * stream: an unread body holds its connection, a browser opens a
 * handful of connections to an HTTP/1.1 host, and thirty-five files
 * fetched before one is written would wait on connections their own
 * first answers were holding - an install that never finishes on
 * plain hosting, however well it stood on a multiplexed one. The
 * smoke run, on Node's HTTP/1.1 server, is where that stood up.
 *
 * No `skipWaiting`, with the addendum's one exception. Waiting is the
 * design while the standing release can open a page to offer the
 * reload in. A standing shell whose document was kept redirected
 * opens nothing: the navigation fails, no banner can stand, and
 * waiting would leave the visitor at a failed page until every tab
 * closed and luck held. So an install that finds that shell, its own
 * precache already whole, takes over unasked. Nothing is interrupted
 * by it, because nothing could load; the autosave stands in storage
 * no cache reaches, and the next reload opens this release.
 */
const install = async (scope: Scope): Promise<void> => {
  const fetched = await Promise.all(
    KVADRAT_SHELL_URLS.map(async (path) => {
      const answer = await fetch(path, { cache: 'no-cache' });
      return { path, answer, kept: restated(answer, await answer.arrayBuffer()) };
    }),
  );
  const refused = fetched.filter(({ answer }) => !answer.ok);
  if (refused.length > 0) {
    throw new Error(
      `precaching the shell refused whole: ${refused
        .map(({ path, answer }) => `${path} (${String(answer.status)})`)
        .join(', ')}`,
    );
  }
  const shell = await scope.caches.open(KVADRAT_SHELL_CACHE);
  await Promise.all(
    fetched.map(async ({ path, kept }) => shell.put(path, kept)),
  );
  const samples = await scope.caches.open(KVADRAT_SAMPLE_CACHE);
  await Promise.allSettled(
    KVADRAT_SAMPLE_URLS.map(async (path) => {
      if ((await samples.match(path)) !== undefined) {
        return;
      }
      const answer = await fetch(path, { cache: 'no-cache' });
      if (answer.ok) {
        await samples.put(path, withoutRedirect(answer));
      }
    }),
  );
  if (await brokenShellStands(scope)) {
    await scope.skipWaiting();
  }
};

/**
 * Activating: every Kvadrat cache that is not this release's shell or
 * the standing samples goes, and the open pages come under this
 * worker. Claiming is safe here precisely because activation waited:
 * a first install claims the page that just fetched this same release,
 * an update activates on the reload a person pressed or with no tab
 * standing, and the addendum's exception activates over a shell that
 * could open no page to claim in the first place.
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
