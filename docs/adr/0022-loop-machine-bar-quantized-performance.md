# ADR 0022: The loop machine, a bar-quantized performance over the one kernel

- Status: Accepted
- Date: 2026-12-20

## Context

M4 is clip and scene launching quantized to the bar, with mute and
solo, while playing, with no audible glitch on switch, over the same
clips as the arrangement. ADR 0016 built the seam on purpose and left
the decisions here: the launch state itself, what a scene switch does
to sounding voices, performance mute as a gain stage rather than a
plan edit, and where an edit lands in a performance. The forces:

- One project model, and a performance is not one. Scenes already
  assign at most one clip a track, clips already state whole bars, and
  capturing a performance into the arrangement is out of version 1.
  What is playing and what is queued must not be saved, undoable, or
  able to disagree with the project it is played over.
- A bar boundary is a sample. Blocks are whatever length a browser
  states, a command arrives between quanta at a moment nobody chose,
  and a launch that lands a block early or late, or sounds different
  because it was queued late in the bar, is a glitch by construction
  however clean the DSP is.
- The domain already decided boundaries for a placement: a note
  sounds if its start is in the window and is truncated at the end, a
  drum hit in the window rings out past it. A loop switch that
  re-decided those would make the same clip two instruments.
- The arrangement engine is sample-exact and pinned by golden hashes.
  Loop mode must not move one of those samples, and must not become a
  second DSP to avoid touching it.
- Edits happen while playing. In the arrangement a plan lands at the
  next block; in a performance the unit a performer stands on is the
  bar, and a tempo, meter, or clip change inside one would move the
  floor.

## Decision

Three modules in the pure core, and the kernel shared whole.

The scheduler is a pure state machine with no audio in it
(`loop-performance.ts`): eight tracks, at most one clip playing and
one change queued a track, and the performance mixer, over a catalog
that knows a clip as a name and a length in whole bars. Whole bars is
the domain's own rule - a clip states a `BarCount` - so quantization
never decides what a fractional loop would mean. A command queues and
`enterPerformanceBar` applies, and those are the only two things that
can happen:

- No launch or stop moves what plays. The last command before a
  boundary wins, a stop after a launch included, because one queued
  change a track is all the state there is. Launching the clip already
  playing queues its restart; cancelling clears a queue and leaves the
  clip playing.
- A scene launch queues all eight tracks in the one value it returns,
  an empty slot as a stop. A scene is a statement about the whole band,
  as the loop machines this one is in the line of state it; a track
  left ringing from the last scene is the surprise, not the silence.
  A scene the catalog does not hold is refused whole, so there is no
  half-launched scene to recover from. Atomicity is the shape of the
  function, not a lock.
- A clip starts at its beginning at its launch bar and loops at its own
  length from there. The launch bar is the whole of its phase; no
  global grid re-derives it and moves a clip nobody touched.
- A stopped transport arms what would have sounded next as queued
  launches, a queued change winning over the clip it was queued
  against. Play starts the band together from bar zero.

The plan is the project compiled for a grid (`loop-plan.ts`): the clips
the scenes assign, each once a track, their events by bar of the clip
with swing applied and mixer gains stated, the scenes as slots, and
the master section. A clip in no scene is not launchable until a scene
holds it, and is refused by name rather than compiled onto every track
it could fit. Project mute and solo are not baked in. They seed the
performance mixer, which is the performance's own from there: muting
on stage is not an edit, does not undo, does not change an export, and
a muted track's clips are compiled whole so an unmute mid-bar hears
the clip where it stands. Volume, pan, and sends stay the project's
and arrive with an edit.

The engine gives the scheduler samples (`loop-engine.ts`). A block
renders span by span, a span ending wherever a bar boundary falls
inside it, and the scheduler is asked to enter a bar only at that
boundary sample, when its first frame is rendered. So a launch lands
on the exact sample the absolute tick states at any block size, sounds
the same whatever moment of the bar it was queued at, and a command
arriving on a boundary not yet rendered lands on that boundary rather
than waiting a bar for a formality. Boundaries are computed from an
anchor - a bar and the sample it stood at - in one step, never
accumulated, so a performance does not drift however long it plays.

Voices at a switch follow the domain. The chip voices of a track that
switched are released over the kernel's own three milliseconds from
the boundary sample: truncated as a placement truncates a note,
without the click a cut makes, and the same samples whatever moment
the command arrived at, which shortening a note when the command
arrived would not have been. A drum hit that started inside the bar
rings out whole. Delay and reverb lines keep ringing. A track nobody
touched is untouched, a swung note ringing into its clip's next cycle
included, as repeated placements ring in an arrangement. Performance
mute and solo are a gain stage in the kernel, a linear ramp of five
milliseconds over dry and sends together, immediate rather than
quantized because a mute is a gesture and not a launch; tails already
in the effects ring, and the clip plays on underneath at its phase.
A steady level of one multiplies exactly, and the arrangement's golden
hashes did not move.

An edit waits whole for the next bar boundary while playing or paused,
and stands at once while stopped. At the boundary the edit lands first
and the queue second, commands having been judged against the waiting
grid, so a clip an edit just put in a scene can be launched for the
bar the edit lands on. A playing clip the edit removed stops and its
chip voices are released there; a resized clip keeps its launch bar
and takes the new length; a queued clip that is gone clears its queue
rather than stopping a track whose clip survived. A tempo or meter
change re-anchors on its boundary: that sample is the old tempo's, the
bar after it the new one's. Effect lines keep ringing where the master
section is unchanged and are rebuilt where it is not, tail cut, as ADR
0016 already stated for an arrangement edit. Pause freezes voices and
lines exactly; stop is silence and the band armed.

The protocol grows by the mode, not by a flag. A loop plan sent where
the arrangement stands enters loop mode stopped, one sent where loop
mode stands is an edit, and an arrangement plan leaves loop mode
stopped; one revision count covers both, because one project is being
edited. A loop command is the engine's own data whole. A command for
the mode not sounding says nothing. Positions are the performance
whole - bar, the samples it stands between, fractional tick, playing,
queued, muted, and whether an edit waits - on the stated cadence, at
every command, and at every bar entered, so a grid draws a launch
landing when it lands. The worklet core holds one engine of either
kind; no voices carry across a mode switch, because that would be a
third behavior and version 1 does not claim one.

What this does not decide: the loop screen, how a clip is put in a
scene, keyboard launching, and capturing a performance, which stays
out of version 1. Quantization is the bar and only the bar; a beat or
a clip-length setting is a later decision with its own propositions,
not a field quietly added.

## Consequences

- The concurrency claims decompose. The scheduler cannot tear a bar
  because it never sees a sample; the engine owes only the boundary's
  sample and the order at it. ADR 0023 states what that is verified
  with and what it is not.
- A launch queued a sample before a boundary and one queued at the
  bar's first sample are the same performance, tested sample for
  sample. The price is stated plainly: a command is heard at the next
  boundary the audio thread has not rendered, and message and output
  latency in a real browser are the web slice's measurement, not
  claimed here.
- An edit while playing is heard at the next bar, later than an
  arrangement edit. A preset tweak in loop mode therefore waits a bar,
  which is the musical choice and may still annoy; if it does, the
  answer is a stated decision about which edits are performance-safe,
  not a block boundary quietly restored.
- Performance mute not being project data means the two modes can
  state different mutes, and entering loop mode seeds from the project
  again. That is the clean line between an edit and a gesture, and the
  screen must draw it as the performance's mixer, not the project's.
- Allocation, honestly: a block scans the standing bar's events of
  every playing clip and allocates small arrays in proportion to its
  voices, as the arrangement engine does. No cursor is kept a track,
  because a plan, a phase, and a boundary would each have to keep it
  true. This is unmeasured in a browser and in Node; a dense clip of
  thousands of notes in one bar is the named case to measure before
  optimizing on suspicion.
- Nothing here establishes that a switch is inaudible on real
  hardware, that three milliseconds is the right release, or anything
  about dropouts, latency, or Safari. The samples are pinned; the
  listening is owed, and M4 is not done until the screen exists and is
  heard.
