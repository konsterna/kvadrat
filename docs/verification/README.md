# Kvadrat — verification

What this project claims is true, how each claim is checked, where the
check lives, and what none of it establishes. This is the proposition
list: a change that adds behavior, a format, or an invariant extends
this folder in the same pull request, with the new propositions and
their method, or says plainly why there are none. A proposition
without a check is a hope, and a check nobody listed is one a refactor
can delete without anyone noticing what was lost.

## The proposition files

- [Domain](domain.md) — types (T), exhaustive finite domain (E),
  project properties (P), stateful command sequences (S), and the
  regressions the propositions found (R).
- [Notation and JSON](json.md) — notation (F), JSON import and the
  public schema (J1 to J10), JSON export (J11 to J13), and format
  versioning and exactness (J14).
- [Binary](binary.md) — the chunked project format (B).
- [CLI](cli.md) — commands, exit codes, and refusal behavior (C).
- [Audio core](audio.md) — DSP, drums, offline render, and WAV (A).
- [Repository tooling](tooling.md) - the guards over the repository
  itself (G), which are not product behavior and are listed so a
  refactor cannot quietly weaken one.
- [Web shell state](web.md) — editor history, autosave, files, arrange
  geometry and gestures, the editors, the loop screen as built and
  then deferred to v2 (ADR 0030), the four modes, transport
  ownership, and the headless browser checks (W1 to W33).
- [Obligations](obligations.md) — propositions owed by the slices
  that come next.

Proposition ids are stable. Each proposition is a heading in its
category file, with its statement, method, test location where the
original list stated one, and its honest limits inside the statement
or the surrounding prose. Tables are deliberately not used: a
proposition is prose, and prose in a table cell is hard to read,
diff, and maintain.

## Adding a proposition

A change that adds behavior, a format, or an invariant adds its
propositions to the matching category file in the same pull request,
under a new stable id, with the method, where the test lives, and
the honest limits, or states plainly why there are none. A new
category gets a new file here and a line in the index above. When an
obligation lands, move it from [obligations.md](obligations.md) to
its category file as a proposition.

## The stance: lightweight, and honest about it

Kvadrat is a TypeScript instrument, not a theorem. There is no proof
assistant here (no Lean, no Coq, no extracted model of the domain),
because the cost of keeping a second, formal copy of a model that is
still moving would be paid in the model not moving, and the proof
would still stop at the boundary where TypeScript, JSON, bytes, Web
Audio, and a browser begin. What is used instead, in order of strength
for the claim each one fits:

1. **Types**, where a state can be made unrepresentable. The cheapest
   proof there is, checked on every compile.
2. **Exhaustive enumeration**, where the domain is finite and small.
   96 meters, 16 durations, 19 chord qualities: sampling those is a
   weaker statement than the one available.
3. **Property tests** (fast-check), where the space is large but the
   sentence is clear: a generated project, acceptance judged against
   an oracle written from the specification.
4. **Fuzzing**, where the input is untrusted: arbitrary strings and
   bytes never throw, never hang, and return errors as data.
5. **Stateful sequence testing**, where the risk is not one edit but
   the fortieth: random command sequences interpreted against the
   project they actually meet.
6. **Example tests**, for the boundary tick, the exact error variant,
   and the message an agent must correct a file from. They live beside
   the code and are not relisted here one by one.

Model checking (TLA+) is a candidate at exactly one place, the M4 loop
scheduler, for reasons stated below. Mutation testing is a candidate
as a periodic audit of the tests themselves. Neither exists yet, and
these files never describes either as existing.

## What each method does not establish

- **Types prove only what they encode.** A `Tick` is a non-negative
  safe integer; it is not inside any song. A branded primitive cannot
  be written as a literal, but a value whose bound lives in a parser
  rather than its type can: `TimeSignature.numerator` is a bare number
  and envelope frames are bare numbers, which is how the two
  regressions below (R1, R2) were possible at all. Types also say
  nothing about values that arrive as JSON or bytes until a parser has
  judged them, and nothing about runtime behavior TypeScript erases.
- **Exhaustive checks are proofs over the domain they enumerate, and
  over nothing wider.** Every meter has whole bar ticks; that is not a
  claim about every song in one. Every integer around a bound parses
  correctly; `2 ** 60` and `NaN` needed their own sentences.
- **Property tests search for counterexamples. They are not proofs.**
  Passing is evidence over the generated space at the stated seed and
  run count. The generator is part of the proposition: a generator
  that never crosses a bar line, never states a continuation, or
  mostly produces rejections verifies correspondingly less, so the
  generators in the tests say what they can and cannot produce, and
  the stateful test judges its own generator (every command kind
  attempted, acceptance the common case) rather than assuming it.
- **An oracle can share the bug.** Oracles here are written from the
  specification in a different shape from the code (pairwise where the
  domain sorts and judges neighbors, counting where it resolves), which
  lowers that risk without removing it. Where the domain judges itself
  (revalidation through `createProject`), the test says so and states
  the independent check beside it.
- **Fuzzing finds crashes and hangs, not wrong answers.** "Never
  throws and returns `Either`" is compatible with accepting something
  it should refuse; the acceptance oracles and generated-valid-input
  properties are what speak to that, and only over their generators.
- **Stateful testing explores sequences, it does not cover them.** The
  command space is astronomically larger than any run count, the
  interpreter biases toward edits a screen makes, and a defect that
  needs one specific long sequence can survive it indefinitely.
- **Coverage is a floor, not evidence.** A line executed by a test that
  asserts nothing about it is covered and unverified.
- **Nothing here verifies sound, timing in a browser, latency,
  dropouts, accessibility, performance, or that the instrument is any
  good.** Those are measured and listened to, per
  [AGENTS.md](../../AGENTS.md), and reported as what they are.

## Conventions

- Every property states a seed and a bounded run count
  (`propertyRuns(seed, numRuns)` in
  `packages/domain/tests/verification-support.ts`), so CI is
  reproducible and a failure replays exactly. Raising a count is a
  deliberate change with a runtime cost stated, not a default. The
  properties that predate these files still use fast-check defaults;
  bringing them under the same convention when they are next touched
  is welcome, and not worth a change of its own.
- A counterexample becomes a regression test with the value in it, in
  the same change as the fix. A proposition is never weakened to make
  it pass without stating, in the test and here, why the proposition
  was wrong rather than the code.
- Verification tests run in the ordinary suite, in CI, on every pull
  request. Anything too slow for that (mutation testing, a long fuzz
  campaign) is scheduled and named as such, never quietly dropped.
- Fuzz, property, and stateful tests carry an explicit 30-second
  timeout each, and no other test does. Run counts did not change when
  the timeouts landed: the headroom is for a small parallel runner, not
  for more runs, and a timeout is not timing evidence for any
  proposition. Two exhaustive binary examples (B4 maximum counts and B7
  single-byte corruption) already carried 30 seconds and keep it.
- No new dependency for verification without the usual justification.
  fast-check covers properties, fuzz-shaped generators, and sequences;
  ajv, development-only, executes the public schema (J8 to J10, with
  its justification there).

## Reading a failure

A fast-check failure prints its seed, its path, and a shrunk
counterexample; the checkers in `verification-support.ts` return the
sentences a project breaks, so the failure names the proposition
rather than only the value. Reproduce it, decide whether the code or
the proposition is wrong, and keep the value either way: as a
regression test if the code was wrong, and in these files, with the
reason, if the proposition was.
