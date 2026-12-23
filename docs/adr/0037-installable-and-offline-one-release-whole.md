# ADR 0037: Installable and offline - one release, whole, and never taken unasked

- Status: Accepted
- Date: 2026-12-21
- Extends: [ADR 0007](0007-static-first-electron-later-via-ports.md)
  (a static page first, plain hosting, no special headers),
  [ADR 0017](0017-audioworklet-shell-and-esbuild-prebundle.md) (the
  generated files beside the document, and the esbuild already
  bought), and [ADR 0036](0036-a-phone-window-not-parity.md) (the
  phone window this is worth installing on)

## Context

Kvadrat is already the shape an installable web application wants:
one static document, no server, no account, the song in files and in
browser storage, HTTPS required anyway because the AudioWorklet is.
What stands between it and a home-screen icon that opens on a train
with no signal is a manifest, icons, and a service worker. The first
two are files. The third is a decision about updates, and it is the
decision that can hurt someone.

The export is two kinds of name. The framework's chunks under
`_next/` are content-hashed: a name is a promise about bytes. The
document, `worklet/kvadrat-worklet.js`, the demo songs, and the
samples keep their names across releases, deliberately, because the
page fetches them relative to itself on plain hosting. So the
familiar recipe - a network-first document, cache-first assets -
is wrong here in a specific way: the day after a release, a returning
visitor gets the new document from the network and the old worklet
from the cache, and a new page speaks to an old engine over a protocol
the two were built together to share. `docs/deployment.md` already
names that mismatch as the caching risk of this project. Revalidating
the unhashed files narrows the window without closing it, and storing
what revalidation returns can write next release's worklet into this
release's cache, which makes an offline page mismatched permanently
instead of momentarily. Hashing the worklet and demo names would
close it at the root, at the cost of the relative, readable addresses
ADR 0017 chose and a build that renames files a fork may link to.

The other familiar recipe is a library. Workbox would bring routing,
strategies, expiration, and a build plugin for a page with one
document, some 35 shell files, and twelve samples - a dependency
under this repository's supply-chain rules, bought to state what fits
in one file a person can read whole. The framework's own PWA story is
the same trade in another coat. And a worker written before the build
cannot know its release: the hashed names exist only in the finished
export, so it would guess, or fetch a list beside itself at run time,
which is one more unhashed file to disagree with the page.

Two more forces. The samples are some 3.3 MiB of committed audio
against a shell of some 1.4 MB, they change almost never, and an
offline demo without them is a page that opens and refuses its kit by
name. Precaching them with the shell makes every release download
them again and lets a poor connection refuse an update over audio
that did not change; leaving them to first use means the first
offline visit may not have them. And an update that reloads the page
itself takes the undo history, the playhead, and whatever a person
was hearing, for a release they did not ask about. The song survives
- edits autosave as they are made, in localStorage, which no cache
can reach - but surviving is not the same as not being interrupted.

## Decision

A release is pinned, whole, and replaced only on a press or on a
closed window.

- **The manifest is a plain file**, `apps/web/public/manifest.webmanifest`,
  not a `manifest.ts` the framework renders. Nothing in it is
  computed; the export copies it beside the document, where the
  precache finds it by walking the directory; and a fork can read and
  edit the file its visitors fetch. Standalone display, the panel
  token as background and theme, music among its categories, and every
  address relative, as the worklet and demo fetches already are. The
  layout states it, the touch icon iOS takes instead, and the window:
  device width, scale one, `viewportFit: 'cover'` so the safe-area
  insets ADR 0036 pads by are the platform's numbers and not zero, no
  maximum scale and no refused pinch.
- **The icons are drawn, not committed as binaries.** One geometry in
  `scripts/pwa-icons.mts` - the favicon's offset squares on its
  32-unit grid, the square wave standing in the ink square, the design
  tokens as colors - writes the committed SVG a test holds to it whole
  and the PNG files `prepare-web.mts` generates beside the worklet:
  192 and 512, a maskable 512 framed at three quarters so a circular
  mask cuts background and never a corner, and the opaque 180 touch
  icon. A PNG is a signature, three chunks, and Node's zlib; no image
  dependency is bought for four rectangles and a polyline, and no
  binary stands in git for a drawing the build reproduces exactly.
- **The worker is written after the export.**
  `scripts/emit-service-worker.mts` walks `apps/web/out`, digests
  every file, asks the pure `scripts/service-worker-plan.mts` for the
  plan, and bundles `apps/web/src/pwa/service-worker.ts` with that
  plan stated in as constants, through the esbuild ADR 0017 already
  bought. An export missing its document, manifest, worklet, demos,
  or samples fails the build by name. Development runs none of it, and
  the registration stands down outside production: a worker cached
  over a dev server serves yesterday's page to today's debugging.
- **Two caches, each named by a digest of what it holds.**
  `kvadrat-shell-` and sixteen hex digits over every shell path and
  byte digest; `kvadrat-samples-` likewise over the samples alone.
  No clock, no counter, no release step that must remember a number:
  the same export plans the same caches anywhere, an ordinary release
  keeps the sample cache it already has, and a replaced sample renames
  it, because the digest is of bytes and not of names. Everything the
  export holds beside the samples and the worker itself is precached,
  the 404 page and the framework's text payloads included; a list of
  exceptions would be a list of guesses about what the framework
  fetches, for some 1.4 MB whole.
- **Installing is mandatory in the shell and best-effort in the
  audio.** The shell precaches entire or the release never activates
  and the standing one keeps serving. The samples this cache does not
  already hold are fetched each on its own, a failure refused to no
  one: 3.3 MiB over a poor connection must not refuse an update, and a
  sample missed at install is kept on first use. So the ordinary
  first visit does carry the kit - that is what offline means, and it
  is stated rather than hidden - and no later release carries it again
  while the audio stands.
- **Serving is the pinned release, and nothing else is invented.** A
  navigation to the root is this release's document; a file of the
  release and a sample are cache-first; a navigation elsewhere is the
  host's answer, and the export's own 404 offline. Another origin, a
  range request, a non-GET, and anything the export does not hold go
  to the network untouched. A shell miss - the browser evicting under
  storage pressure - is answered from the network and not stored,
  because what the network holds today may be a later release. A
  sample miss is stored: a drum by that name is that drum, and a kit
  with a hole in it is worse than either version of it.
- **Waiting is the design.** No `skipWaiting` at install. The page
  registers with the worker script fetched past the HTTP cache, asks
  after an update plainly, and when one stands installed beside a
  standing controller, offers it in one strip at the foot of the
  window: Reload, or Later. Reload posts the one message the worker
  answers, and reloads on the change of controller. Later leaves the
  standing release working until every tab closes, when the browser
  activates the waiting one itself. Activation deletes every Kvadrat
  cache that is not this shell or the standing samples, and claims the
  open pages - safe precisely because it waited.
- **Storage is not touched.** The autosave and the settings stand in
  localStorage under the origin, outside every cache named here. No
  cache deletion, update, or eviction of a cache can reach them; what
  can is the browser clearing site data whole, which was true before
  this ADR and is why files are the portable form.

## Consequences

The page installs, and opens offline whole: the document, the chunks,
the worklet that was built with them, both demos, and the kit. A
release reaches a returning visitor as an offer, never as a
surprise, and never as a mixture of two releases. Plain hosting keeps
working with no header, rewrite, or setting beyond the HTTPS the
AudioWorklet already required, and a fork gets the same worker from
the same build, scoped to wherever its export stands. No dependency
was added, and the worker is one file with no route table.

The costs, plainly:

- **A declined update is a stale page, on purpose.** A tab left open
  for a month and a prompt pressed Later keep that release, working,
  until the tab closes. There is no forced update and no version
  floor; if a release ever has to reach everyone - a defect that
  destroys songs - this design cannot do it, and that would be a new
  decision, not a setting.
- **The first visit downloads the kit** whether or not the acoustic
  drums are ever played, some 3.3 MiB after the page itself. It does
  not block the page, and a failure costs nothing but the offline kit,
  but on a metered connection it is real. The alternative was an
  offline page whose first demo refuses its drums.
- **A rebuild can look like a release.** The framework's build
  identifier stands in a directory name under `_next/`; where a
  rebuild renames it, the export genuinely differs, the shell cache is
  renamed, and a visitor is offered a reload for a change nobody can
  see. Deploying is therefore worth doing when something changed.
- **Eviction is the platform's.** Caches are best-effort storage: a
  browser under pressure, and iOS in particular for a site not visited
  or not installed, may delete them, and the page is then an online
  page again until the next visit precaches it. Nothing here asks for
  persistent storage; a song's safety is its file, not a cache, and
  asking would imply otherwise.
- **iOS is its own country.** Installation is Add to Home Screen by
  hand, there is no install prompt to offer, the manifest is read
  partly and the touch icon and stated title carry the rest, storage
  is smaller and evicted sooner, and a standalone window's audio,
  file picking, and downloads behave as Safari decides. None of that
  is verified on a device here; what is verified is stated in the
  verification list, and Safari was already unverified before this.
- **The browser smoke now runs under a worker.** It serves the export
  on 127.0.0.1, a secure context, in production, so the page registers
  one in its fresh profile and its reload is served from the precache
  of that same export. That is the design working, and it also means a
  smoke failure may now be a caching failure; the profile is fresh
  every run, so no earlier release can stand in the way, and the
  autosave it asserts over a reload is in storage no cache touches.
- **A subpath deployment is not fixed by this.** The worker, manifest,
  and icons are relative and scoped to the export, but the framework's
  assets are absolute, as `docs/deployment.md` states. This layer only
  refuses to be a second reason.
- **One more generated file to know about.** `apps/web/out/sw.js`
  exists only after a build, names the export it was built over, and
  must be deployed with that export and no other. Uploading a stale
  `sw.js` beside a new directory precaches names that are not there,
  the install refuses whole, and visitors keep the release they had -
  a safe failure, and a silent one, which is why the build writes it
  rather than a person copying it.

## Addendum, 2026-12-21: a clean-URL host, a redirected document, and the one update taken unasked

The first real deployment taught this within a day. Cloudflare
Pages, like other clean-URL hosts, never serves an `.html` name
itself: `index.html` answers 308 to the root, `404.html` to `404`,
`_not-found.html` to `_not-found`, and the extensionless address is
served from the file beside it. Installing fetched the shell by
`addAll`, which follows redirects, so the document was kept whole
under a response the platform marks redirected. That mark is fatal
in exactly one place. A navigation asks with redirect mode manual,
and a browser refuses a redirected response from a worker to such a
request - Chrome states it as a failed page, no document at all. So
the first visit, before any worker stood, opened; the worker
installed and claimed the page; and every reload after it failed.
An incognito window opened once and failed the same way. The
committed smoke run stayed green throughout, because its server
served every name directly, a kinder host than the real one.

Three changes, and the design above stands otherwise.

- **The redirect is taken off before anything is kept, and again
  where a kept copy is served.** The names precached stay the
  export's own: precaching the clean addresses instead would work
  on the clean-URL host and break plain hosting, which serves
  `index.html` and may have no `404` at all, and plain hosting is a
  decision of ADR 0007, not a fallback. So the shell is fetched by
  hand - every file first, revalidated as `addAll` asked, any
  refusal refusing the install whole by name before one file is
  written, each body read whole as it arrives, because an unread
  stream holds its connection and a handful of HTTP/1.1 connections
  would deadlock thirty-five files fetched before one is written -
  and an answer that arrived through a redirect is
  restated as a response of the worker's own: the same decoded
  bytes, status, and headers, without `content-encoding` or
  `content-length`, which described the wire and not the bytes in
  hand. Samples kept at install or on first use are stated the same
  way, and a kept document, sample, or offline 404 is stated
  without its redirect again at serve time, because a cache written
  by an earlier worker under the same name - the digest is of the
  export, and the worker is not in it - must not break a navigation
  either. A network answer is never flattened: a navigation the
  cache does not hold, and a navigation elsewhere, go back exactly
  as the host stated them, because a manual redirect is the
  browser's to follow.
- **Waiting has one exception: a standing shell that opens
  nothing.** "No `skipWaiting` at install" presumed a standing
  release that can open a page to offer the reload in. A shell
  whose document was kept redirected cannot: the navigation fails,
  no banner stands, the page's own update check never runs, and a
  waiting worker would leave a visitor at a failed page until every
  tab closed. So an install whose precache stands whole, finding
  another shell cache whose document is redirected, takes over
  unasked. The exception is that narrow and no wider. A healthy
  standing shell, a shell whose document was evicted (the network
  answers, the page opens), and a first install all wait or proceed
  exactly as before; where a rebuild changed the worker alone, the
  shell name is the standing shell's own and the install has already
  rewritten it clean in place, so waiting is right again. Nothing is
  interrupted by the takeover, because nothing could load; the
  autosave stands in storage no cache reaches. What a visitor
  already broken sees, stated plainly: the first visit after the fix
  is deployed may still show the failed page while the browser's own
  update check installs the new worker beside it, and the next
  reload opens the new release. This is still not a forced-update
  mechanism and must not grow into one: it judges one broken shape
  of cache, not a version, an age, or a maintainer's wish, and a
  release that merely ought to reach everyone remains the new
  decision the consequences above say it is.
- **The smoke server is the stricter host.** It redirects every
  `.html` name permanently to its clean address and serves the
  extensionless address from the file beside it, the route a pure,
  tested reading; and the run, before any edit stands, waits until
  the worker actually controls the page, reads the precached
  document's standing, and reloads under the worker. That check was
  seen failing against the worker that shipped - the document
  redirected, the reload opening nothing - before it was seen
  passing. A server kinder than the deployment is a test of a place
  nobody visits.

What this does not establish stands in the verification list: the
recovery was exercised headless over a simulated broken shell and a
simulated healthy one, not over two real deployments, and Safari,
whose worker and cache behavior are its own, remains unverified.

## Addendum, 2026-12-24: the open page asks again when it comes back to the eye

The decision above has the page ask for an update once, at its birth, and otherwise leave the schedule to the browser - whose own schedule is a day. A tab or an installed window left open across a release therefore never heard of it: the release waited, correctly, but nobody was ever offered it, which read from the chair as updates not arriving. The page now asks again whenever it comes back to the eye - the document shown again, the window focused. Those are a person's events, on a person's timescale, and the browser coalesces update checks of its own, so no page-side throttle is needed between them and the ask. Nothing else moves: a worker found this way installs whole and waits, and is offered by the same banner with the same two answers; the automatic takeover stays exactly the one broken-shell case the first addendum named, and this must not grow into a forced update either. A check the browser itself defers still defers: this is an asking, not a freshness guarantee.
