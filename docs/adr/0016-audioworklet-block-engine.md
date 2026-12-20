# ADR 0016: A block engine for the AudioWorklet, one kernel for playback and export

- Status: Accepted
- Date: 2026-12-20

## Context

M2's remaining acceptance is the demo song playing in a real browser
without dropouts. ADR 0015 left one question open on purpose: whether
the worklet pre-renders or renders live blocks, and what crosses calls
if block state has to. The maintainer chose live block DSP in an
AudioWorklet. The forces around that choice:

- One DSP, two drivers. A second implementation for playback, or
  playback that pre-renders a whole song into a buffer, either drifts
  from the export or makes every edit a re-render and every loop a
  buffer question. The offline renderer that exists synthesizes each
  event whole and mixes whole buffers, which no audio thread can do a
  quantum at a time: a two-second note starting inside a 128-frame
  block is 96000 samples of work in a 2.7 millisecond budget.
- The auditioned sound is already judged. However the driving changes,
  the samples must not, and "sounds the same" has to be a test, not an
  impression. Float32 addition is not associative, a swung event can
  overtake its neighbor, the reverb lines are indexed from an absolute
  count, and a voice stored in a `Float32Array` was rounded before the
  mix saw it: each of those is a place a careless block render becomes
  a different sound in the last bit.
- No `SharedArrayBuffer`, by standing rule, so plain static hosting
  works. The thread boundary is messages.
- Edits happen while playing, and M4 will launch clips quantized to
  the bar over this same engine. What an edit does to sounding notes,
  and where a quantized boundary could later stand, are decided now
  or paid for later.
- The sampled kit is megabytes of buffers. A plan sent on every edit
  must not carry it.

## Decision

A project compiles, on whatever thread edits it, into an immutable
`RenderPlan` (`packages/audio-core/src/plan.ts`): placement
boundaries, swing from absolute ticks, mute and solo, mixer gains and
sends, per-event seeds, and the master section as numbers, all decided
once. Events stand in start-sample order for a scheduler cursor, each
carrying its plan order for the mix, its track, and nothing but plain
cloneable data - presets shared by reference, drum hits naming a sound
rather than carrying a kit. Kits are assets supplied beside the plan,
once. The whole plan is fed ahead by construction: there is no
lookahead timer, no event streaming, and no block that waits on another
thread to know what sounds next. A plan is bounded by the domain's own
limits and is descriptors, not samples, so sending it whole on an edit
is the simple thing that is also fast enough; streaming events would
buy nothing but a second scheduler to keep in step.

The kernel renders blocks. Voices - chip, synthesized drum, sampled
drum - and the master section are explicit state threaded from block
to block, advanced in place inside the one marked kernel module
(ADR 0015). They are linear values, stated plainly: a state kept from
before a block is not a snapshot to render again. The whole-buffer
synthesizers remain as those same voices run to their end, and the
offline render is this engine driven in larger blocks into spans of
its output. There is no second renderer. Sample-exactness is by
construction, not tolerance: voices round to float32 where the old
buffers did, the mix adds voices in plan order at every sample, effect
lines keep their absolute indexing, and a resampled drum is computed
from its absolute index. The tests hold block sizes from 1 to the
whole song sample-identical to the offline render, and pin the
auditioned sound by hashes captured before any block code existed.

The transport is a pure algebraic data type
(`transport.ts`): stopped at a cue, playing, or paused, each with its
loop, positions in absolute samples and ticks derived in one step,
never accumulated. The engine (`engine.ts`) states what commands do
to sound, once:

- Pause freezes voices, effect lines, and the limiter exactly;
  resuming is the uninterrupted render sample for sample. Stop clears
  everything and returns to the cue.
- A seek clears voices and tails. What started earlier does not
  retrigger - a note is triggered by its start or not at all, as a
  placement already decided - and what starts at the new position
  sounds.
- A loop range wraps sample-accurately inside a block, however the
  quantum divides it. Voices are cut at the loop end; effect lines
  keep ringing, as a delay does. A position at or past the loop end
  does not loop: playback runs on to the end.
- Playback ends where an export does, the song plus its stated tail,
  then stops at the cue and reports it.
- A replacement plan waits whole and takes effect at the next block
  boundary, never inside a block and never at a moment a message
  happened to arrive; a second edit before that boundary replaces the
  waiting plan, so a revision can be skipped and never heard. The
  musical position is kept in ticks, so a tempo change moves the
  sample and not the music. Voices already sounding finish under the
  snapshot they started under: an edit governs what starts next, a
  held note is never cut by a keystroke, and a mute edit silences the
  events not yet started while a ringing note rings out - stated,
  because it is a behavior a user can hear. Effect lines keep ringing
  where the master section is unchanged and are rebuilt where the edit
  stated a different delay or reverb, tail cut. A cue or loop the new
  song no longer contains is dropped, and a playhead the new song ends
  behind stops plainly.

The message protocol is typed in the pure core (`protocol.ts`), not
the web shell, because both ends must agree on it exactly and only one
of them is a browser. To the worklet: the acoustic kit once it has
loaded, a whole plan with its revision on every edit, a transport
command, a position request. The electronic kit is recipes the
worklet builds itself. Back: ready, the revision applied, a position
(transport whole, fractional tick, revision, and the context frame
only the shell can know, so the main thread interpolates on the
context clock instead of asking every quantum), the end, and refusals
as the engine's own error data. The worklet processor itself is shell
work in `apps/web`, in the slice that builds the page: it holds an
engine, applies these messages between quanta, and hands the browser's
own output buffers to `renderEngineBlock`. No domain rule and no DSP
decision stands in it, and the block size is the buffers' length,
never an assumed 128.

Latency is stated, not engineered away. There is no lookahead and no
scheduling ahead of the context clock, so a transport command is heard
after one message hop, at most one quantum, and the context's own
output latency - the browser's number, measured in the web slice, not
asserted here. Play does not start sample-scheduled against the
context clock; version 1 is one instrument playing its own song, with
nothing external to stay in sample sync with, and a scheduled start
can be added at the shell without touching the engine. Position
reports are the shell's stated cadence - every block is some hundreds
of messages a second for a playhead nobody reads that fast; the
context frame in each report is what makes a slower cadence exact
rather than approximate.

Allocation, honestly: nothing allocates per sample, the master buses
are scratch grown once and reused, and a block allocates small arrays
in proportion to its voices - the sorted placement, the survivors, the
notices. That is a deliberate first shape, measured rather than
feared: on the development VM, warmed, the dense test song in 128-frame
blocks took about 0.11 milliseconds a block on average and 0.30 at the
99th percentile, and 32 simultaneous chip voices about 0.46 and 0.83,
against a 2.67 millisecond quantum at 48 kHz, with occasional
shared-machine spikes past it. Those are headless numbers on one
machine, not a browser and not a dropout claim; if the web slice
measures garbage collection in the quantum, the per-block arrays are
the named place to work, behind the same engine surface.

M4 compatibility is a seam, not a promise built early. Loop mode needs
clip and scene launching quantized to the bar, atomic across tracks.
What this design gives it: plan events as the one thing a scheduler
starts, so a launched clip compiles to the same event shape; voices
carrying their track, so a per-track performance mute has something to
hold that a project edit does not; the bar length in the plan and
boundaries already sample-accurate inside a block, so a bar boundary
is one more boundary kind beside the loop; and a waiting-plan slot
whose boundary is a stated rule, not an accident. What it does not
give it, and M4 must decide with its own ADR: the launch state itself,
what a scene switch does to sounding voices, performance mute as a
gain stage rather than a plan edit, and the TLA+ against stateful
model question the obligations already owe. Nothing here guesses at
those.

## Consequences

- Playback and export cannot drift: they are one engine, and the test
  that would catch drift is sample equality, not a listening session.
  The cost was the kernel's state becoming explicit and linear, which
  is a discipline the types state but cannot enforce - rendering a
  kept state twice is a bug no compiler catches, confined to drivers
  that thread one engine.
- An edit while playing is heard within a block for what starts next,
  and never cuts a held note. The audible price: muting a track does
  not silence its ringing note, and changing the delay cuts its tail.
  Both are stated behavior with tests, and a performance mute in M4 is
  the place the first is answered properly, as a gain stage.
- The whole plan crossing on every edit keeps the audio thread free of
  musical decisions and timers. A pathological project at the domain
  limits is a large structured clone on an edit; compilation and clone
  happen off the audio thread and off the block, and if a real song
  ever makes an edit feel slow, the measurement will say so before a
  streaming protocol is invented.
- Nothing here establishes that a browser plays without dropouts, what
  the latency is, or how the worklet module is bundled and loaded
  under static export. That is the web slice, listened to and measured
  in a real browser, and M2 is not done until it is.
