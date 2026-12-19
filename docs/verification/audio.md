# Verification — audio core

Overview and methods: [verification README](README.md).

## Audio core: DSP, drums, offline render, WAV

The pure sound engine of the M2 first slice (ADR 0015): chip voices, the
synthesized electronic kit, the mixer, send delay and reverb, the
master limiter, the offline render, the WAV encoder, and the 64
factory presets as data (`factory-presets.test.ts`: exactly 64, unique
names, slot order and categories, the four example names at their
slots, every preset built through the domain parsers; C4 states the
CLI shipping them). Randomized checks use seed
`20261220`. What none of this establishes, stated first: that playback
in a browser has no dropouts, that the tunings and the middle chip
character sound good, or anything about the sampled acoustic kit,
whose data a shell supplies and whose provenance is its own slice.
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


Performance, measured rather than claimed: on the development VM a
deliberately dense 130-second render (1533 chip notes three voices
deep, 512 drum hits, both sends at 40 percent, 48 kHz) took about
7 seconds, roughly nineteen times real time. That is an offline
number on one shared machine, not an audio-thread budget.
