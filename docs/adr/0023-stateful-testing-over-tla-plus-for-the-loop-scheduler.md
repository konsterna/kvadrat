# ADR 0023: Stateful testing over TLA+ for the loop scheduler

- Status: Accepted
- Date: 2026-12-20

## Context

The verification obligations owed this decision at M4, either way. The
loop scheduler's claims are concurrency claims - a launch requested at
any moment applies at a bar boundary and never tears a bar, a scene
switch is atomic across tracks, an edit during playback takes effect
at a defined boundary with sounding notes accounted for, and no
interleaving of transport, launch, and edit leaves the engine in a
state with no next bar - and TLA+ was to be considered for exactly
this, against a stateful model in fast-check with generated
interleavings. The question stated then is the question now: whether
the state space is small and subtle enough that exhaustive model
checking finds what sampling would miss, and whether anyone will keep
the model true afterward.

What ADR 0022 actually built changes the answer, and it was built
before this was decided on purpose. There is no parallel scheduler to
model. One audio thread renders blocks; messages arrive between
quanta and are applied one at a time; there is no shared memory, no
timer, no lookahead queue, no second producer, and no clock but the
sample count. The concurrency is an interleaving of discrete steps
over one immutable state, and the steps are few: a command queues, a
boundary applies, an edit waits or lands, a block renders. The
scheduler proper never sees a sample, so its half of every claim is a
transition over a finite state; the engine's half is arithmetic - the
boundary sample, the span, the anchor - and kernel state.

## Decision

No TLA+ model. The scheduler and the engine are verified in the suite
that runs on every pull request, in four layers, propositions A16 to
A19:

- Types and shape first. One queued change a track, at most one clip
  playing, a scene queued in the one value a function returns, a
  performance bar that always has a next. Several of the claims are
  not tested into the code but unrepresentable out of it.
- Exhaustive enumeration where the domain is finite and small: every
  playing and queued state of one track under every track command and
  a boundary, sixty cases, the whole space but for the launch bar and
  the mixer, which no launch reads.
- Stateful fast-check over the scheduler, with generated interleavings
  of launches, stops, cancels, scenes, stop-all, mixer states,
  boundaries, transport stops, and edits between two catalogs, refusals
  included. The transition propositions are judged at each step - a
  command never moves what plays, a scene queues every track or is
  refused whole, a boundary applies exactly the queue and leaves none -
  beside the invariants, and the generator is judged in the test
  itself for boundaries crossed and refusals stated.
- Stateful fast-check over the engine and sound, interleaving
  transport, launches, scenes, mute, edits of tempo and grid, and
  renders of generated lengths and block sizes: a render that entered
  no bar never moves what plays, samples stay finite and bounded, and a
  playing engine always stands inside a bar with a next boundary ahead
  of it. Beside it the exact cases sampling is bad at and a model would
  not state either: the boundary sample at an awkward tempo against a
  reference render, a launch queued at either end of a bar sounding
  identical, a scripted performance sample-identical at block sizes
  from one frame to longer than the performance, and the arrangement's
  golden hashes unmoved.

What TLA+ would have added, stated honestly rather than waved away.
Exhaustive exploration of a bounded model - two or three tracks, two
clips, a few bars, edits and transport - would cover interleavings no
seeded run count promises to reach, and would state liveness under
fairness where this suite states that a next boundary always stands
and that boundaries were in fact entered. A counterexample would
arrive as a shortest trace, which is a better debugging artifact than
a shrunk fast-check sequence. And writing the model would have forced
the claims to be stated before the code, which has value even where
the checker finds nothing.

Why it is not bought. The model would be a second copy of the
scheduler in another language, and the refinement gap is the whole
risk: TLC would verify the model, and nothing would verify that the
TypeScript is the model, in a project whose standing stance is no
second formal copy of the model. The parts most likely to be wrong
here are the parts a scheduler model abstracts away - the boundary
sample at an awkward tempo, a span that ends exactly on a boundary,
swing standing inside its bar, a ramp across blocks, float32 order,
the worklet's cadence - and those are pinned by exact sample tests or
not at all. The maintenance cost is real and recurring: a Java
toolchain in CI for one model, a specification every later launch
decision must update in two places, and a skill this repository's
contributors and agents would have to keep, for a state machine of
eight independent tracks, one queue each, and two cross-track rules.
A model nobody maintains verifies a scheduler that no longer exists,
which is what the obligation warned of when it was written.

The decision is revisited, with a new ADR, where the shape changes
rather than where the code grows: lookahead scheduling against a
context clock, a second producer of launches, shared memory between
threads, external clock synchronization, capturing a performance into
the arrangement while it plays, or quantization settings that make a
track's boundary depend on another track's state. Any of those is
genuine concurrency or a genuinely coupled state space, and sampling
would then be the weaker claim it is not yet.

## Consequences

- The claims are sampled where they are not enumerated, and the
  verification files say so in those words. Two hundred scheduler
  interleavings and eighty engine ones, at a stated seed, are evidence
  and not a proof; a rare interleaving outside the generators' reach
  is possible, and the generators' limits are stated beside the
  propositions.
- Every later change to launching is verified by the same suite it
  ships in, with no second artifact to keep true. The price of that
  convenience is that the suite must keep being honest: a new command
  or boundary rule extends the generators and the enumeration in the
  same pull request, or the coverage quietly becomes a claim about a
  scheduler that no longer exists - the same failure, in the tests.
- Liveness is stated as construction and observation, not fairness: a
  bar always has a next, a playing engine always stands before a
  boundary, and renders enter bars. Nothing here proves a browser
  keeps calling the worklet, and no model of this code could.
- No new dependency, toolchain, or CI surface is bought. fast-check is
  already the property library, and the thirty-second timeout and
  stated seed rules already govern these tests.
