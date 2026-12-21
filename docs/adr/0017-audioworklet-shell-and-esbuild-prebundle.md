# ADR 0017: The AudioWorklet shell, its one class, and an esbuild pre-bundle

- Status: Accepted
- Date: 2026-12-20

## Context

ADR 0016 built the block engine and left the browser shell, and how
the worklet module is bundled under static export, to the web slice.
Three platform facts decide its shape, each checked rather than
assumed:

- `AudioWorkletProcessor` is a class the platform requires. A
  processor is registered as a constructor, constructed by the
  browser on the audio thread, and called back through `process` and
  a message port. There is no functional registration to prefer;
  `AGENTS.md` bans classes, `this`, `let`, and mutation, and says a
  genuine exception is an ADR first, confined and marked, as the DSP
  kernel was in ADR 0015.
- A browser audio graph is mutable handles by definition: one
  `AudioContext` made inside a user gesture, one node, the last
  position report a counter interpolates from. Stating that
  immutably would mean threading a graph through React, which the
  standing rules forbid for the opposite reason - the engine lives
  outside React and the playhead is never React state.
- The Next.js build does not bundle an AudioWorklet. Probed on this
  repository's own Next.js and Turbopack: a worklet referenced the
  documented way is copied as raw TypeScript, imports and all, which
  no browser can run. The worklet imports the pure core, so something
  must bundle it explicitly, before the static export, into one
  JavaScript file the page can hand to `addModule`. The alternatives
  were a bundler the repository does not otherwise need, a hand-rolled
  module concatenation (a bundler written badly, maintained forever),
  or inlining the DSP into the worklet, which breaks one DSP, two
  drivers outright.

The sampled kit raises the same static question in smaller form: the
twelve WAV files stand in `packages/audio-core/assets`, the page must
fetch them as files, and a second copy committed under `apps/web`
would be megabytes duplicated in git and free to drift.

## Decision

The shell is three files in `apps/web/src/audio`, and the exception
is exactly as wide as the platform:

- `worklet-core.ts` is everything a message or a block means, with no
  browser in it: the engine, the loaded kit, plan revisions sounding
  and waiting, the position cadence (ten reports a second, each
  stating its context frame, so the page interpolates exactly). It
  is tested in Node against the real engine. Its one mutation is the
  output buffers the browser hands over, which is what rendering is.
- `worklet.ts` is the platform's socket: the one
  `AudioWorkletProcessor` subclass, its port typed by the core's own
  protocol where TypeScript's DOM library states no worklet side, and
  no rule of its own. The lint configuration names this file and
  turns off the class, `this`, and mutation rules there, and nothing
  else.
- `player.ts` holds the page's mutable handles - context, node, plan,
  last report - behind a small surface of commands, and writes the
  position counter directly per frame. The lint configuration names
  this file and `worklet-core.ts` for the `let` and mutation rules
  their handles and buffers need. Every other rule, documentation
  comments included, applies in all three, and no other file joins
  either block without its own ADR.

esbuild, one exact version under the repository's supply-chain rules
(Flatt registry, 7-day minimum release age, lockfile, and its install
script explicitly denied - the platform binary arrives as an optional
dependency and the script is not needed, verified by running it),
pre-bundles the worklet. It is a development dependency bought for
this one bundle: the standard library has no bundler, Next.js will
not do it, and the output is one plain script with no loader, no
`SharedArrayBuffer`, and no hosting header.

`scripts/prepare-web.mts` is the one preparation step, run by the web
build and dev scripts before Next.js starts: it bundles the worklet
and copies the acoustic samples and the example song into
`apps/web/public`, generated and git-ignored, from the one committed
copy of each. A missing sample fails the build by name rather than
shipping a page whose kit is quietly absent, which means a checkout
without the sample binaries cannot build the page - stated, not
hidden. Asset URLs are stated relative to the page, so plain static
hosting and a fork's subpath both work where the page is served as a
directory.

The page is also the first surface to import the pure packages
through a bundler, and it found a second platform fact: neither
Turbopack nor the bundled webpack resolves the `.js` specifier
TypeScript's NodeNext convention states to the `.ts` file that stands
there. The packages publish TypeScript source and nothing is ever
emitted, so the specifier was a fiction only the compiler and the
CLI's resolve hook believed. Relative imports now state the `.ts`
file itself, mechanically across the packages, which Node's type
stripping, the compiler, Vitest, esbuild, and Turbopack all read as
written; the CLI's resolve hook is deleted with the fiction it
served. A future emitted build would revisit this with its packaging
decision.

## Consequences

- One DSP survives the browser: the worklet bundle is the same core
  the tests and the CLI run, compiled, not copied. The price is a
  build step before the build, and a worklet change in development
  needs the preparation re-run rather than hot reload - the dev
  script runs it at start, and a running dev server does not watch
  the worklet.
- The class and the mutable handles are confined to named files whose
  behavior is either tested without a browser (`worklet-core.ts`) or
  thin enough to read whole. The risk the exception invites - logic
  drifting into the shell because mutation is allowed there - is
  answered by the split: a rule that can be stated in the core is a
  defect in the shell, exception or not.
- Nothing here establishes that playback has no dropouts, what the
  latency is, or how Safari behaves. Headless Chromium can show the
  page loading, the worklet registering, the context running, and
  the position advancing; audible sound, dropouts under load, and
  latency are listened to and measured on real hardware, and M2's
  acceptance stands until they are.

## Addendum, 2026-12-21: the supply-chain parenthesis

The supply-chain parenthesis above said a 7-day minimum release age,
under settings pnpm was in fact ignoring in `.npmrc`. The correction
is the addendum on ADR 0004: three days, stated in
`pnpm-workspace.yaml`, the registry alone in `.npmrc`. Nothing here
changes with it - esbuild stays one exact version through that
registry and lockfile, and its install script stays explicitly
denied in `allowBuilds`.
