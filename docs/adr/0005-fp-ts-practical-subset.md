# ADR 0005: fp-ts in a practical subset

- Status: Accepted
- Date: 2026-12-19

## Context

The codebase is functional by design: immutable data, errors as data,
pipelines over statements. TypeScript has no standard `Either`,
`Option`, or `pipe`, and hand-rolling them invites five incompatible
local versions. At the other extreme, full fp-ts with higher-kinded
machinery, typeclass dictionaries, and effect types makes ordinary code
unreadable to most contributors and to AI agents, and turns every review
into a library lesson.

## Decision

Use fp-ts, in a practical subset: `Either`, `Option`, `pipe`, and
`ReadonlyArray` helpers.

- Domain and parse failures are `Either` with discriminated-union error
  types. Absence is `Option`. Neither is replaced by `null`, `undefined`,
  booleans, or thrown exceptions.
- No higher-kinded machinery, typeclass dictionaries, or effect systems
  spread through the codebase. A plain named function beats a clever
  combinator chain.
- fp-ts types may appear in public signatures of pure packages; that is
  accepted, since the subset is small and stable.
- Adding another fp-ts module to the subset is a discussion with a
  concrete use, not a drive-by import.

## Consequences

- One shared vocabulary for failure and absence, with tested
  implementations, and readable signatures.
- A dependency in the pure core. The subset is small enough that
  replacing it, if ever necessary, is mechanical.
- Contributors must learn `Either`, `Option`, and `pipe`. AGENTS.md and
  the skills teach the subset by example rather than assuming it.
- Discipline is still required: fp-ts does not stop anyone writing
  mutation or boolean flags. Lint and review carry that.
