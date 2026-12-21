# Conventions — architecture and code

Canonical detail behind [AGENTS.md](../AGENTS.md), which states the
iron rules and when to read this file. Read this before writing or
reviewing code; interface rules live in the
[web-ui skill](../.agents/skills/web-ui/SKILL.md) and
[ui-design.md](ui-design.md), testing rules in [testing.md](testing.md).

## Architecture boundaries

Functional core, imperative shell. Read (impure), parse and transform
(pure), execute or persist (impure).

```text
packages/domain/          pure: project model, commands, invariants
packages/audio-core/      pure: DSP, mixing math, offline rendering
packages/project-format/  pure: binary and JSON parse/serialize, schema
packages/cli/             shell: arguments, file I/O, exit codes
apps/web/                 shell: Next.js, React, DOM, Canvas, Web Audio
```

Rules:

- Pure packages must not import React, Next.js, DOM APIs, Web Audio, or
  Node I/O (`fs`, `process`, network, clock, randomness). They take
  immutable data and return immutable data or an `Either`. If a pure
  function needs the time, an ID, or random numbers, they are passed in.
- `apps/web` and `packages/cli` are the only imperative shells. They
  read bytes and events, call the pure core, and perform effects. Domain
  rules do not live in components, route files, or CLI argument handlers.
- File I/O, storage, download, and other platform concerns sit behind
  narrow ports (types describing behavior), injected explicitly. The
  browser adapter is one implementation; a future desktop adapter must
  not require domain changes. See
  [ADR 0007](adr/0007-static-first-electron-later-via-ports.md).
- Dependencies point inward: shells depend on pure packages, never the
  reverse. `audio-core` and `project-format` may depend on `domain`
  types; `domain` depends on nothing else in the workspace.
- One project model. Sounds, Clips, Sections, and Song are views and
  commands over the same immutable project (and v2 performance will
  be another view over it), never parallel models that
  need synchronizing.
- Every edit is a command in a command algebraic data type, applied by
  a pure `applyCommand` returning `Either<DomainError, Project>`.
  Undo/redo is a history of immutable snapshots. No component mutates a
  project directly. See
  [ADR 0006](adr/0006-no-state-management-library.md).
- No state-management library. React is a thin shell. The audio engine
  lives outside React, and per-frame values such as the playhead are
  read directly by drawing code, never stored in React state.
- No `SharedArrayBuffer` dependency; static hosting must not need
  special cross-origin isolation headers.
- High cohesion, low coupling, rule of three: duplication is cheaper
  than the wrong abstraction. Do not build a framework until three
  concrete uses show the pattern. Composition over inheritance; there
  are no classes (see below).
- No temporal coupling: never design an API where `a()` must be called
  before `b()` for an object to be valid. Encode the sequence in types.

## Coding conventions

TypeScript strict throughout. Design for changeability and verifiability:
local reasoning and compile-time or test-time guarantees over runtime
convenience, cleverness, or a small diff. Never weaken a type, a lint
rule, or a test to silence an error; diagnose the root cause.

### Strict TDD, with a verified RED

1. **RED.** Write a failing test that specifies the behavior or
   reproduces the defect. Run it and verify it fails for the expected
   reason before writing production code. A test that was never seen
   failing proves nothing.
2. **GREEN.** Write the cleanest straightforward implementation that
   passes.
3. **REFACTOR.** Remove duplication, refine types, extract pure
   functions, restore boundaries, keeping tests green.

Never change an existing test to make broken implementation pass unless
the specification itself has explicitly changed, and say so in the pull
request when it has. Work in small cycles; run typecheck, lint, and
tests after each logical step.

### Type-driven design

- Make illegal states unrepresentable. Encode invariants in types, not
  in assertions, comments, or discipline.
- Algebraic data types over booleans and optional-property bags. Model
  mutually exclusive states as `readonly` discriminated unions:

  ```ts
  type LoadState =
    | { readonly status: "idle" }
    | { readonly status: "loading" }
    | { readonly status: "loaded"; readonly project: Project }
    | { readonly status: "failed"; readonly error: LoadError };
  ```

- No boolean blindness. Never use `boolean` for a domain state, mode,
  flag, parameter, or outcome; use a string literal union or a
  discriminated union that can grow a third case. `boolean` is allowed
  only as the immediate return of a pure predicate or type guard
  (`isEmpty`, `isTick`) consumed at once by control flow.
- Branded types for domain primitives: ticks, bars, beats, track IDs,
  clip IDs, preset slots, MIDI-like note numbers, tempo, gain, and the
  like are not bare `number` or `string`. Construct brands through a
  parser or type predicate, never through an `as` assertion.
- Parse, don't validate. Untrusted input (JSON, binary bytes, storage,
  URL parameters, form values) is parsed once at the boundary into
  strict domain types, returning `Either`. Internal functions accept
  the refined types and never re-validate primitives.
- Errors as data. Expected failures are discriminated-union error types
  returned in `Either`; absence is `Option`. Never `throw` for an
  expected domain or parse error, never use `null` or `undefined` for
  domain absence, never swallow an error silently. Exceptions are for
  unrecoverable programmer bugs only. Wrap throwing external I/O at the
  shell boundary and convert it to data.
- Exhaustive matching. Every `switch` on a union is exhaustive with
  no `default` (the linter enforces this), or ends with
  `default: return assertNever(value)` where a default is required, so
  adding a variant is a compile error at every unhandled site.

### Control flow and immutability

- Pure functions first, expressions over statements, pipelines over
  imperative control structures.
- `const` only; no `let`, no `for` or `while` loops, no mutation, no
  classes. Use `map`, `filter`, `flatMap`, `reduce`, recursion where it
  is clearer, and immutable updates. Fields are `readonly`; collections
  are `readonly T[]` (follow the linter where it prefers that spelling).
  Genuinely hot DSP or drawing code that appears to need mutation or a
  loop is a discussion and an ADR first, not a local exception, and any
  agreed exception stays inside a small, tested, clearly marked module
  whose public surface is still pure.
- Dependency injection by curried higher-order functions or explicit
  argument records. No globals, singletons, service locators, or direct
  environment access inside logic.
- Keep cyclomatic complexity low; decompose nested branching into small
  named pure functions.

### Forbidden

Zero tolerance; the linter enforces most of this and must not be
weakened to get a change through:

- `any` — use `unknown` plus narrowing or a schema parser.
- Type assertions `as Type` and non-null `!`. `as const` and
  `as const satisfies T` are the only exceptions.
- `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, `eslint-disable`.
- `enum` and `namespace` — use `as const` objects and derived unions.
- Internal barrel files (`index.ts` re-exporting a folder). Import from
  the module that defines the thing. A package's published entry point,
  where the package configuration defines one, is the only exception.
- Coverage gaming: ignore comments, assertion-less tests, tests written
  to execute lines rather than specify behavior.
- Classes, `let`, loops, mutation (above).

### fp-ts, practical subset

Use `Either`, `Option`, `pipe`, and `ReadonlyArray` helpers. Do not
spread higher-kinded machinery, typeclass dictionaries, or effect
systems through the codebase. Readability for contributors and AI agents
comes first; a plain named function beats a clever combinator chain.
See [ADR 0005](adr/0005-fp-ts-practical-subset.md).

### Regular expressions are a last resort

Casual pattern matching is not a parsing strategy. Prefer ready-made
functions first (standard library string operations, URL and path
parsers, number and date parsers), then decomposing the structure
yourself: scanners, small parsers, split and trim operations, explicit
character checks. A regular expression is allowed only when the pattern
is genuinely regular, bounded, and clearer than the alternatives, with
the reason evident where it stands. Anchored, bounded spellings of a
format's own grammar (an identifier, a pitch name, a time signature)
can meet that bar; trimming, splitting, path handling, and anything
quantified over uncontrolled input do not, because a quantified pattern
over hostile text is a denial-of-service shape as well as a readability
one. When a pattern stays, state what bounds its input.

### Documentation comments

Required, and enforced by ESLint, for:

- named functions,
- named arrow functions,
- React components,
- public types.

Exempt: inline anonymous callbacks and test `describe` / `it` blocks.

A documentation comment states what the thing means in the domain, its
invariants, units (ticks, seconds, samples, decibels), and how failure
is represented. It does not restate the signature or narrate the
implementation line by line. Update the comment in the same change as
the behavior.

### English only

All repository text is American English (American spelling: behavior, color, quantize, serialize): code, identifiers, comments, docs, test
names, fixtures, commit messages, and UI strings. No other script in
repository files, including in the product name; Kvadrat is spelled in
Latin letters. Artwork inside a logo image is the only possible
exception, and it is not text in the repository. CI runs an English-only
guard (`scripts/check-english.mts` over the pure
`scripts/english-guard.mts`), and it is an allowlist, not a denylist of
scripts: printable ASCII, tab, line feed, and the em dash (U+2014), the
one typographic character the repository uses, and nothing else, with
every refusal naming the file, line, column, character, and code point.
Non-English data a test genuinely needs is spelled as a `\u` escape in
the source, which is ASCII; permitting another character is a change to
the allowlist with the use stated, never a character typed into a
document or a path exception for one file. See
[ADR 0008](adr/0008-english-only-repository.md).

### Supply chain

- pnpm only: `pnpm install`, `pnpm add`, `pnpm exec`, `pnpm <script>`.
  npm, npx, yarn, bun, and `pnpm dlx` are forbidden.
- Exact versions, a committed lockfile, frozen installs in CI, and a
  3-day minimum release age for new package versions. The settings in
  `.npmrc` are authoritative.
- Never bypass a blocked or too-new package: no registry overrides, no
  `--ignore-scripts=false` workarounds, no editing the lockfile by hand,
  no vendoring a tarball to dodge the delay. If a needed version is too
  new, wait, or raise it for a maintainer decision with the reason
  stated. A security patch is still a maintainer decision, not a silent
  bypass.
- Prefer no new dependency. A new dependency needs a justification in
  the pull request: what it does, why the standard library or existing
  dependencies cannot, its maintenance and license, and its size.
- GitHub Actions are pinned by full commit SHA. Dependabot proposes
  updates; humans and agents do not float versions.

## What not to do

- Do not implement ahead of the current milestone without discussion.
  Later-milestone code, however good, destabilizes the model it guesses
  at. Open an issue with the proposal instead.
- Do not add a state-management library, a styled component library, a
  utility CSS framework, an effect system, or a server. Radix unstyled
  primitives and Lucide icons are the one admitted exception, in the
  scope ADR 0027 states.
- Do not depend on `SharedArrayBuffer` or on hosting-specific headers.
  The static build must also work on plain static hosting for forks.
- Do not add vocal or audio-recording tracks, plug-ins, cloud storage,
  collaboration, or accounts. They are out of scope by decision, not by
  omission.
- Do not put domain rules in React components, Canvas drawing code, the
  AudioWorklet shell, or CLI handlers.
- Do not store the playhead or other per-frame values in React state.
- Do not let the JSON format drift from the domain model or become a
  dump of internal structures. It is a public composition language.
  In particular, do not reintroduce section base clips or overrides
  into the domain, the binary format, or the UI to make import or
  export easier, and do not add placements or raw ticks to JSON to
  make export always succeed. Expansion, folding, and refusing what
  JSON cannot say are the design. See
  [ADR 0011](adr/0011-free-clip-placement-canonical-arrangement.md).
- Do not put snapping in the domain. Placements may start, trim, and
  end at any tick; bars and beats are a UI behavior over that.
- Do not break existing project files silently. Format changes need a
  version decision and a tested migration or an explicit, documented
  rejection.
- Do not bundle an asset without recorded provenance and license, and do
  not imitate a specific artist, song, or commercial product in demo
  content, presets, naming, or artwork.
- Do not weaken types, lint, coverage, the English-only guard, or
  supply-chain settings to make a change pass.
- Do not claim a feature exists, a check passed, or a browser was tested
  unless it was actually done.

## Self-review before finishing

1. Is any domain state lazily a `boolean`, an optional-property bag, or
   a bare `number` or `string` that should be branded?
2. Are expected errors `Either` data with exact variants, and is every
   union matched exhaustively?
3. Are side effects in a shell, dependencies injected, and pure packages
   still free of React, DOM, Web Audio, and Node I/O?
4. Did every new behavior start with a verified failing test, and are
   the failure paths tested?
5. Are documentation comments present where required, and is all text
   English?
6. Do the specification, milestones, ADRs, skills, and README still tell
   the truth after this change, and do the `verification/` files carry
   the propositions this change owes, with their method and limits?
7. Did `pnpm verify` pass, and is anything unverified stated plainly?
