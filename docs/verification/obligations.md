# Verification — obligations

Overview and methods: [verification README](README.md).

## Obligations of the slices that come next

Each of these lands with the behavior it verifies, in the same pull
request, and updates these files from obligation to proposition with
its method, seed, and limits. Shipping the behavior without the
proposition is an incomplete change, in the same way as shipping it
with a document made false.

### M2 sound engine, remaining

The pure core's propositions are A1 to A7 in [audio.md](audio.md). Still owed by the slices
that finish M2: the sampled acoustic kit's provenance and its sounds bounded
and present (the kit does not exist; a render that sounds it is refused by
name), the factory presets judged by ear through this DSP (they render, and
the set is checked as data, but levels and decays are a draft for audition,
not a listening result), a WAV surface a user can reach (the encoder is pure
core only; no CLI command or UI exposes it), and browser playback listened
to and measured for dropouts, latency, and CPU (no AudioWorklet exists, and
pre-render versus live blocks is undecided). The original obligation, kept
for the record: DSP bounds: no `NaN`, no infinity, no sample outside the
documented range after the master limiter, for any valid project, at more
than one sample rate. Determinism: the same project, sample rate, and seed
give the same samples, noise included. Silence in, silence out where that
should hold. Timing computed from absolute position does not drift over a
long song at awkward tempos, swing included. The WAV samples equal the
offline render samples, header and frame count exact. None of this
establishes that playback in a browser has no dropouts; that is listened to
and measured separately

### M3 editing UI

Undo and redo over command sequences: undoing an accepted command returns
the snapshot before it, redoing returns the one after, a new command after
undo discards the redo branch, stated statefully over the same generator
shape as S1. Geometry properties where they fit (pixel to tick to pixel,
snapping never moving a tick the domain would refuse), autosave loading what
it wrote or refusing it by name, and Playwright smoke tests for the paths
that matter

### M4 loop machine

The scheduler is the one place a model checker may earn its keep, and the
decision is taken then, with an ADR either way. The claims are concurrency
claims, which example and property tests sample badly: a launch requested at
any moment applies at a bar boundary and never tears a bar, a scene switch
is atomic across tracks, an edit during playback takes effect at a defined
boundary with sounding notes accounted for, and no interleaving of
transport, launch, and edit leaves the engine in a state with no next bar.
**TLA+ is considered at M4 for exactly this**, against the cheaper
alternative of a stateful model in fast-check with generated interleavings;
the question is whether the scheduler's state space is small and subtle
enough that exhaustive model checking finds what sampling would miss, and
whether anyone will keep the model true afterward. A model nobody maintains
verifies a scheduler that no longer exists

### Periodic, not per pull request

Mutation testing over the pure packages, weekly or manual, never a
per-pull-request gate: it is slow, its survivors need triage by a person,
and a mutation score chased as a number produces tests written to kill
mutants rather than to state behavior. Its use here is the honest one,
finding assertions that execute code without constraining it, especially in
the oracles in these files. A tool is chosen then, with the usual dependency
justification, and survivors are reported as a list to judge, not a
threshold to game. Longer fuzz campaigns over the binary and JSON parsers
belong on the same schedule, with any counterexample reduced into the
ordinary suite
