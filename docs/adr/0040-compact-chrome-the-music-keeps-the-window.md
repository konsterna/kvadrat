# ADR 0040: Compact chrome - the music keeps the window

- Status: Superseded in part by
  [ADR 0055](0055-the-tempo-is-one-readout-and-the-transport-states-by-icon-color.md)
  (the tempo branch below: the wide fine-pointer window no longer
  keeps the inline stepper - the readout and its dialog stand at
  every size; the compaction, the cycling selection, the zoom
  rule, and the bottom sheet stand as written)
- Date: 2026-12-21
- Extends: [ADR 0036](0036-a-phone-window-not-parity.md) (a phone
  for playback, browsing, and basic edits) and
  [ADR 0039](0039-size-and-hand-are-separate-axes.md) (the axes this
  decision reads, and the pinch and long press it spends)
- Amends in part: [ADR 0027](0027-radix-primitives-and-lucide-icons.md)
  (docked is for working in - in a small window an inspector is a
  half-modal sheet instead) and
  [ADR 0030](0030-four-modes-transport-ownership-selection-vs-toggle.md)
  (a selection is connected segments - in a small toolbar it is the
  one value standing)
- Current state, whole: [docs/ui-design.md](../ui-design.md)

## Context

Measured on the built export at 390 by 844, coarse, the Song header
stood 352 pixels - 42 percent of the window - and the timeline 300.
At 360 by 740 the header stood 352 again and the timeline 145. The
controls were not too large; there were too many of them standing
side by side, each stating its word, wrapping into rows nobody
stated: the wordmark and title, the menus, four mode words a row of
their own, play and stop and the counter, a tempo stepper with its
tens, the loop with its text, history, three snap segments, and two
zoom presses for a surface two fingers already pinch. Under that,
an instance hint and a docked inspector took height from the same
timeline. ADR 0039 had made every target a finger's size, correctly,
and the sum was chrome first and music second.

## Decision

Compaction comes from fewer controls and stated rows, never from a
smaller target. Size and hand stay apart, and the judgments are pure
in `apps/web/src/state/compact-controls.ts`.

### A toolbar selection, small, is the one value standing

Wide, a selection is the connected segmented control of ADR 0030,
unchanged. Small, one button stands - the control's icon and the
value standing. A tap cycles to the next value, wrapping; a long
press opens every choice in a dialog, the standing one marked, for
stating one directly. The long press is ADR 0039's one installed
shell: travel, a scroll, or a second finger cancels it, and the
release after it states no click, so opening the dialog never also
cycles. A long press alone is not a route, so the same dialog stands
on a right press and the down arrow, and the arrows beside walk the
values; the button's accessible name says all of it.

Cycling is for view state a press may walk through: snap in Song, a
part, and the roll; the roll's tool, note length, and MIDI step
duration; the drum brush, grid, and temporary kit; the Song settings
panel choice. A choice that edits the music on the way past - a
clip's bars above all - opens the dialog on the tap itself, so no
intermediate value is ever committed by passing through it.

Independent toggles are not selections and do not change shape: loop,
follow, mute, solo, step input, and the rest are already one LED
press. Selections inside a work area rather than chrome - the synth
modules, the docked Song and Mixer settings, dialogs - keep their
segments at every size, because that panel is the work, not height
taken from it.

### The tempo is a readout where space or a finger asks

The stepper with its tens is the widest control in the bar and the
fiddliest under a finger. A small window and a coarse hand each get
the number itself as a button; its dialog holds a slider at the
domain's 40 to 240, steppers and a field for the exact beat, and the
draft stated large. Sliding states a draft and nothing else; Done
commits the one tempo command, and Cancel, Escape, or the close
discards the draft whole. The commit is on the word rather than the
release, because a dialog owes a way back. Only a wide window under
a fine pointer keeps the stepper it always had.

### Zoom buttons stand only where no pinch does

A coarse primary pinches Song, a part, and the roll (ADR 0039), at
every size, so those surfaces state no zoom buttons under a finger -
a large touch tablet included, since the pinch is the hand's, not
the window's. A fine primary keeps the buttons at every size, beside
the modified wheel and, in Song, the View menu: a mouse in a narrow
window has no pinch to fall back on. The drum grid and the envelopes
state no zoom levels and never had buttons; nothing is removed from
a surface that cannot pinch.

### An inspector, small, is a half-modal bottom sheet

The placed clip in a part and the instance in Song answer, in a small
window, in a sheet over the foot of the window at no more than about
half its height, the timeline standing above it and keeping the
height a docked panel took. It is the Radix dialog primitive
non-modal, on purpose: the music above stays reachable, pressing
another block or instance restates the sheet, and Escape, the close,
and a drag down on the handle put it away. It scrolls inside itself
and keeps the platform's safe area. Closing puts the selection down.
Wide, the same settings stay docked. Move and trim stay on the block
itself; the sheet carries the settings and verbs that exist, and
invents no new ones. The docked Song settings and Mixer, and the
chord, clip, and track-sound dialogs, are not sheeted in this slice.

### Icons and readouts, small; two stated rows

The small header is stated, not wrapped into being: the square and
the menus on one row (the wordmark and the song's title are text rows
a phone does not spend; the title stands whole in Song settings),
then the four modes as icons in hierarchy order with history and snap
beside them, then the transport whole on its own row. Control words
give ground to icons at this size - modes, follow, settings, the part
and editor bars - with the accessible name and title keeping every
control named, and the essential readouts standing: position, tempo,
the value a compact selection holds. Menus keep their words, because
a menu is its word. The instance hint stands down small. Nothing
here hides a control behind a scroll, and no target shrinks: a coarse
hand gets its 44 pixels in the compact button, the tempo, the tabs,
and the sheet alike.

## Consequences

Measured on the built export, coarse, after the change: at 390 by 844
the header stands 159 pixels, 19 percent of the window, and the
timeline about 570; at 360 by 740 the header stands 159, 22 percent,
and the timeline 467, where 145 stood. The desktop whole is
unchanged and checked as such: segments, stepper, zoom buttons, mode
words. A tablet keeps its wide layout and segments, loses only the
zoom buttons its pinch replaces, and states tempo by slider.

The costs, plainly. An icon is less discoverable than a word, and four
mode icons must be learned where four words were read; the names
stand for a reader and a title, not for a first glance. A tap that
cycles is a press whose result is the next value, not the one wanted,
so a value two steps away is two taps or a long press. The tempo is
two presses and a slider where a stepper was one press, for a finger
at every size. A non-modal sheet does not trap focus the way a modal
does, by design, and a keyboard hand tabs between the sheet and the
timeline. The song's title is not on a phone's face. And none of it
has met real hardware: emulated Chromium windows and scripted touches
establish the wiring and the measurements, not a finger, Safari, a
notch, or a home bar, as ADR 0036 and 0039 left them.

## Addendum (2026-12-26): the real phone answers - a modal, a margin, a height

The decision above finally met real hardware: a phone in the
maintainer's hand, portrait and on its side, and three of its
standings did not survive the meeting. They are corrected here,
together, because they are one lesson: the small window was
measured in an emulator at one portrait size, and its edges -
the screen's edge, the window's height, the sheet's reach - were
stated by arithmetic the device did not share.

**The instance inspector, small, is a full modal, not a half
sheet.** On the device, opening an instance stood the sheet over
the foot and squeezed the timeline's head under the sheet's red
rule mid-screen: the half-modal's terms - the music above stands
clear of it - held on the measured window and failed on the real
one, where the song bar's rows and the sheet's cap met at a
different place. The exception grid is the Song screen's working
surface at this size, not a glance, and a working surface that
fights the timeline for the same half window serves neither.
So the instance inspector alone takes the sheet component's new
screen form: modal, the whole window edge to edge in the form
ADR 0052 states for a modal there, the page behind it inert, its
own close in its header - the same content, the same grid and
dialogs inside it, and the same close putting the selection
down. What the half form bought - pressing another block to
restate the sheet - is given up for this inspector, plainly:
the map is behind a modal, and returning to it is the close.
The track sheet and the placed block's sheet keep the half
form whole: their settings are short, the timeline above them
is the work being done, and no report stands against them. The
docked inspector at medium and large is untouched. This revises
the decision section's sheet paragraph for the instance
inspector only; the sheet's other standings stand as written.

**The shell's small side inset is half a rem.** At the quarter
rem that stood, the menu row's square and the file tools stood
against the screen's left edge with no margin the eye could
find - the mark read as clipped, the row as flush. The inset is
one padding every row in the shell shares, so raising it moves
the header and the panels below together and their one left
edge is kept; the wide window's 0.8rem is untouched. A quarter
rem a side is the whole cost.

**Height is a layout axis too: a short window scrolls its work
column.** Nothing in the shell read the window's height, so a
phone on its side - 844 wide, a tablet's width, and 390 tall -
took the medium layout at full heights: header flex-none at its
rows, the song bar's rows flex-none at theirs, and the timeline
frame, the column's one flexible child, sized by what the fixed
rows left, which at 390 was nothing. The frame stood at zero
height under the shell's clipped edge, and no scroll could
reach it, the column's only scroller being the missing timeline
itself. Under a stated height - 30rem and under - the Song work
column now scrolls as one column, and the frame states a floor
of the heading lanes and one track lane whole, so the timeline
is a place the column's scroll reaches and its lanes are
reached inside it. The header stands outside the column: the
modes and the transport are never scrolled away, and the page
itself still never scrolls. The rule is height alone, in the
size axis's own terms: it states no target, no touch action, no
inset. What it costs, plainly: in a short window the structure
map can be scrolled out of sight to work in the timeline,
where before - in windows tall enough - both stood at once.
That trade is the short window's, and it is stated here rather
than discovered there.
