# Testing rules

Canonical detail behind [AGENTS.md](../AGENTS.md). Read before adding
or changing tests; the proposition list itself is
[verification/](verification/README.md).

- Vitest for unit and integration tests, fast-check for property tests,
  the committed DevTools-protocol smoke test (`pnpm smoke:browser`,
  ADR 0026: Node built-ins, an installed Chromium, no dependency and
  no browser download) for the browser paths that matter. Coverage
  floor 80%, and coverage is a floor, not a target to game.
- Pure code is tested without mocks. If a test needs a mock, the code
  under test is probably in the wrong layer; move the logic into the
  core and test the shell thinly.
- Property tests where the property is the specification: format
  round-trips, parser rejection of malformed input, command and undo
  invariants, tick and bar conversions, DSP bounds (no NaN, no sample
  outside range), and offline render determinism.
- Test failure paths as data: assert the exact error variant, not merely
  that something failed. Error messages meant for AI agents and users
  are part of the specification and are tested.
- No test depends on the network, the wall clock, local timezone, or
  test execution order. Pass time and randomness in; seed properties
  reproducibly and keep counterexamples as regression tests.
- Binary fixtures are stored as base64 text (`.b64`, wrapped at 64
  columns), never as raw binary files, so every fixture travels
  through text-only tooling and shows up in diffs; tests decode the
  text before use.
- A bug fix starts with a failing regression test.
- Browser behavior is verified in a real browser, not inferred from a
  passing build. Audio changes state how they were listened to or
  measured; "tests pass" alone does not establish that playback has no
  dropouts.

### The proposition list

[verification/](verification/README.md) is what this project
claims is true, how each claim is checked, and what none of it
establishes. The stance is lightweight and deliberate: types first,
exhaustive enumeration where the domain is finite and small, property
tests, fuzzing of untrusted input, and stateful command sequences. No
proof assistant and no second formal copy of the model; property tests
search for counterexamples and are never described as proofs, and
types prove only what they encode.

- A change that adds behavior, a format, or an invariant extends the
  matching category file in `verification/` in the same pull
  request: the new propositions,
  their method, where the test lives, and their honest limits, or a
  plain statement of why there are none. Shipping the behavior without
  the proposition is incomplete in the same way as shipping it with a
  document made false.
- Fuzz, property, and stateful tests carry an explicit 30-second
  timeout each, and no other test does: headroom for a small parallel
  runner, never a reason to raise a run count, and a unit test that
  needs it is a defect to state rather than a timeout to add. (Two
  exhaustive binary examples, maximum counts and single-byte
  corruption, already carried 30 seconds before this rule and keep it.)
- Every property states a seed and a bounded run count, so CI is
  reproducible and a failure replays exactly. A generator is part of
  the proposition: say what it can and cannot produce, and judge a
  generator that might go degenerate (mostly rejections, one meter,
  no bar crossed) in the test itself.
- A counterexample becomes a regression test with the value in it, in
  the same change as the fix. Never weaken a proposition to make it
  pass without stating why the proposition was wrong rather than the
  code.
- Oracles are written from the specification in a different shape from
  the code, so they do not share its bug by construction. Where the
  domain judges itself, say so and state the independent check beside
  it.
- The obligations already owed by later slices are listed in
  `verification/obligations.md` and land with the behavior, not after it:
  DSP bounds and determinism and WAV consistency at M2, undo/redo and
  geometry properties at M3, and the M4 loop scheduler, where TLA+ was
  considered against stateful fast-check interleavings and refused
  with an ADR (0023) that names the shape changes revisiting it. Mutation testing and long fuzz campaigns are
  periodic (weekly or manual) audits of the tests, never a
  per-pull-request gate and never a score to game.
