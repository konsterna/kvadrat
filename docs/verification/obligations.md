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
synthetic bytes, and the committed binaries themselves are now read
by the asset-presence test (A20: all twelve files present beside
their manifest, each SHA-256 as stated, stereo 16-bit PCM at 48000
hertz, audible, unclipped, of sane length, assembled whole through
the one contract). Still owed by the slices that finish M2: a CI
render smoke test sounding the real kit through the CLI, which the
asset test is not. Also owed: the kit and the factory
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
The committed smoke test landed as W19 (ADR 0026, the DevTools
protocol with no dependency, not the Playwright named here before):
the demo opening, the arrangement sounding, an edit with undo and
redo, the autosave over a reload, and no page (its loop path
retired with the mode, ADR 0030)
error, with the exact CI step stated in W19 and owed to the workflow
before CI may be claimed to repeat it. Still owed, and not repeated
by that narrow run: what W8 did by hand past those paths - drags and
trims, the picker, download, lossy export offer, and live
plan-revision effects - and what W10 did for the piano roll (marquee,
resize edges, the velocity drag, a trimmed window, and an unplaced
clip included) and what W12 did for the drums (a trimmed window, an
unplaced pattern, a refused sampled kit, and paging included) and
what W14 did for the presets (a 128-frame envelope, Escape mid-drag,
and a full project included) - plus a non-Canvas way to read and
select a note, and a real-browser listening check. Step sequencer
geometry landed as W11 and the pure preset layer as W13; the
envelope surface is SVG with a numeric route to the same frames, so
it owes no non-Canvas route of its own

### The four-mode shell, in a browser (W27 to W29)

ADR 0030's readings are pure (W27, W28) and its visual language is
construction (W29). Still owed, in the committed smoke run or a
stated one-off: mode selection at the far left with exactly four
modes and no scene surface reachable, the song transport present in
Song and absent elsewhere, song playback measured non-silent in Song
and silent after leaving it, a segmented control walked by arrow key
with `aria-checked` read back, a toggle's LED and `aria-pressed`
agreeing both ways, and the smoke run's retired loop path removed
rather than pressed. A person's eyes on fill and LED legibility are
owed beside it

### M4 loop machine (v2, the performance axis)

The core landed as A16 to A19 in [audio.md](audio.md): the pure
scheduler enumerated where it is finite and driven by generated
interleavings where it is not, the boundary sample and a scripted
performance exact at any block size, voices and edits accounted for at
a switch, and the worklet core in loop mode, all headless. The
model-checking decision this section owed was taken with an ADR either
way, as stated: [ADR 0023](../adr/0023-stateful-testing-over-tla-plus-for-the-loop-scheduler.md)
refuses a TLA+ model for a scheduler with one thread, no shared
memory, and eight independent tracks, states what exhaustive model
checking would have added and what it would not have touched, and names
the shape changes that revisit it - lookahead scheduling, a second
producer, shared memory, external clock, capture while playing, or
coupled quantization. The screen landed as W15 and
W16 in [web.md](web.md) and was then taken out of the interface
(ADR 0030: four composition modes in v1, performance a separate
axis in v2 beside imported samples, scenes reserved). W15, W16, and
the loop paths in W19 and W26 are true of the code and those runs,
not of v1, and no v1 obligation rests on them. Still owed by the v2
slice that finishes M4, framed as compose versus perform and never
a fifth hierarchy tab: the listening no test establishes -
whether a switch is inaudible on real hardware, whether three
milliseconds is the right release and five the right mute ramp,
dropouts under load, message and output latency, touch, and Safari -
beside a measurement of a dense clip in one bar, which the engine scans
a block at a time. Acceptance is audible, and headless non-silence is
not it. The
original obligation, kept for the record: the scheduler is the one
place a model checker may earn its keep, and the decision is taken
then, with an ADR either way. The claims are concurrency claims, which
example and property tests sample badly: a launch requested at any
moment applies at a bar boundary and never tears a bar, a scene switch
is atomic across tracks, an edit during playback takes effect at a
defined boundary with sounding notes accounted for, and no
interleaving of transport, launch, and edit leaves the engine in a
state with no next bar. **TLA+ is considered at M4 for exactly this**,
against the cheaper alternative of a stateful model in fast-check with
generated interleavings; the question is whether the scheduler's state
space is small and subtle enough that exhaustive model checking finds
what sampling would miss, and whether anyone will keep the model true
afterward. A model nobody maintains verifies a scheduler that no
longer exists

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
