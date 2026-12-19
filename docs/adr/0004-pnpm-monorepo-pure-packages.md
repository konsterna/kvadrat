# ADR 0004: pnpm monorepo with pure packages

- Status: Accepted
- Date: 2026-12-19

## Context

The same domain, DSP, and format code must run in a browser page, an
AudioWorklet, a command-line validator, tests, and possibly a future
desktop build. If that code can reach React, the DOM, Web Audio, or Node
I/O, it eventually will, and each such reach breaks one of those hosts
and makes tests need mocks and environments. A single-package app makes
the boundary a convention; conventions erode.

## Decision

A pnpm monorepo where the boundaries are package boundaries.

```text
packages/domain/          pure: model, commands, invariants
packages/audio-core/      pure: DSP, rendering
packages/project-format/  pure: binary, JSON, schema, validation
packages/cli/             shell: arguments, file I/O, exit codes
apps/web/                 shell: Next.js, React, DOM, Canvas, Web Audio
```

- Pure packages import no React, Next.js, DOM, Web Audio, or Node I/O.
  Time, IDs, and randomness are arguments.
- Dependencies point inward. `domain` depends on nothing else in the
  workspace; shells depend on pure packages, never the reverse.
- pnpm only, exact versions, committed lockfile, frozen CI installs, and
  a 7-day minimum release age. No bypasses.
- TypeScript strict, Vitest, fast-check, Playwright, coverage floor 80%,
  one `pnpm verify` gate for the whole workspace.

## Consequences

- Pure code tests without mocks, in milliseconds, and the CLI and
  worklet reuse it unchanged. Offline WAV export and playback sharing
  one DSP follows naturally.
- Monorepo tooling is real overhead: workspace configuration, build
  order, and editor setup, paid at M0.
- Crossing a boundary now requires an explicit type or port, which is
  slower in the moment and is the point.
- Package boundaries are internal architecture, not a promise to
  publish packages to a registry.
