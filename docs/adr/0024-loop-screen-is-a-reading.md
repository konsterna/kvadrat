# ADR 0024: The loop screen is a reading, and the player holds the mode

- Status: Accepted; screen not in the v1 interface and its screen
  code since removed, the pure grid reading retained
  ([ADR 0030](0030-four-modes-transport-ownership-selection-vs-toggle.md),
  addendum 2026-12-21)
- Date: 2026-12-20

## Context

ADR 0022 built the loop machine's core and left the screen undecided:
how a clip is put in a scene, keyboard launching, and what a grid draws
between the engine's reports. The forces on this side of the thread:

- The engine is the only thing that knows what plays. A screen that
  applied a queue when its own clock crossed a boundary, or drew a
  launch the moment it was pressed as if it had landed, could disagree
  with the audio thread in exactly the bar a performer is watching.
- One project is edited in both modes, and the protocol states a mode
  switch as the other plan sent whole. A revision compiled for the
  wrong mode is therefore not a stale plan; it is an exit from loop
  mode under the performer's hands, mid-performance, for the crime of
  assigning a clip.
- A launch and an assignment are different kinds of act. One is a
  gesture that is never saved; the other is project data that undoes,
  autosaves, and exports. A grid where both live in one cell at once
  makes every press a guess about which one it was.
- Reports arrive ten times a second and at every bar entered. The
  playhead rule already stands - per-frame values never live in React
  state - and a grid re-rendered ten times a second for a sample count
  nobody draws would be that rule broken at a lower rate.

## Decision

The player holds the mode, alone on this side of the thread. A project
revision compiles and travels as the plan of the mode standing, under
the one revision count both modes share, so editing in loop mode is an
edit waiting for the next bar and nothing else. Entering or leaving is
the current project compiled for the other mode and sent whole, stopped,
the reports of the mode left dropped; entering loop mode builds the
audio graph where none stands, because the press was a gesture and a
grid with no engine behind it could arm nothing. A sampled kit is loaded
and sent before a plan travels, so a switch is never refused for a kit
this side could have loaded, and a refusal leaves the mode that stood
standing on both sides. Every plan sent asks for the position it leaves,
because an edit waiting for a boundary is reported by no cadence while
paused. A launch the grid does not hold is a gesture refused beside the
grid, in words; the performance plays on, and only a kit, a rate, or a
block fails the player.

The grid is a pure reading over a project and a reported position, in
the DOM: eight track columns by scene rows, real buttons. Nothing is
applied on this side. A press is one engine command - an idle clip
launches, a playing clip queues its restart, a cell stating a queue
cancels it, an empty cell stops its track - and the next report is what
draws. A clip standing in two scenes plays in both cells, because the
clip is what plays; a scene states playing, queued, or armed only where
the whole band matches it, and a scene holding no clip states nothing.
A stop queued against silence states nothing either. Every state is
words beside its color and its blinking - Playing, Queued, Armed,
Restart queued, Stop queued, the clip's bar of its length - and mute and
solo are labeled as this performance's, engine commands that never touch
the project, so they do not undo.

Performing and editing scenes are two faces of the one grid, toggled,
never both. The edit face states scene data: a clip picker a track,
offering note clips to chip tracks and patterns to the drum track, a
name, add, and remove, each one domain command whose refusals are the
domain's words. A song with no scenes says so and offers the first one;
a clip in no scene becomes launchable by being assigned, which is ADR
0022's rule with a door in it. The example song already holds a verse
and a chorus, so nothing is invented for it.

The bar line is drawn per frame straight in the DOM from the last
report, interpolated on the context clock and clamped inside the bar
the report stood between: a late report stands at the boundary and
never draws the next bar, and no queue is ever applied here. A report
re-renders the grid only where what a grid draws changed - transport,
bar, a waiting edit, the tracks - keyed as data, never the sample.
Keyboard: a digit launches that scene, zero stops everything, space and
history stay the studio's, and typing or editing scenes is never
intercepted. The waiting edit is stated while it waits.

What this does not decide: clip editing from the loop screen (the piano
roll and the sequencer loop a placement through the arrangement
transport, and opening one mid-performance would be a third behavior),
MIDI, a beat or clip-length quantization, and capturing a performance,
which stays out of version 1.

## Consequences

- The grid can be a report behind the audio thread, by design, and never
  ahead of it. At a bar entered the engine reports at once, so a launch
  draws landing when it lands, minus message latency this slice does
  not measure.
- Editing a preset or a scene while performing is heard at the next
  bar, stated on screen while it waits. ADR 0022 already priced this;
  the indicator is what keeps it from reading as a dropped edit.
- Two faces cost a toggle where a modifier key might have hidden the
  edit. That is the point: on stage there is nothing in a cell to
  mis-press into project data.
- A scene launch by digit reaches nine scenes. The rest are buttons,
  tabbable like everything else; a larger keyboard scheme is a later
  decision, not a second mapping quietly added.
- Nothing here establishes that a switch is inaudible on real hardware,
  that the grid feels right under a hand, or anything about dropouts,
  latency, touch, or Safari. The headless check is stated in
  verification W16, and M4's acceptance - clips and scenes launch in
  time with no audible glitch - is not met until it is listened to.
