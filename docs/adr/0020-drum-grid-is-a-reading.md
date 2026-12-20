# ADR 0020: The drum grid is a reading, in the DOM

Status: Accepted
Date: 2026-12-20
Amended: [ADR 0031](0031-two-hierarchies-and-entering-a-loop.md)
addendum (the editor's kit is the clip's temporary sound, not the
`set-drum-kit` command below; the grid, swing, and audition stand)

## Context

The domain allows a drum hit at any tick, at any velocity from 1 to
127, and two hits of one sound on one tick. JSON writes sixteenths
and thirty-seconds at accent, normal, and ghost, but a binary
project, a future import, or a hand-built clip owes a step grid
nothing: a triplet hat, a velocity of 80, and a stack are all legal
music. A sequencer that snapped, rounded, or dropped what its grid
cannot name would lose music by opening a clip, which is the one
thing an editor must never do.

The surface is the second question. ADR 0019 put the piano roll on
Canvas and stated the cost: notes are drawn, not listed, so a screen
reader cannot read one. A step grid is twelve rows of large, equal
targets with a small state each - exactly what real buttons are for.

## Decision

The grid is a reading, never a repair. Sixteenths and
thirty-seconds, the two resolutions a JSON step string may state,
paged two bars at a time so a pattern reads whole and the DOM stays
bounded. A hit off the stated resolution is marked in the step it
falls in and listed under the grid with its sound, tick, and
velocity, deletable one at a time; a custom velocity states its
number on its cell and a stack its count. A gesture touches exactly
the hits on the cells it named - painting replaces that cell,
erasing removes it - and every other hit keeps its place and order,
which a property test states over generated clips. Pressing a cell
holding exactly the brush level erases it; pressing anything else
paints, so a press never deletes music the brush did not write. One
drag is one replace-clip command, previewed whole and committed on
release, and a gesture that changed nothing is no undo step.

The grid is DOM buttons with one tab stop and arrow-key focus, not
Canvas, so every step has a label, a pressed state, and a keyboard
route, and no second marked drawing module is needed. The playing
step is lit straight in the DOM per frame, never React state, and
the page never jumps under a hand while playing.

Kit and swing are the domain commands that already stood
(`set-drum-kit`, `set-swing`), not editor state. Switching kits
never touches the pattern (ADR 0009); the sampled kit is fetched and
judged by the core's contract, its refusal stated sample by sample
with nothing substituted, and the project data stays the user's
either way - playback is what refuses. Swing is the song's, delaying
odd sixteenths on every track, labeled so on the screen rather than
implied to be the drums' own. Audition is ADR 0019's rendered
buffer over the core's own drum hit: the recipe or the sample the
song sounds, the same velocity curve, at the default seed where a
song states a per-hit one, with no mixer, sends, or limiter.
Looping a pattern loops a placement through the one transport, by
the piano roll module's loop plan stated over any clip.

## Consequences

Off-grid music is visible and deletable but not movable here:
writing a triplet still takes JSON ticks the format does not state,
or a future fine editor, and that limit is stated rather than
hidden behind a quantize button nobody asked for. Two-bar pages mean
a long pattern is read in pieces and the playing step can stand off
the page; the alternative, thousands of buttons for a 32-bar clip in
thirty-seconds, is worse in the hand and in the DOM. Extreme meters
still scroll: 32/2 is 256 sixteenths a bar, legal, shown whole, and
not pleasant. An audition answers what a sound is, not how it sits
in the mix, and the first one can lag by the kit and worklet load.
