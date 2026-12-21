# ADR 0026: The browser smoke test over the DevTools protocol, not Playwright

- Status: Accepted
- Date: 2026-12-20

## Context

Every browser check this project has run so far - W8, W10, W12, W14,
W16, W18, and the worklet check in the audio file - was a one-off
harness driving headless Chromium through the DevTools protocol,
written for the slice, read once, and not committed. Each one says
so plainly, and the obligations file owes the same thing each time:
the check committed, so CI repeats what a hand did once. AGENTS.md
named Playwright for that job before any of those harnesses existed,
and ADR 0004 named it in passing. This decision is which tool the
committed smoke test is, now that the work it must do is known
rather than guessed.

What the smoke test must do is narrow and known exactly, because
the one-off harnesses did it six times: serve the static export as
plain files on the loopback, open it in a fresh profile, press real
buttons with real pointer and key events, read the DOM the page
states, measure whether the destination is silent, reload, and
refuse a run that stated a console error. It is one page, one
browser engine, no login, no network past the loopback, no file
upload, no multiple contexts, no tracing, and no cross-browser
matrix. The pure layers carry the exhaustive and property claims;
the browser run states that the assembled page stands up.

Playwright is the strong general answer and would bring real
things: auto-waiting locators, a maintained protocol client, traces
and screenshots on failure, and Firefox and WebKit builds beside
Chromium. Against this repository's rules it also brings a shape
the rules were written to refuse. Dependencies here are exact,
lockfile-frozen, seven days isolated, fetched through one registry,
with install scripts ignored. Playwright's browsers are not npm
artifacts in the lockfile: they are large binaries downloaded from
its own content delivery network by a separate install step, outside
the registry, the isolation, and the lockfile's integrity, on every
developer machine and in CI, or cached under a key somebody must
keep true. The library itself is a large dependency bought to press
a dozen buttons on one page, and the WebKit it ships is Playwright's
build of WebKit, not Safari - it would not establish the Safari
claim this project keeps stating as unchecked, while looking as
though it had. That last point matters more than the size: a green
matrix that is not the browsers users hold is the kind of claim the
verification files exist to prevent.

The protocol route, meanwhile, stopped needing a dependency at all.
The Node versions this repository already requires carry an HTTP
server, child processes, and a global WebSocket client, which is
the whole transport: the DevTools protocol is JSON over one socket.
Chromium or Chrome is already installed where this runs - hosted
CI runners carry it, and a developer who can open the page has a
browser - so nothing is downloaded to test a static page. The
one-off harnesses are also evidence, not just precedent: the
analyser tap, the pointer events, and the error collection all
stood in them, six times, before being committed here once.

The honest costs of the protocol route are real. The protocol is
Chromium's, so this test can never say anything about Firefox or
Safari. It is versioned by the browser installed rather than by the
lockfile, so CI drives whatever Chrome the runner image carries and
a protocol change would arrive as a failing run rather than a
dependency update. The client is ours to keep: no auto-waiting
locators, so every wait is a stated condition polled to a stated
timeout, and no trace viewer, so a failure carries its words and a
screenshot. Selectors are the page's own labels and data attributes,
read as page expressions, which is plainer than a locator library
and also easier to write badly.

## Decision

The committed browser smoke test is `scripts/browser-smoke.mts`,
Node's built-ins only, driving an installed Chromium through the
DevTools protocol, run as `pnpm smoke:browser` after `pnpm build`.
No new dependency, no browser download, no install script, and
nothing in the lockfile changes. This supersedes the naming of
Playwright in AGENTS.md, the web UI skill, and the specification,
and in that one detail of ADR 0004; the rest of ADR 0004 stands.

- The export is served as plain files on 127.0.0.1 at a port the
  operating system chooses, a secure context as on real hosting,
  and the server refuses to leave the export however a path is
  spelled. Chromium is asked for debugging port zero and a fresh
  temporary profile, so runs cannot collide or inherit state, and
  the profile is removed afterward.
- Chromium is found through `CHROMIUM_PATH`, `CHROME_PATH`, or
  `CHROME_BIN`, then `PATH`, then the usual installed places. A
  stated path that does not exist is refused by name rather than
  quietly replaced. No export and no browser are exit code 2, a
  failed check is 1, so CI and a reader can tell a broken page from
  a missing tool.
- Input is real: pointer and key events through the protocol's
  Input domain, at elements named by the labels and data attributes
  the page already states. Nothing is clicked by calling a handler,
  and the page carries no test hook. Sound is measured by an
  analyser tap injected before any page script runs, wrapping
  `AudioNode.prototype.connect` so whatever reaches the destination
  also reaches an analyser beside it; no sample the destination
  receives changes, and production code knows nothing about it.
- Every wait polls a stated condition to a stated timeout. There
  are no fixed sleeps to tune until a slow runner passes, and
  non-silence is itself a condition - a peak well above the floor
  over a stated span of windows - not a duration hoped to be long
  enough.
- No error is tolerated. A console error, an uncaught exception, a
  browser log error (where a refused worklet or a missing sample
  stands), or an unexpected dialog fails the run, with no
  allowlist. An error a test learns to tolerate is an error nobody
  reads again; if a browser ever states one the page cannot help,
  that is a decision with the words in it, not a quiet entry.
- The pure readings - candidates, static paths, content types, the
  announced endpoint, protocol messages, page errors - stand in
  `scripts/browser-smoke-helpers.mts` under the whole rule set,
  tested without a browser and inside the coverage floor. The shell
  holds a process, a socket, a table of calls awaiting answers, and
  errors arriving unasked; those handles are mutable by platform
  design, so this ADR marks `scripts/browser-smoke.mts` as the one
  lint exception for `no-let`, immutable data, and readonly types,
  as ADR 0017 marked the player. Loops, types, documentation
  comments, and every other rule still apply there.
- `pnpm verify` does not run it. Verify is what a clone can run with
  Node and pnpm alone, and a browser is not promised by a clone;
  CI is to run the smoke test as its own step after the static
  build, where a browser is installed - the exact step stands in
  docs/verification/web.md - and a contributor runs it the same
  way. Until that step lands in the workflow, the run is a named
  local check, and no document may claim CI repeats it yet. A gate that quietly skips itself where no browser stands
  would be worse than a named step.

## Consequences

Once the workflow step lands, CI repeats the paths that matter on
every pull request - the demo
opening, the arrangement sounding, an edit with undo and redo, the
loop machine arming, playing, and landing a scene, and the autosave
surviving a reload - for the cost of one script and no supply chain
at all. The run takes seconds, because its waits end when their
conditions stand.

What becomes harder, plainly. The client is ours: if the smoke test
grows toward file pickers, downloads, drags across the timeline,
touch, or many scenarios, each is protocol work written and kept
here, where Playwright would have stated it in a line. That growth
is the shape change that revisits this decision, beside a real need
for a second engine in CI or the protocol changing under us often
enough to cost more than the dependency. Until then the narrow test
stays narrow on purpose: the deep browser drives of each slice
(W8 to W18) are not repeated whole by this run, and the verification
files say which of their paths the committed run repeats and which
still stand as one-off checks.

Nothing here establishes Safari, Firefox, touch, real-hardware
audibility, dropouts under load, or latency. Headless non-silence
is a floor measured at an analyser, and the listening acceptance of
M2 and M4 remains exactly as unchecked as it was before this test
existed. The browser version is the runner's, not the lockfile's,
so a run states which executable it drove; pinning a browser would
mean downloading one, which is the trade this decision refused.

## Addendum, 2026-12-21: the isolation stated above

The context above described dependencies here as seven days isolated,
with install scripts ignored. The correction is the addendum on
ADR 0004: the minimum release age is three days, stated in
`pnpm-workspace.yaml` rather than ignored in `.npmrc`, and dependency
build scripts are blocked by default plus `allowBuilds` rather than
by an `ignoreScripts` setting. The argument is unchanged: a browser
binary downloaded outside the registry, the delay, and the lockfile's
integrity is still the shape this record refused.
