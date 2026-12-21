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

## Addendum, 2026-12-21: the supply-chain settings, where pnpm reads them

The bullet above - exact versions, a committed lockfile, frozen CI
installs, a 7-day minimum release age - was written as one `.npmrc`,
and pnpm 11 and later honor only registry and auth settings there.
The other lines were silently ignored. What was actually in force:
the Flatt Takumi Guard registry, CI installs frozen by the explicit
`--frozen-lockfile` flag, dependency build scripts blocked by
default plus `allowBuilds`, and exact versions kept by hand. What was
not: the minimum release age stood at the one-day, non-strict
default, peers were auto-installed (the lockfile recorded
`autoInstallPeers: true`), peer errors were not fatal, and a
`pnpm add` would have written a caret range. The record above stays
as written; this addendum is the correction, in the manner of the
addenda on ADR 0027 and ADR 0030.

So the settings move to where pnpm reads them. `.npmrc` states the
registry only. `pnpm-workspace.yaml` states `minimumReleaseAge`,
`saveExact`, `strictPeerDependencies`, `autoInstallPeers: false`, and
`resolutionMode: highest`, beside the packages and `allowBuilds`
already there. The minimum release age is three days, not seven: the
registry analyzes packages at publication and blocks some within
minutes, so the delay is a second layer for misses, compromised-
release removals are essentially complete by 72 hours, and a longer
cooldown mainly delays security fixes. Dependabot version updates
carry the same three-day cooldown; security updates carry none.

Two lines are deliberately not moved literally. `frozenLockfile` in a
file would block local lockfile updates and Dependabot's pnpm
updater; CI is frozen by default and by the explicit flag, and that
flag is the control. `ignoreScripts` would also kill the project's
own preinstall pnpm-only guard, while dependency build scripts are
already blocked by default plus `allowBuilds`. With peers no longer
auto-installed, vite - a required peer of vitest, previously supplied
by that auto-install - is stated as an exact development dependency
of the root, at the version the lockfile already held. The monorepo
decision itself, the package boundaries, and the no-bypasses rule are
unchanged; a security patch younger than three days is still a
maintainer decision, stated, never a silent exclusion list.
