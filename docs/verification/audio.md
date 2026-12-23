# Verification — audio core

Overview and methods: [verification README](README.md).

## Audio core: DSP, drums, offline render, WAV

The pure sound engine of the M2 first slice (ADR 0015): chip voices, the
synthesized electronic kit, the mixer, send delay and reverb, the
master limiter, the offline render, the WAV encoder, and the 64
factory presets as data (`factory-presets.test.ts`: exactly 64, unique
names, slot order and categories, the four example names at their
slots, every preset built through the domain parsers; C4 states the
CLI shipping them), the WAV decoder (A8), and the acoustic kit's
names, contract, and pure assembly from supplied bytes (A9), and the
block engine a worklet will drive (ADR 0016): the compiled plan, the
pure transport, sample-exact blocks, and replacement while playing
(A10 to A13), and the AudioWorklet shell around it (ADR 0017, A14 and A15), and the
loop machine's core (ADR 0022 and 0023, A16 to A19): the pure
scheduler, the grid plan, the bar-quantized engine, and the worklet in
loop mode, all headless; the screen was W15 and W16 in
[web.md](web.md), and Loop is v2 work with no v1 interface
(ADR 0030), so these propositions are true of kept code, not of a
shipped mode.
Randomized checks use seed
`20261220`. What none of this establishes, stated first: that playback
in a browser has no dropouts, that the tunings and the middle chip
character sound good, or how the real acoustic samples sound: A20
reads the committed binaries for presence, hashes, and the
contract, and A9 states exactly what synthetic bytes do and do not
prove.
Those are listened to and measured separately; tests pin bounds,
timing, and identity, not taste or an audio thread.

### A1

Every oscillator sample is finite and inside -1 to 1 at any phase, duty, and
phase increment, band-limited or naive, stepped or smooth; the stepped
triangle has exactly 16 levels; every duty is centered, so no DC rides the
mix; a band-limited pulse passes through the midpoint at its edge where the
naive one has already jumped. Limits: phases and increments sampled, not
enumerated; no spectral measurement, so aliasing suppression is pinned at
the edge sample, not proved across the spectrum

**Method:** Property, 500 runs, plus examples

**Where:** `packages/audio-core/tests/oscillator.test.ts`

### A2

Expression is the frame data the author wrote: envelopes hold or loop from
the loop start, volume and velocity quantize to 4 bits together, pitch and
duty envelopes, arpeggio cycling, and vibrato silent before its delay and
jump-free at it, all at stated frames against stated frequencies. The seeded
LFSR never reaches zero, short mode cycles far sooner than long, and the
same seed is the same sequence. Limits: stated cases, not generated presets

**Method:** Examples

**Where:** `oscillator.test.ts`

### A3

Timing does not drift: an absolute tick converts to a sample within half a
sample of the exact rational position (the oracle written from PPQ and tempo
in the test), at any tempo, at four rates, out to bar 512. Swing delays an
exact odd sixteenth by the domain rule and touches no other position, and a
swung note in a render starts exactly the swung ticks later. Limits: one
tempo per song, as the domain states; no claim about a scheduler that does
not exist yet

**Method:** Property, 300 runs, plus examples

**Where:** `packages/audio-core/tests/render.test.ts`

### A4

A generated song - any voice and duty, pitches across the range, velocity,
volume, pan, both sends, a drum hit - renders finite and inside -1 to 1
after the limiter at 22050, 44100, and 48000 hertz, and rendering it again
is sample-identical, noise included. Limits, plainly: the generator states
one chip track and one hit in one bar, not any valid project; bounds for
denser songs rest on the limiter construction (its envelope is never below
the sample it judges) and the stated dense examples, not on this generator
reaching them

**Method:** Property, 40 runs

**Where:** `render.test.ts`

### A5

Silence in is silence out at the exact song-plus-tail length; mute, solo
over all eight states, constant-power pan, and volume do what they state; a
dry note leaves nothing behind it and delay and reverb sends plainly do; a
sounding kit nobody supplied is refused by name, and decoded sample data
slots into the same kit type, resampled to its stated length. Limits: effect
tails asserted present and bounded, not measured for decay time or quality

**Method:** Examples

**Where:** `render.test.ts`

### A6

All twelve electronic sounds render bounded, finite, nonzero, and
deterministic per sound; the kick is low and the hat bright by zero
crossings, open hat outlasts closed, crash outlasts snare. A4 from the chip
voice holds 220 periods in half a second and ends without a click step.
Limits: crossings and lengths, not a listening test; the recipes are judged
by ear from a showcase

**Method:** Examples, exhaustive over the twelve sounds

**Where:** `render.test.ts`

### A7

The WAV is the offline render: exact 44-byte 16-bit PCM header, rate,
channels, and frame count, and stated frames equal the render samples
quantized symmetrically; mismatched channels are refused as data. Limits:
stated frames, not every frame of a generated song; no claim about players
that want chunks beyond the canonical header

**Method:** Examples

**Where:** `render.test.ts`



### A8

The WAV decoder plays exactly what it states and refuses the rest by
name: stereo and mono 16-bit PCM decode with -32768 exactly -1 and
silence exactly zero, unknown chunks are skipped by length wherever
they stand (odd sizes and their pad included), extra `fmt ` bytes are
a writer's business, and bytes standing at an offset in a larger
buffer - what a file read gives - decode the same. Every refusal is
stated as data with its counts: too short, not RIFF, not WAVE, an
invalid or truncated RIFF, a truncated chunk header or chunk, more
chunks than the stated limit, a duplicated or missing `fmt ` or
`data`, a short `fmt `, a format code that is not PCM (float and
extensible included), a channel count that is not one or two, an
illegal rate, a bit depth that is not 16, an inconsistent block align,
and a partial frame, each rendered as a sentence naming the fix.
Arbitrary bytes never throw, and neither do near-miss files - a true
header over arbitrary chunks, which is where bounds bugs live - and
anything accepted is finite, inside -1 to 1, and channel-equal.
Encoding then decoding returns the stated frames within two 16-bit
steps at three rates, the encoder's 32767 scale and the decoder's
32768 stated rather than hidden. Limits: the fixture bytes are built
chunk by chunk from the RIFF layout, not by the production encoder,
so the examples do not share its bug, but no third-party WAV file is
in the suite; the fuzz generators sample hostile structure, they do
not enumerate it; float, 24-bit, and extensible files are refused,
not decoded, and widening the parser owes its own propositions

**Method:** Examples, fuzz property (500 runs), round-trip property
(200 runs), seed `20261220`

**Where:** `packages/audio-core/tests/wav-decode.test.ts`, synthetic
bytes from `wav-fixtures.ts`

### A9

The acoustic kit is data and a pure assembly: exactly the twelve
sounds in layout order, one `.wav` file named for each, and twelve
stereo 48000-hertz samples assemble into the kit type the renderer
already took, so a song that sounds the kit renders bounded,
deterministic, and resampled at another rate, and is still refused by
name where nobody supplied it. Assembly states every sample at the
one kit gain (`ACOUSTIC_KIT_GAIN_DB`, +4 decibels against the
electronic kit, decided on the measurements in issue #68), pinned
exactly: the fixture burst peaks at 24000/32768 in the file and at
that times the gain in the kit, on both channels. Every refusal is listed at once and
names the file to fix: a missing sound, undecodable bytes with the
decoder's own error inside, a wrong rate with both rates stated, mono,
empty, and all silence. Limits, stated plainly because they are the
point: no bundled binary is read here. The samples are synthetic
bursts, so this establishes the decoder, the contract, and the
wiring, and nothing about the real assets - those are A20, the
asset-presence test that landed with the binaries in the repository,
and a conditional test that passes by skipping was refused on
purpose

**Method:** Examples, exhaustive over the twelve sounds

**Where:** `packages/audio-core/tests/acoustic-kit.test.ts`

### A10

Blocks are the offline render, sample for sample, with no tolerance:
the dense song (swing that overtakes a neighbor, chords, both sends, a
hot limiter, electronic drums), a noise song, and a resampled stereo
sampled kit render identical in blocks of 127, 128, 129, 1000, 4096,
65536, and the whole song, and at a generated block size from 1 to
5000 frames, tempo, and swing. The auditioned sound is pinned by
hashes over the exact float bits, captured from the whole-buffer
renderer before any block code existed, for those three songs, one
chip note, and one electronic drum: the refactor changed how a render
is driven and no sample of what it sounds like. A block whose channels
disagree or that states no frames is refused as data, a sounding kit
nobody supplied is refused at creation, replacement, and asset change,
and mute and solo stand in the plan itself. Limits: the generated
songs are one bar at 8000 hertz, the dense cases are stated rather
than generated, and sample equality is against this engine's own
offline driver - the golden hashes are the independent anchor, and
they cover the stated songs, not every valid project

**Method:** Examples, plus property (25 runs, seed `20261220`)

**Where:** `packages/audio-core/tests/engine.test.ts`, fixtures in
`engine-fixtures.ts`

### A11

The transport is where, never what sounds: stopped at a cue, playing,
and paused, play from the cue, pause in place, resume, stop back to
the cue, a seek to the exact sample the absolute tick states with the
cue moved, the song end a legal cue and past it refused with both
numbers, a loop only as a nonempty range inside the song and checked
again against a shorter one, repeated commands idempotent, and a
fractional playhead tick derived from the absolute sample. Limits:
stated cases at one tempo where a tick is a whole number of samples;
awkward-tempo conversion itself is A3

**Method:** Examples

**Where:** `packages/audio-core/tests/transport.test.ts`

### A12

Transport over sound: silence while stopped; pause freezes voices,
effect lines, and the limiter so the resumed render is the
uninterrupted one sample for sample; the song plus its stated tail
ends once, stops at the cue, and silences the rest of the block; a
loop no quantum divides wraps sample-accurately inside a block, each
dry pass identical and a note ringing across the loop end cut there;
a position past the range runs on to the end instead of looping; a
seek retriggers nothing that started earlier and sounds what starts
there, against a reference song that never had the earlier note; stop
clears tails so playing again is the render from the cue. Limits:
effect tails across a loop are kept by construction and not measured
here - the loop passes asserted identical are dry on purpose - and no
claim about clicks at a cut, which is listened to in a browser

**Method:** Examples

**Where:** `engine.test.ts`

### A13

Replacing the project while playing, at the stated boundary: nothing
changes until a block is rendered, the waiting plan takes effect at
that boundary and is reported once, a sounding note is exactly what it
would have been until the new song's first event, events behind the
playhead do not retrigger, a mute edit silences what has not started,
a tempo change keeps the musical position in ticks, a song that ends
behind the playhead stops plainly and drops its stale loop, and a plan
compiled at another rate is refused by both rates. A plan survives
structured clone and renders the same samples, which is the worklet
boundary tested without a browser, and a plan revision is a whole
number from zero or a refusal. Limits: one replacement at a time in
stated cases, not generated interleavings of edits, transport, and
launches - that state space is M4's, with the model-checking decision
the obligations owe; structured clone in Node is the same algorithm a
browser states, but no browser has carried a plan yet

**Method:** Examples

**Where:** `engine.test.ts`

### A14

The worklet shell means what the core states, and a browser runs it.
In Node: silence and no messages before a plan, the first plan applied
by revision, a replacement held to the next block and named, a plan at
another rate refused by revision and both rates, positions whole at
the stated context frame and reported ten times a second rather than
per quantum, stop back at the cue, and the counter clamping the tail
to the last bar. In headless Chromium (Chrome 160, the static export
served as plain files, 2026-12-20): the page loads the example song
through the public JSON parser, play fetches all twelve samples,
registers the worklet, and runs the context at 44100 hertz; the
counter advanced 001.2 to 002.3 to 004.1 over six seconds at 132 BPM,
an analyser tapped on the worklet node measured non-silent output in
every one of 58 windows (RMS at most 0.166), stop returned the counter
to 001.1, and the only console error was a missing favicon. Limits,
plainly: headless audio is not audible sound - dropouts under load,
real latency (the headless context stated 10 ms base, 30 ms output,
which measures the harness, not hardware), Safari and Firefox,
background tabs, and a full song to its end are all unchecked, and
the analyser proves the output is not silence, not that it is the
right samples; that identity is A10 in Node, over the same core the
bundle compiles

**Method:** Examples in Node, plus a stated headless browser check

**Where:** `apps/web/tests/worklet-core.test.ts`; the browser check is
stated here; the committed smoke test (W19, ADR 0026) now repeats
the worklet sounding in a browser, in CI once its workflow step lands

### A15

A page that cannot carry a worklet is refused by name before any
audio API is touched, never by a platform property error. A file
page and an insecure origin (plain HTTP anywhere but `localhost`,
the `http://[::]:8000` a local server prints included) name the
remedy - HTTPS, or `http://localhost` - whatever the browser
carries, and a secure page distinguishes no Web Audio from Web
Audio without a worklet. The shell observes protocol, origin,
secure context, and the worklet on the context's prototype without
constructing a context. Limits: the judgment and its words are
tested in Node over observed facts; no browser check has yet stood
on an insecure origin to watch the message appear, and a file page
may refuse earlier, at fetching the song, in the fetch's words

**Method:** Examples

**Where:** `apps/web/tests/audio-support.test.ts`

### A16

The loop scheduler cannot tear a bar because it never sees a sample
(ADR 0022): a launch, a stop, a cancel, a scene, and stop-all only
queue, the last command before a boundary wins, launching the clip
already playing queues its restart, a scene queues all eight tracks in
the one value returned with an empty slot as a stop and is refused
whole where it does not exist, a clip's phase is its launch bar at its
own length, performance mute and solo stand over all eight tracks, a
stop arms what would have sounded next, and an edit stops a removed
clip, keeps a resized clip's launch, and clears a queue whose clip is
gone. One track is enumerated whole - three playing states, four
queues, five commands, sixty cases - and generated interleavings of
commands, boundaries, stops, and edits between two catalogs judge the
transition propositions at every step beside the invariants, the
generator judged in the test itself for boundaries crossed and
refusals stated, the same interleaving twice the same performance.
Limits: the enumeration is one track but for its launch bar and mixer,
the interleavings are sampled at a stated seed and not a proof, and
the catalogs are stated rather than generated projects; ADR 0023
states why this and not a model checker

**Method:** Examples, exhaustive enumeration, stateful property (200
runs, seed `20261220`)

**Where:** `packages/audio-core/tests/loop-performance.test.ts`

### A17

A boundary is a sample. A loop plan holds the clips the scenes assign
and no others, eight tracks, the project mixer as a seed, and survives
structured clone rendering the same samples; a sounding kit nobody
supplied, an invalid block, another rate, and a clip in no scene are
refused by name. Silence stopped and silence playing nothing, the bars
still passing; a launch at an awkward tempo lands on the exact sample
the absolute tick states, silent before it and sample for sample the
clip from bar zero after it; a launch queued at either end of a bar,
or standing on the boundary not yet rendered, is the same performance;
a two-bar clip loops at its own length from its launch; a scene switch
is atomic at the boundary, the empty slot stopping its track, and
nothing has switched a frame before it; and the position states bar,
samples, fractional tick, phase, queue, and a waiting edit. Limits:
one meter and dry cases for the exact comparisons, the awkward tempo
one stated case beside A3's conversion property, and no browser, so
message and output latency are unmeasured

**Method:** Examples, exact sample comparison

**Where:** `packages/audio-core/tests/loop-engine.test.ts`

### A18

Voices, transport, and edits at a switch: a held chip note is released
over the kernel's three milliseconds at the boundary and a dry track
is silent after it, a crash that started inside the bar rings out past
a stop and wet tails keep ringing, performance mute and solo are a
ramped gain stage immediate in the bar with the clip playing on
underneath at its phase, pause freezes sample for sample and stop arms
the band so playing again is the first performance exactly, an edit
lands on the next bar and never inside the bar it arrived in, a clip an
edit removed stops there, a tempo change re-anchors on its boundary,
and an edit while stopped stands at once. A scripted performance - a
scene, a launch and a mute at moments no quantum divides, stop-all,
and another scene - is the same samples at block sizes of 1, 127, 128,
129, 1000, and longer than the performance, finite and bounded, and
the arrangement's golden hashes in A10 did not move for the kernel's
level stage. Limits: a release and a ramp asserted by silence after
them and sound before, not listened to, so no claim that a switch is
inaudible on real hardware; one script, stated, beside the generated
interleavings of A19

**Method:** Examples, exact sample comparison at stated block sizes

**Where:** `loop-engine.test.ts`; the golden hashes in `engine.test.ts`

### A19

Generated interleavings over the engine and sound - transport,
launches, scenes, stops, mute and solo, edits of tempo and grid, and
renders of generated lengths and block sizes, refusals included -
never move what plays outside a bar entered, stay finite and bounded,
and leave a playing engine inside a bar with a next boundary ahead of
it, the generator judged for boundaries, edits, and refusals reached.
In the worklet core, a loop plan enters the mode stopped, a scene arms
and the bar it lands on is reported as the performance whole at the
stated context frame, an edit is held to its boundary and named by its
revision when it lands, a command for the mode not sounding says
nothing, an arrangement plan leaves loop mode stopped, and a refusal
is the engine's own data. Limits, plainly: sampled interleavings at a
stated seed over one fixture project at 8000 hertz, not a proof and
not every valid project; the shell cases are Node, with an empty preset
slot on purpose; the screen and its one headless browser check are W15
and W16 in [web.md](web.md), and dropouts, latency, clicks as heard,
and Safari are unchecked. M4 is not done until it is listened to

**Method:** Stateful property (80 runs, seed `20261220`), examples in
Node

**Where:** `loop-engine.test.ts`, `apps/web/tests/worklet-loop.test.ts`

### A20

The committed acoustic samples themselves, read from their one home
in the repository: exactly the twelve stated WAV files beside their
manifest and nothing else, every file's SHA-256 as its manifest entry
states it (the hashes read from the provenance document, so a sample
changed without its entry changing in the same change is the drift
caught), the twelve assembled whole through the one contract of A9,
and each decoded to a sounding one-shot - stereo 16-bit PCM at 48000
hertz, channels one length, past a tenth of a second, peaking audibly
and below clipping. A clean clone with a missing, corrupt, or quietly
replaced sample fails here rather than at a listener, in the ordinary
suite CI runs, with no conditional skip. Limits: presence, identity,
and the contract, not sound - that the kit is balanced, the derived
mid tom convinces, or the clap's room sits with the kit is the
maintainer's audition, and a CI render sounding the real kit through
the CLI is still owed (obligations)

**Method:** Examples over the real binaries, 4 tests

**Where:** `packages/audio-core/tests/acoustic-assets.test.ts`

### A21

A note held by hand is the kernel voice itself (ADR 0034): before
its release, the whole-buffer render sample for sample at the one
audition gain, in both channels, the same samples at any block size
limiter included, and added to what an engine rendered where a block
with no hand over it is touched not at all. A long hold adds no rule
- a last envelope frame stands, a loop loops, an envelope ending at
zero stays silent under the key, all judged two seconds in, past
every fixed buffer. A release fades over its stated twelve
milliseconds to exact silence and a name nobody holds says nothing;
sixteen held voices cap the hand, the oldest released rather than
cut, a retrigger fading under its successor, all notes off letting
every press go, and a flood of commands between quanta bounded held
and releasing alike. Sixteen full squares in phase stand under the
audition bus ceiling and finite, one note unducked, and a limiter
ducked by a chord does not duck the next note after silence. In the
worklet core a press before a plan says nothing, a held note sounds
over a stopped transport, a playing song plus a hand under full
scale is the sum sample for sample, a plan edit and a stop never cut
it, and an engine a hand has left is itself again. Limits, plainly:
Node at 8000 hertz over stated presets and one fixture song, not a
browser - the quantum a press lands in, output latency, clicks as
heard, a loud song and a chord meeting the edge clamp, and whether
twelve milliseconds feels like a key are unmeasured and unheard, and
no screen holds a note until the keyboards adopt the API

**Method:** Examples in Node, 16 tests

**Where:** `packages/audio-core/tests/audition.test.ts`,
`apps/web/tests/worklet-held-audition.test.ts`

Performance, measured rather than claimed: on the development VM a
deliberately dense 130-second render (1533 chip notes three voices
deep, 512 drum hits, both sends at 40 percent, 48 kHz) took about
7 seconds, roughly nineteen times real time. The block engine, warmed
on the same VM in 128-frame blocks: the dense test song about 0.11
milliseconds a block on average and 0.30 at the 99th percentile, 32
simultaneous chip voices about 0.46 and 0.83, against a 2.67
millisecond quantum at 48 kHz, with occasional shared-machine spikes
past it. Those are headless numbers on one shared machine, not a
browser, not a dropout claim, and not a latency measurement.

The loop engine is unmeasured, in Node and in a browser: a block
scans the standing bar's events of every playing clip, and a dense
clip of thousands of notes in one bar is the named case to measure
before a cursor is kept a track.
