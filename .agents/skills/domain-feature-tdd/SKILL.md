---
name: domain-feature-tdd
description: Add or change a Kvadrat domain feature (project model, commands, invariants) with strict TDD in the pure domain package. Use before touching packages/domain.
---

# Domain feature with strict TDD

Read [AGENTS.md](../../../AGENTS.md) first; it is canonical. This skill
only adds the order of work for domain changes.

## Before coding

1. Confirm the feature belongs to the current milestone in
   [docs/MILESTONES.md](../../../docs/MILESTONES.md) and matches
   [docs/specification.md](../../../docs/specification.md). If it runs
   ahead, stop and raise it for discussion.
2. State the acceptance check in one or two sentences. One pull request,
   one verifiable change.
3. Decide where the rule lives. Domain rules go in `packages/domain`,
   never in a component, a format parser, or the CLI. Formats translate;
   the domain decides.

## Design the types first

- Name the states. Mutually exclusive states are a `readonly`
  discriminated union, not booleans or optional properties. Ask what the
  third case will be; if one is plausible, the union is right.
- Brand new primitives (IDs, ticks, slots, gains) and give each a parser
  returning `Either`. Units go in the documentation comment: ticks at
  PPQ 480, not "time".
- Model the edit as a new command variant, or a change to an existing
  one, applied by the pure `applyCommand`. If the UI needs a state the
  domain cannot represent, that is a domain design question, not a
  reason to keep a second model in React.
- List the failure modes as error variants before the happy path.
  "Invalid" is not a variant; "clip not found", "placement outside the
  song", and "track is the drum track" are.
- Check invariants that must hold for every project, not only after this
  command: 8 tracks, at most one drum track, preset slots in range,
  placements referencing existing clips, loop scenes referencing
  existing clips.
- The arrangement is free clip placement, and only that
  ([ADR 0011](../../../docs/adr/0011-free-clip-placement-canonical-arrangement.md)).
  A placement is a unique id, track, clip, absolute tick start, offset
  into the clip, and played length; `offset + length` is at most the
  clip length, so nothing loops inside a placement and repetition is
  multiple placements. Placements on one track never overlap, touching
  is allowed, and every placement fits within the song. Any tick is
  legal; snapping is a UI concern and never a domain rule. Sections
  are markers (name, bars, chord lane per beat) tiling the song with
  no gaps, they hold no clip assignments, and inserting or removing
  one does not shift placements in v1: if the song shrinks past a
  placement, revalidation rejects the edit. Section base clips and
  overrides are JSON shorthand and must not appear in this package.
- Timeline boundary rules are domain rules, tested here rather than
  rediscovered by the renderer: a note or drum hit sounds if and only
  if its clip-relative start is in `[offset, offset + length)`, a
  sounding note is truncated at the placement end, a drum hit in the
  window rings out past it, and a note starting before `offset` is
  silent. Test the boundary ticks themselves, not only the middle.

## Red, green, refactor

1. Write the failing tests: happy path, each error variant asserted
   exactly, and the boundary values (first and last tick, slot 0 and
   255, empty clip, last bar).
2. Run them. Verify they fail for the expected reason. Report the RED in
   the pull request; a test never seen failing proves nothing.
3. Add property tests with fast-check where a property is the spec:
   applying a command then undoing returns the original project, a
   valid project stays valid after any generated command sequence,
   conversions round-trip. Read
   [docs/verification/](../../../docs/verification/README.md) first: the
   propositions already stated, the checkers in
   `packages/domain/tests/verification-support.ts` to reuse rather
   than near-copy, and the conventions (a stated seed and bounded run
   count, a generator that says what it cannot produce, an oracle
   written from the specification in a different shape from the code).
   A finite small domain is enumerated, not sampled. A new command
   kind or chord quality breaks compilation in the stateful and
   exhaustive tests on purpose; extend their generators, never the
   completeness check away. A bound that lives in a parser but not in
   a type (a bare number in a record) is enforced again at the project
   boundary, because a literal can state what no parser accepts; that
   gap has bitten twice, R1 and R2.
4. Implement the simplest pure functions that pass. No `let`, loops,
   classes, mutation, `any`, `as`, or `!`. Exhaustive `switch` with
   `assertNever` — adding your command variant should break compilation
   everywhere it must be handled; fix those sites, do not add a default
   that swallows it.
5. Refactor with tests green. Extract shared pure helpers only at the
   third concrete use.

## Consequences to check every time

- Formats: does the binary or JSON representation change? If so, use the
  [project-formats](../project-formats/SKILL.md) skill in the same pull
  request, with a version decision.
- Audio: does rendering need the new data? The domain must not learn
  about samples or Web Audio to make that easier.
- UI: does a mode need a new view state? View state stays in the shell.
- Docs: update the specification, and add an ADR if the decision is hard
  to reverse or likely to be re-litigated.
- Verification: extend the proposition list in
  [docs/verification/](../../../docs/verification/README.md) in this same
  pull request, with the new propositions, their method (types,
  exhaustive, property, fuzz, stateful), where the test lives, and
  their honest limits. A counterexample becomes a regression test
  with the value in it; a proposition is never weakened to make it
  pass without stating why it was wrong.

## Done means

`pnpm verify` passes, documentation comments are present on named
functions, named arrows, and public types, all text is English, and the
pull request states the verified RED, the acceptance check, and anything
left unverified.
