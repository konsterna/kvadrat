# ADR 0019: One marked Canvas drawing module, and audition as a rendered buffer

Status: Accepted
Date: 2026-12-20

## Context

The piano roll is the first Canvas surface. A
`CanvasRenderingContext2D` is mutable by platform design: fill
style, font, path, clip, and transform are assignments, and sizing
a canvas assigns its backing store. AGENTS.md forbids mutation and
states that genuinely hot DSP or drawing code that appears to need
it is a discussion and an ADR first, confined to a small, tested,
clearly marked module whose public surface is still pure. ADR 0015
did this for the DSP kernel; the worklet shell has its own block.

Audition is the second question. The worklet protocol (ADR 0016)
carries plans and transport commands and has no one-shot. A key
press needs one note through the track's preset, now, without
rewriting the project, inventing a shadow plan, or growing the
audio thread's contract for a preview. The core already renders one
chip note whole through exactly the voice the song uses
(`renderChipNote`).

## Decision

`apps/web/src/app/piano-roll-drawing.ts` is the one marked Canvas
module. The immutable-data lint rule is off there and only there;
every other rule applies, including no `let` and no loops. Its
public surface states a frame as data and paints it. Geometry, hit
testing, snapping, edits, the keyboard map, step input, and the
loop plan stay in the pure piano-roll modules, tested without a
browser; the drawing module decides nothing musical and holds no
state between frames. Colors mirror the CSS panel and track tokens,
which Canvas cannot read, and that duplication is stated where it
stands. No other file joins the lint block without its own ADR.

Audition renders the note in the pure core and plays it as an
`AudioBuffer` beside the worklet, in the player's shell. The
protocol is unchanged. An audition is the preset alone - no track
mixer, sends, or master limiter - at a stated preview gain, for a
stated 0.7 seconds, deterministic in preset, pitch, and velocity.
An empty preset slot is silence by the model, and the screen says
so instead of borrowing a sound.

Looping a clip is not audition: it loops a placement of the clip
through the one transport, trimmed window and all, and closing the
editor restores the loop that stood before it opened. An unplaced
clip has no loop to state and is offered a placement.

## Consequences

The drawing module itself is not unit tested; its geometry is, and
the painted result is checked in a real browser (verification
W10), which is weaker and stated as such. A second Canvas surface
(the drum sequencer, preset envelopes) must either paint through
this module's pattern under a new decision or extend this one
deliberately, not quietly copy the exception.

An audition does not sound exactly like the note in the mix: no
pan, volume, delay, reverb, or limiter, and a fixed length instead
of the written one. It answers "what is this preset at this pitch",
not "how will this sit". The first audition builds the audio graph
where none stands, so it can lag a first key press by the kit and
worklet load; after that a buffer is immediate. If audition ever
needs the mix, the honest route is a protocol one-shot decided
then, with the engine tests it owes.
