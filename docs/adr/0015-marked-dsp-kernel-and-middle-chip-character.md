# ADR 0015: One marked DSP kernel, and the middle chip character

- Status: Accepted
- Date: 2026-12-20

## Context

`AGENTS.md` bans `let`, loops, and mutation, and says genuinely hot
DSP code that appears to need them is a discussion and an ADR first,
confined to a small, tested, clearly marked module whose public
surface is still pure. The sound engine is that case, and the numbers
say why. A render is per-sample state: oscillator phase, an LFSR, a
smoothing pole, delay lines, reverb combs, a limiter envelope. Three
minutes at 48 kHz is 8.6 million samples, several voices deep, plus
six mix buses. Stated immutably, each sample allocates a state object
and each buffer update copies, or the code contorts itself into
closed forms that break the moment an envelope, a feedback path, or a
limiter makes a sample depend on the one before it. Feedback is the
honest blocker: a delay line and a reverb comb are mutation of a
buffer by definition, and pretending otherwise would cost the
readability the conventions exist to protect.

The same slice has to decide what the chip sounds like. Full hardware
emulation (naive edges, aliasing, clicks, DC offset, one console's
quirks) is harsh in a pop mix and is somebody else's instrument. A
clean modern synth with square waves is not chiptune. The product
wants the middle, and wants it editable later without a rewrite.

## Decision

One kernel module, `packages/audio-core/src/kernel.ts`, may use
loops, `let`, and mutation of buffers it allocated itself. The lint
configuration names that one file and turns off exactly the four
functional rules the loops need; every other rule still applies
there, and no other file joins the block without its own ADR.

- The kernel's public surface is pure: immutable data in, a fresh
  buffer out, no state between calls, no clock, no ambient
  randomness. Seeds are arguments.
- Musical decisions stay outside it. Envelope, arpeggio, and vibrato
  parameters, waveform samples, drum recipes, mixer gains, swing,
  and the mapping from project percents to master numbers are pure
  functions and data in the modules around it. The kernel runs
  per-sample loops over what they state: a chip voice, a drum, the
  mixdown with delay, reverb, and limiter state, resampling, and the
  PCM byte loop.
- Playback and WAV export share this code. A worklet that renders in
  blocks drives the same voices and master section; if block state
  ever has to cross calls, it crosses as explicit data at the kernel
  surface, decided then.

The sound is the middle character, stated as typed data
(`DspCharacter`) with one adopted default, not constants buried in
oscillators:

- Authentic shape: pulse at 12.5, 25, 50, and 75 percent duty, the
  4-bit stepped triangle, 15-bit LFSR noise in long and short modes,
  4-bit volume quantization including velocity, and all expression
  (volume, pitch, and duty envelopes, arpeggio, vibrato) updating on
  60 Hz frame boundaries with no invented interpolation.
- The harsh part removed: polyBLEP band-limited pulse edges instead
  of high-note aliasing, centered pulses so no DC eats headroom, a
  millisecond of volume smoothing and a short note-end fade instead
  of clicks, a gentle per-voice lowpass, and a level rolloff above
  4 kHz so very high notes sit in a mix.
- Version 1 stores no character in the project, the binary, or JSON.
  A render takes it as an option and the default is what playback and
  export use, so a version 1 song sounds the same everywhere. The
  version 1 preset also has no noise-mode field, so long or short
  noise is a render-wide character choice for now. Making character
  a project or preset setting is a format version decision, with the
  typed data already here to carry it.

Two rendering rules the formats left to M2 are decided with it.
Swing delays an event that starts exactly on an odd sixteenth and
touches nothing else, so triplets and off-grid notes stay where their
author put them; a delayed note keeps its duration. Noise pitch is
an LFSR clock at sixteen times the note frequency, so pitch envelopes
sweep noise and a high noise note hisses.

The electronic drum kit is analog drum machine style synthesis, not
chip noise and not samples: a pitch-enveloped sine kick with a beater
click, a shell-and-noise snare, a clap of repeated noise bursts,
inharmonic square clusters through a highpass for hats and cymbals,
rim, three toms, and a shaker, as recipe data over one synthesizer.
Drum noise is seeded white noise, deliberately not the chip LFSR;
chip tracks keep theirs. A kit sound is a recipe or decoded sample
data behind one type, which is the seam the sampled acoustic kit
slots into without the renderer, mixer, or pattern knowing.

## Consequences

- A few minutes render offline in seconds, and the same code has a
  chance in an audio thread, which an allocating per-sample design
  would not. The cost is one module the functional rules do not
  fully judge; it is kept small, its surface is pure, and its
  behavior is pinned by the bounds, determinism, silence, and
  frequency tests rather than by inspection.
- The middle character will satisfy neither a hardware purist nor
  someone who wanted a clean synth. It is a product decision, stated
  in data, so a later editor can offer naive edges or smooth volume
  without touching the DSP - but only after a format decision says
  where the choice is stored.
- Exact-grid swing means a humanized, slightly off-grid sixteenth
  does not swing. Version 1 authoring is grid notation and piano
  roll snapping, so this is the predictable rule; a groove warp can
  supersede it by ADR if free timing ever matters more.
- Nothing here establishes that playback in a browser has no
  dropouts, or that the tunings are good. The first is listened to
  and measured with the worklet; the second is judged by ear from a
  kit and preset showcase, and the recipes are numbers, so judging
  them wrong is cheap.
