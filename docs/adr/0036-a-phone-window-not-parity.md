# ADR 0036: A phone window - playback, browsing, and basic edits, not parity

- Status: Accepted; superseded in part by ADR 0039 (the scope and
  the small layout stand; the finger no longer rides inside the
  breakpoint, and a long press and a pinch now stand)
- Date: 2026-12-21
- Extends: [ADR 0027](0027-radix-primitives-and-lucide-icons.md) (the
  window is the surface, stated at desktop sizes) and
  [ADR 0030](0030-four-modes-transport-ownership-selection-vs-toggle.md)
  (the four modes, whose order and transport ownership do not move)

## Context

The interface was designed and measured at desktop windows, and
W24 said so plainly: a phone was unchecked. Opened on one, it was
not cramped but unusable - rows built for a wide window standing
past the edge of a narrow one, the transport among them, so even
hearing the demo was work. That matters out of proportion to the
hours anyone will compose on a phone: a link to a static page is
opened first on whatever is in the hand, and a DAW that cannot
play its own demo there has answered the only question that visit
asked.

The opposite pull is just as real. Eight tracks, a piano roll, a
thirty-second drum grid, 256 preset slots, and envelope frames are
dense because the music is; a phone interface at parity is a
second interface - different gestures, different navigation, a
second surface to keep true against every mode change - for a
v1 whose goal is one complete song properly made. And the model
must not fork either way: one project, four modes over it, the
same commands, whatever the window.

## Decision

### The scope is playback, browsing, and basic edits

A phone does three things whole. It plays: the song transport
reachable without hunting, a clip and a part auditioned alone, a
sound heard. It browses: all four modes, the sequence, the parts,
the clip library, the slots, and the timeline, read at a size a
person can read. And it makes the basic edits that are presses
and picks - switching modes, selecting, mute and solo, dialogs
that pick rather than type, sliders and steppers, undo. It is not
promised the fine drags: a note trimmed by a tick, an envelope
painted frame by frame, a block dragged across tracks, a drum
drag at thirty-seconds. Those gestures are not removed or blocked
at a narrow window - the same page stands - but they are not what
the layout is judged by, and no document may claim a song is
comfortably written on a phone.

### One breakpoint, and refinements under it

The primary breakpoint is `max-width: 48rem`, with refinements at
`30rem` where a phone held upright is narrower than the small
tablet and the split desktop window the primary one also catches.
Rem, not pixels, so the layout follows the reader's font size
rather than a device list; two widths, not a ladder, because every
breakpoint is another layout to keep true. Above 48rem the desktop
interface stands as it stood - this decision buys a phone by
spending nothing there. Height gets no breakpoint of its own: the
shell is `100dvh` already, the window still the surface, work
areas still scrolling inside their own frames, and `dvh` is what
follows a phone browser's moving toolbar.

### CSS, over the same page

The narrow layout is CSS in the modules that already dress each
surface, over the same DOM: no viewport detection in JavaScript,
no user-agent reading, no phone component beside the desktop one,
and no state that knows the window's width. The export is static
and rendered before any window exists, so a width known only after
hydration would flash one layout and settle into another; a media
query knows at the first paint. A control that genuinely cannot
stand narrow argues its own case in code, as a further Radix
primitive does; convenience is not that case. Hiding is the last
resort and never the transport, the modes, or the only route to an
edit: a control wraps, moves under, or is scrolled to before it is
put away, and a label shortened by the layout keeps its accessible
name whole.

### The page never overflows sideways; dense grids scroll

The page itself does not scroll horizontally at a phone width, in
any mode. What is dense keeps its size and scrolls inside its own
frame instead of shrinking to fit: the timelines with their sticky
lanes and track headers, the drum grid, the piano roll, the slot
list, the sequence strip. A bar squeezed until its blocks are
slivers and a step squeezed until it cannot be pressed are both
worse than a scroll, because the scroll at least arrives at the
thing itself. Panels that stood beside their work stack over or
under it; dialogs stand inside the window and scroll inside
themselves where their content is taller than it.

### Touch targets, and where they stop

The main controls - the mode tabs, the transport, the primary
buttons and toggles a hand goes to first - stand at least 44
pixels tall at a phone width. The dense grids are the stated
exception: drum steps, chord beats, envelope frames, and notes
keep the size their music needs and are reached by scrolling, not
enlarged until two bars fill a screen. Nothing essential stands
behind hover alone. A right-click menu has no touch equivalent in
this slice - no long-press is implemented - so the verbs only a
context menu carries, the clipboard among them, are desktop verbs
for now, stated rather than discovered; the visible buttons,
menus, and dialogs are the phone's editing surface.

### Measured in the smoke run, at one phone window

The committed smoke run (ADR 0026) ends at 390 by 844 CSS pixels,
mobile and touch emulated through the DevTools protocol and the
page reloaded there, and states the contract as measurements, not
screenshots: no page horizontal overflow and the four mode tabs
whole in the window in every mode, Play in Song at a touch
target's height, and the song non-silent at the same analyser
floor as the desktop run (verification W36). The 44 pixels are
judged at 43, so subpixel rounding cannot fail a target that
stands, with the measured size printed either way.

## Consequences

A link opened on a phone plays, and the four modes can be read and
basic edits made there, for CSS alone: no domain, format, audio,
or state change, no second interface to keep true, and the desktop
window untouched above the breakpoint.

The costs, plainly. Parity is refused, so a phone remains the
wrong place to write a song, and the fine drags, the context
menus, the clipboard, keyboard shortcuts, step input, and MIDI
stay desktop work. Two layouts now stand in every module that
carries one, and a surface changed at desktop width can break at a
phone width without the changer seeing it; the smoke run catches
overflow, the tabs, and Play, and nothing about whether a panel is
readable or a dialog pleasant. One emulated window is measured -
390 upright, under both breakpoints - so the widths between 30rem
and 48rem, a phone on its side, a small tablet, and browser zoom
stand by construction, not by measurement.

And no phone has verified any of it. The smoke window is Chromium
emulating a size, its presses the protocol's pointer events: it
establishes a narrow window, not a finger. Safari and iOS whole -
`AudioWorklet` as a phone grants it, the silent switch, sample
rates, a context interrupted by a call or a lock screen, `100dvh`
under a real moving toolbar - are unchecked, as are dropouts and
latency on phone hardware, touch drags and the piano roll's canvas
under a finger, pinch zoom (not implemented), and opening and
saving files through a phone's picker and downloads. Playback on
a real phone is owed real hardware, like every other audible claim
here, and until then this ADR states a layout and a scope, not a
phone that works.
