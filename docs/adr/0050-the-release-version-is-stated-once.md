# ADR 0050: The release version is stated once, in the root manifest

- Status: Accepted
- Date: 2026-12-23

## Context

Through v0.2.0 every workspace manifest carried the release version:
six `package.json` files stated the same number, a release bump had
to edit all six, and `scripts/tests/version.test.mts` existed to
catch the bump that forgot one. The workspace packages are private
and are never published or released separately, so their versions
carried no information of their own - only the risk of disagreeing.

## Decision

The root `package.json` is the one place the release version is
stated. The page (`apps/web/src/state/version.ts`) and the CLI
(`packages/cli/src/cli.ts`) read that manifest by JSON import. Every
other workspace manifest states `0.0.0`, a version that means
nothing, and the version test holds that shape: the shells agree
with the root, and no other manifest states a version but the
meaningless one.

## Consequences

A version bump edits one file. If a workspace package is ever
published separately, it gains a real version of its own then, and
this ADR is revisited. The static build now resolves a JSON import
that reaches the repository root; the build and the browser smoke
both judge the result, and the deployed check still reads the root
manifest it always read.
