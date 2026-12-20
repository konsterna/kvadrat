---
name: audio-core
description: Work on Kvadrat sound - pure chip DSP, presets, drum kits, mixer and effects, the AudioWorklet shell, scheduling, and offline WAV export. Use before touching packages/audio-core or web audio code.
---

# Audio core

Read [AGENTS.md](../../../AGENTS.md) first; it is canonical.

The central rule: **one DSP, two drivers.** Playback and WAV export run
the same pure rendering code, so the file matches what playback sounds
like. A second implementation for export, or export-only fixes, are not
acceptable.

## Layers

- `packages/audio-core` is pure: oscillators, envelopes, arpeggio,
  vibrato, drum synthesis, mixing math, delay, reverb, limiter, and
  rendering a project or a block to samples. No Web Audio, no DOM, no
  React, no clock, no file I/O. Sample rate, block size, and any seed
  are arguments.
- The AudioWorklet is a thin shell in `apps/web` (ADR 0017): the
  pure engine and its typed protocol exist (ADR 0016, `plan.ts`,
  `transport.ts`, `engine.ts`, `protocol.ts` in the core). The shell
  holds an engine, applies `WorkletCommand` messages between quanta,
  and hands the browser's own output buffers to `renderEngineBlock` -
  the block size is the buffers' length, never an assumed 128. No
  domain rules and no DSP decisions in the worklet.
- The engine lives outside React. React sends commands and reads coarse
  state (playing or stopped, current section). The playhead and other
  per-frame values are read directly by drawing code, never stored in
  React state.
- No `SharedArrayBuffer`. Communication is messages and transferable
  buffers, so plain static hosting works.
- A held note is the kernel chip voice with no written end, pure core
  data in `audition.ts` beside either engine (ADR 0034): the preset
  alone at the one audition gain, a bus limiter of its own, a cap, and
  a twelve-millisecond release fade. ADR 0019's fixed buffer stays for
  one-shot clicks. A screen that holds presses owes `allNotesOff` on
  close and lost focus; do not add a release stage, a borrowed track,
  or a second synthesizer for a keyboard.

## DSP conventions

- Units in every documentation comment: samples, seconds, hertz, ticks,
  linear gain or decibels. Branded types where confusing two numbers is
  plausible.
- Deterministic: same project, sample rate, and seed give the same
  samples. Noise comes from a seeded LFSR state carried in the render
  state, never from ambient randomness.
- Bounded: no NaN, no infinity, no sample outside the documented range
  after the master limiter, for any valid project. That is a property
  test, not a hope.
- Sample-rate independence: envelopes, filters, delay times, and LFSR
  rates are derived from the sample rate, not tuned for one rate and
  hoped for at another. Test at more than one rate.
- Chip character is specified, not accidental: pulse duty 12.5, 25, 50,
  and 75 percent, stepped triangle, LFSR noise, 4-bit volume
  quantization. Aliasing and stepping that are part of the sound are
  documented as such; clicks at note boundaries, DC offset, and zipper
  noise are defects unless the specification says otherwise.
- State is explicit and immutable at the public surface: a render step
  takes state and returns samples plus next state. If profiling shows a
  genuinely hot inner loop needs mutation, that is a discussion and an
  ADR first, confined to a small tested module with a pure surface. Do
  not optimize on suspicion; measure first and record the numbers.
- No allocation storms in the audio thread: preallocate in the shell,
  avoid per-sample objects and closures, and keep garbage collection out
  of the render quantum as far as the design allows.

## Transport and timing

- Musical time is ticks (PPQ 480); audio time is samples. Conversion
  happens in one place, is tested at awkward tempos, and does not drift
  over a long song: compute from absolute position rather than
  accumulating rounded increments.
- Clip and scene launching is quantized to the bar. A launch requested
  late applies at the next boundary; it never tears a bar or glitches.
- Edits during playback apply as a new immutable plan at the next
  block boundary (ADR 0016): sounding voices finish under the snapshot
  they started under, events behind the playhead never retrigger, and
  the tests in `engine.test.ts` pin it. Do not re-decide this in a
  shell.
- Swing is a timing rule in the core, shared by playback, export, and
  any display that shows effective positions.
- Placement boundaries are already decided in the domain
  ([ADR 0011](../../../docs/adr/0011-free-clip-placement-canonical-arrangement.md))
  and the renderer must not re-decide them: a note or drum hit sounds
  if and only if its clip-relative start is in the placement's
  half-open window `[offset, offset + length)`, a sounding note is
  truncated at the placement end, a drum hit in the window rings out
  past it, and a note starting before `offset` is silent. Effect
  tails are a separate question from note truncation; do not conflate
  them.

## Drums and samples

- Two built-in kits, sampled acoustic and synthesized electronic, with
  identical sound layouts: switching kits never changes the pattern.
  See [ADR 0009](../../../docs/adr/0009-two-drum-kits-identical-layout.md).
- Every bundled sample has recorded provenance and license before it is
  committed. No sample of unknown origin, however good it sounds. The
  acoustic binaries are committed by the maintainer separately from the
  code that reads them; never claim they have landed in a checkout you
  have not checked, and never make a test pass by skipping their
  absence. The suite is synthetic until an asset-presence test lands
  with the binaries.
- Reading audio files is shell work; parsing their bytes is not. The
  pure WAV decoder and the acoustic kit's names, contract (stereo
  16-bit PCM at 48000 hertz, audible), and assembly live in the core,
  so every shell supplies the same kit or refuses it in the same words.
  A bundled asset at the wrong rate is refused by name, never resampled
  quietly, however capable the renderer is.

## WAV export

- Offline render through the same core, then a pure WAV encoder. The
  CLI surface is `kvadrat render`: fixed 48000 hertz, default character,
  seed, and two-second tail, no options until a surface needs them as a
  stated decision. Kit assets are read only where the renderer states
  the need by refusing the unsupplied kit; a shell never restates
  audibility to guess.
  Document sample rate, bit depth, channel count, tail handling for
  delay and reverb, and whether the limiter is applied. Test the header
  and the exact frame count.
- Consistency test: the WAV samples equal the offline render samples for
  the same project and settings.

## Tests and verification

- Unit tests for oscillators, envelopes, and effects against known
  values; properties for bounds, determinism, and silence in, silence
  out where that should hold.
- Golden renders only for short, stable cases, with a written reason
  when a golden file changes. A changed golden file is a sound change
  and is reviewed as one.
- Browser verification is separate from tests: play the demo or test
  song in a real browser, state the browser, and report dropouts,
  latency, and CPU honestly. "Tests pass" does not establish that
  playback is clean.
- The proposition list, in the same pull request.
  [docs/verification/](../../../docs/verification/README.md) names what M2
  owes: bounds (no NaN, no infinity, nothing outside the documented
  range after the limiter, for any valid project, at more than one
  sample rate), determinism including noise, silence in and out,
  timing from absolute position not drifting over a long song at
  awkward tempos, and WAV samples equal to the offline render. The
  loop scheduler's claims are concurrency claims (a launch never tears
  a bar, a scene switch is atomic, an edit lands at a defined
  boundary), and TLA+ was considered there against stateful fast-check
  interleavings and refused (ADR 0023): one thread, no shared memory,
  eight independent tracks, and the likely defects in the sample
  arithmetic a model abstracts away. A new launch command or boundary
  rule extends the enumeration and the generators in the same change,
  and the shape changes ADR 0023 names - lookahead, a second producer,
  shared memory, external clock, capture, coupled quantization -
  revisit the decision rather than stretching the sampling. Loop
  boundaries are already decided (ADR 0022) and a shell must not
  re-decide them: commands queue, a bar boundary sample applies, an
  empty scene slot stops its track, chip voices release at a switch
  while drums and tails ring, performance mute is a ramped gain stage
  never written into the project, and an edit while playing lands on
  the next bar.

## Done means

`pnpm verify` passes, playback and export still share one DSP, timing
and bounds properties hold, and the pull request states what was
listened to or measured, in which browser, and what was not checked.
