# Verification — obligations

Overview and methods: [verification README](README.md).

## Obligations of the slices that come next

Each of these lands with the behavior it verifies, in the same pull
request, and updates these files from obligation to proposition with
its method, seed, and limits. Shipping the behavior without the
proposition is an incomplete change, in the same way as shipping it
with a document made false.

### M2 sound engine, remaining

The pure core's propositions are A1 to A13 in [audio.md](audio.md) - A10 to
A13 the block engine of ADR 0016, sample-exact blocks, the pure
transport, and replacement while playing, all headless - and the
CLI render surface is C5 in [cli.md](cli.md). The WAV decoder, the acoustic
kit's contract and assembly, and `kvadrat render` exist and are checked with
synthetic bytes only. Still owed by the slices
that finish M2: the sampled acoustic kit's binaries themselves, committed by
the maintainer with provenance recorded per asset, and - in the same change
that lands them, not before - an asset test stating all twelve files present,
stereo 16-bit PCM at 48000 hertz, audible, bounded, and of sane length, plus
a CI render smoke test; until then no test reads a real sample and a checkout
without them refuses an acoustic render by name, which is stated behavior
and not verification of the assets. Also owed: the kit and the factory
presets judged by ear through this DSP (they render, and
the set is checked as data, but levels and decays are a draft for audition,
not a listening result), browser playback listened
to and measured for dropouts, latency, and CPU (live blocks are decided
and the pure engine exists, ADR 0016, but no AudioWorklet shell or page
runs it, so nothing about a browser, a quantum under garbage
collection, worklet bundling under static export, or clicks at a loop
cut is established). The original obligation, kept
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

Undo, redo, autosave, and the pure file operations landed as W1 to W3 in
[web.md](web.md), arrange geometry and gesture properties as W4 to W7,
and the arrange screen was driven once in headless Chromium as W8.
Still owed by the UI slices: committed Playwright smoke tests for the
paths that matter, so CI repeats what W8 did by hand - the browser
storage, picker, download, lossy export offer, and live plan-revision
effects included, and what W10 did for the piano roll (marquee,
resize edges, the velocity drag, a trimmed window, and an unplaced
clip included) and what W12 did for the drums (a trimmed window, an
unplaced pattern, a refused sampled kit, and paging included) and
what W14 did for the presets (a 128-frame envelope, Escape mid-drag,
and a full project included) - plus a non-Canvas way to read and
select a note, and a real-browser listening check. Step sequencer
geometry landed as W11 and the pure preset layer as W13; the
envelope surface is SVG with a numeric route to the same frames, so
it owes no non-Canvas route of its own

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
