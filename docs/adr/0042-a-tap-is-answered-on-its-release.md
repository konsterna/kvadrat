# ADR 0042: A tap is answered on its release, never its landing

- Status: Accepted
- Date: 2026-12-22
- Extends: [ADR 0039](0039-size-and-hand-are-separate-axes.md) (the
  long press and the pinch a landing may become, and the surfaces
  that give a swipe back to scrolling) and
  [ADR 0041](0041-track-headers-above-a-small-timeline.md) (the chips
  a finger now lands on above the timeline)
- Current state, whole: [docs/ui-design.md](../ui-design.md)

## Context

A finger landing is not a tap yet. It may become a swipe, a scroll,
half of a pinch, or a long press, and only its release knows which.
Parts of the interface answered the landing anyway, reported from a
hand: track taps fought the pinch and the swipe, because the Song
timeline selected an instance on `pointerdown` - a block, and the
empty row under it - so beginning a pinch on the music first opened
that instance's sheet, and a swipe selected whatever it started on.

The audit whole found the same shape in more places than the report
named. A part selected its block on the landing and, worse, placed
the clip in hand on an empty row's landing, a command committed
under half a pinch. A sequence chip selected on focus, which a finger
states on the landing. The piano roll selected and auditioned a note
on the landing, so a pinch kept the selection it discarded the
preview of - and the second finger, read after the zoom shell had
dropped the first finger's gesture, began an edit of its own, because
no gesture asked whether its pointer was the primary one. A drum step
sounded on the landing and a second finger replaced its gesture. A
ruler in a part and in the roll cued the playhead on the landing.
Click alone was not the whole answer either: the track strip scrolls
nothing, so a swipe across a chip states its click whole, and a
platform may state a click for a pinch's last release or a press that
travelled where no scroll stood to claim it.

What already answered the release stands as it did: every ordinary
button, toggle, tab, menu, dialog choice, compact selection, slot,
clip row, and part row commits by native click, which a scroll
cancels; the long press already cancelled its gesture and suppressed
its click; a slider commits once on its release or its word.

## Decision

### Selection and activation commit on the release of a still, lone finger

One pure machine in `state/touch-gestures` reads a touch press, and
one shell gate in `app/use-window-axes` feeds it. A tap is a finger
that lets go within the long press's own stillness - ten pixels, one
number for one hand - alone and uncancelled, on the subject it landed
on. Travel past stillness spends the press however far back it
travels, a second finger spends it whole, and a cancellation - a
scroll the browser claimed, a long press menu standing - is no tap.

The click stays the committing event, and the gate only answers for
the finger. Real buttons keep their semantics, focus, and double
click; a mouse or a pen landing clears the gate whole and stands as
it always did, right press and hover included; a keyboard click is
never a finger's to refuse; and a verdict no click collected goes
stale rather than eating a later press. The gate stands where a
landing was answered or a click could lie: Song's blocks, rows,
section and chord lanes, and track sound presses; a part's blocks,
rows, chords, and dock clips; the sequence chips; and the track
strip. A pinch beginning anywhere in a zoomable surface refuses the
press whole, and no click of a pinch acts on any ground in it, a
mute toggle stating no gate of its own included.

A sequence chip's focus selects only where the keyboard walked to it
(`:focus-visible`), and reordering a sequence or carrying a dock
clip by drag is stated as the mouse's drag it already was by touch
action: a finger scrolls those frames, taps, and moves a chip by its
menu.

### An editing gesture may begin on the landing; a second finger ends it

A drag that owns its touch still begins where it lands, because its
preview is the work: a block in a part, a note drawn, moved, resized,
or marquee'd, a velocity stem, an envelope or arpeggio paint, a
ruler range, a scrub, a split handle, a sheet handle. None of them
commits on the landing. What changes is ownership and what the
landing states:

- Only the primary pointer begins or travels a gesture. A later
  finger discards the standing preview whole and begins nothing, in
  whichever order the zoom shell and the surface read the events, so
  a pinch commits no partial edit and leaves no selection behind.
- A finger's selection and audition stand on the release that proved
  the press: a note tapped in the roll, a note drawn there, a drum
  step, a block dragged in a part (the block the drag edited is the
  block in hand). The notes a roll gesture holds are shown held
  without the selection standing yet.
- A drum finger writes the one step it tapped, only where its release
  stayed still; a run is the mouse's drag, and a swipe the grid's
  scroll, as ADR 0039 stated.
- A finger cues a ruler on its travel or its release, so a pinch
  landing there moves no playhead. Song's ruler and playhead handle
  already committed on travel and release alone.

Two landings stay landings on purpose, because they are instruments,
not selections: the Sounds keyboard, held voices by the finger that
pressed them, polyphony included, and the roll's pitch gutter
audition. A key that waited for its release would be no key. The
frame a synth envelope paint holds is view state the drag itself
states, beside its preview.

## Consequences

A pinch can begin anywhere on the music, a swipe can begin on a
block, a row, a chip, or a step, and neither selects, opens, places,
sounds, or writes anything; a clean tap answers exactly as before,
one release later than the landing that used to. The mouse and the
keyboard are unchanged in kind - a block in a part still selects on a
mouse landing, a right press still menus, focus the keyboard walks
to still selects - and no domain, format, audio, or dependency change
stands in the slice. One pure machine, one gate, and a primary-pointer
rule every gesture states.

The costs, plainly. A finger's selection is no longer instant on the
landing, which is the decision, and a still finger that meant a slow
drag in the roll still gets ADR 0039's menu at 550 milliseconds.
Stillness is ten pixels by judgment, not by a hand measured; a tap
that drifts eleven pixels on a real phone states nothing, and real
hardware may move the number. The gate answers for subjects a surface
names, so a new tappable surface must name its subjects or state why
native click is whole there. Scripted pointer events establish the
wiring, not a finger: real touch timing, each platform's own click,
scroll, and callout behavior, Safari, and a pen remain owed real
hardware, as ADR 0039 left them.
