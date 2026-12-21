# ADR 0039: Size and hand are separate axes - layout by width, operations by pointer

- Status: Accepted
- Date: 2026-12-21
- Supersedes in part: [ADR 0036](0036-a-phone-window-not-parity.md)
  (its scope and its small layout stand; its one breakpoint carrying
  both the layout and the finger, and its statement that a
  right-click menu has no touch equivalent and pinch is not
  implemented, do not)
- Extends: [ADR 0032](0032-basic-editing-operations.md) (the menus
  and clipboard a long press now reaches) and
  [ADR 0038](0038-the-playhead-turns-the-page.md) (a view the hand
  takes is the hand's)

## Context

ADR 0036 bought a phone with one breakpoint, and the finger rode
inside it: at 48rem and under the targets grew to 44 pixels, fields
to 16, click-only surfaces gave their swipe back to scrolling, and
the piano roll's rows stood taller because its measured width was
small. That reads a width as a hand, and both counterexamples are
ordinary hardware. A tablet is a wide window under a finger: it got
the desktop layout, correctly, dressed at a mouse's density, with
hover dress sticking after taps and fields a browser may zoom to
read. A desktop window pulled narrow beside another application is
a small window under a mouse: it got a finger's density it never
asked for, and its roll lost pitches to rows nobody touches.

The operations were conflated the same way. A finger swipes, pinches,
and holds still; a pointer hovers, right-presses, and wheels. The
interface stated the pointer's set whole and the finger's almost not
at all: the clipboard and every verb only a context menu carries
were unreachable by touch, zoom was two presses, and hover was
dressed whether or not a hand could hover.

## Decision

### Two axes, and no rule may read one as the other

Size governs layout alone - stacking, columns, header widths,
wrapping, what gives ground first:

- **Small**, 48rem and under: the stacked single column of ADR 0036,
  with 30rem refinements inside it where a surface needs them.
- **Medium**, to 72rem: the multi-pane panel compressed - a header
  word gone by 72rem and another by 56rem, the synth modules
  re-flowing at their own content widths (78rem and 62.5rem, rem
  now, where two pixel widths stood).
- **Large**, past 72rem: the panel whole.

A surface whose own content breaks at another width may state that
width, for layout alone, and the list of such widths stands in a
test, so a new one is a decision and not a number typed into a
module. Rem throughout, so the layout follows the reader's font.

Input governs the hand alone, read from the platform's capability
queries and from each event's own pointer type:

- The **primary pointer** decides density. `(pointer: coarse)` gets
  the 44-pixel main targets, the 16-pixel fields, the taller lanes,
  rows, steps, slider thumbs, and roll rows at every size; a fine
  primary keeps the compact panel at every size. Dense grids keep
  ADR 0036's exception, restated by hand: drum steps 40 and 30
  pixels, chord beats, envelope frames, and semitones under a full
  target, reached by scroll and zoom.
- **Any coarse pointer** gets the safe touch actions, because a
  touch action governs touch alone and a mouse beside the finger
  never reads it: click-only and scroll-first surfaces pan, real
  drags (rulers, the roll canvas, envelopes, blocks in a part, the
  playhead) own their touch, and a tap is never half of a
  double-tap zoom.
- **Hover** dress stands only under `(hover: hover)`, and tooltips
  only there too, so a tap leaves no sticky state dressed like a
  selection nobody made. Nothing essential stood behind hover
  before and nothing does now.
- The safe-area insets are neither axis: the platform's numbers,
  zero where none stand, so the shell pads by them unconditionally
  rather than in a width block a landscape tablet never enters.

| Window | Size | Hand | What stands |
| --- | --- | --- | --- |
| Phone upright | Small | Touch | Stacked, finger density, long press, pinch |
| Tablet upright, 820px | Medium | Touch | Multi-pane (slots beside the panel, 220px headers), finger density |
| Tablet on its side, 1180px | Large | Touch | The panel whole, finger density |
| Small tablet upright, 744px | Small | Touch | Stacked by width, as a split window is; finger density |
| Desktop window pulled narrow | Small or medium | Pointer | Stacked or compressed, compact, hover, right press, wheel |
| Desktop | Large | Pointer | As it stood, plus a modified wheel |
| Touch laptop | Large | Primary as stated | Ordinarily the trackpad: compact, and a finger still pans safely and holds for menus |
| Tablet with a trackpad | Medium or large | Primary as stated | The browser's word; where it keeps the screen primary, finger density stands, the safe side |

Which hand is primary on hybrid hardware is the browser's judgment,
and this decision takes it rather than second-guessing it with a
device list. The failure mode either way is mild: compact where a
finger occasionally lands (its touch actions and long press still
stand, by any-pointer and by event), or roomy where a trackpad
points. A pen states its own pointer type and a right press of its
own; it is read as the fine hand it is, and no long press is taken
from it.

CSS cannot share a media query without tooling this project does not
carry, so the queries stand once in `state/window-axes.ts` for the
script that must agree with the stylesheets (header columns, roll
rows), each module states its own, and a test holds the contract:
every width from the shared list, no finger token inside a width
block, the hand read only through the shared input queries, no hover
rule outside its query.

### Capability detection, not a device library

The famous libraries were judged, not waved at. UAParser.js is the
widest used: its current 2.x is AGPL-3.0 or a paid license, which a
MIT project does not take, and its 1.x MIT line is the older
database. Bowser is MIT and small (about 4.8 kB gzipped) and reads
Client Hints where they stand; device-detector-js is the same shape
with a larger database. All three answer the wrong question, on
evidence their own documentation states: since iPadOS 13, Safari on
a tablet asks for desktop sites and sends a Macintosh user agent, so
the device this decision most needs to get right is the one a user
agent cannot name - UAParser's own guide calls the reported system
unreliable there and offers a feature check as the workaround, which
is capability detection arriving through a dependency. Client Hints
are Chromium's; Safari and Firefox state none. And a user agent is
static where the axes move: a window resized or turned, a trackpad
attached, a second monitor, browser zoom - no string changes, while
the media queries re-state themselves and each pointer event names
the hand that actually landed. A library would also run after
hydration, flashing one density and settling into another, where a
media query knows at the first paint; and it would be a supply-chain
surface - exact pin, quarantine, registry, a database to keep
current - bought for a worse answer than the platform states free.
`navigator.maxTouchPoints` is not read either: it says a screen
exists, not which hand leads or what just pressed. Zero new
dependencies.

### The operations, by hand

| Operation | Pointer | Touch | Standing |
| --- | --- | --- | --- |
| Scroll a frame | Wheel, scrollbar, trackpad | One-finger swipe, native, with its momentum | Implemented; no gesture traps it |
| Zoom time (Song, a part, the roll) | Control or command wheel, a trackpad pinch arriving as one, presses | Two-finger pinch, presses | Implemented here |
| Context menu and clipboard | Right press, ContextMenu key | Long press, still for 550ms | Implemented here |
| Hover dress, tooltips | Where hover stands | None, and nothing essential behind it | Implemented here |
| Drag a block, note, envelope, ruler | The drag whole, fine | The same drag where the surface owns its touch; scroll-first where a tap alternative stands | As ADR 0032 and 0036, restated by hand |
| Paint drum steps, erase | Drag paints, right drag erases | Tap writes one step, brush erases, swipe scrolls, long press menus | Trade stated, unchanged in kind |
| Double-click to open | Double-click | Double tap where the browser states it, and a visible press everywhere it matters | Standing |
| Keys, shortcuts, step input, MIDI | Keyboard and hardware | Not promised | Unchanged |

A long press opens the surface's own context menu - the same event a
right press states, on a surface that states a menu - so no surface
keeps a second menu for the finger, and the clipboard, cut, copy,
paste here, duplicate, and delete stand by touch wherever they stand
by mouse. Travel past ten pixels, a scroll, a second finger, or a
release cancels it, because the press was the scroll or drag it
looked like. Where the menu stands, the gesture the press began is
cancelled first, as the platform cancels one, so a note, a step, or
a block previewed under the finger is discarded and never committed
under the menu - one gesture, no edit, no undo step - and the click
the release would state is suppressed. Fields are never taken.
Where the platform already states a context menu for a long press,
that menu stands and this one stands down.

A pinch steps the zoom levels a surface already states, never a
continuous scale beside them: the levels double, a level is crossed
where the span crosses half of one, and the music under the midpoint
stays under it, the sticky header or pitch gutter not zooming. The
second finger tells the surface first, so the edit the first finger
previewed is discarded rather than committed under the zoom. A
modified wheel gathers its deltas into the same levels, a trackpad
pinch and a wheel notch stating the same thing; a plain wheel is the
scroll it always was. Time alone zooms in the roll: the row height
is the hand's, not a second zoom to fight the first.

Deferred, with reasons rather than silence. Pinch on the drum grid,
the envelopes, and the slot list: none states zoom levels, and
inventing a scale for a gesture is a surface decision, not a
gesture one - the steps already grow by hand and scroll. Two-finger
pan in the roll: one finger draws there by design and the sliders
move time and pitch; a pan beside the pinch is worth having and is
its own slice, judged with the pinch in a hand first. Swipe
gestures beyond scrolling - swipe to switch modes, swipe to delete:
none, on purpose. The modes are tabs, delete is a menu verb with an
undo, and a hidden swipe over dense music is a gimmick that traps
the scroll it rides on. A larger drag threshold by hand: the
four-pixel threshold stands for both, because snapping governs what
a drag states and no finger has yet reported jitter here; real
hardware may revisit it. Continuous zoom, pinch to a fit, and a
density setting of the user's own: the levels and the browser's
primary stand until a hand says otherwise.

## Consequences

A tablet gets the instrument its width allows at the density its
finger needs, a narrow desktop window stops paying for a finger it
does not have, and the desktop whole is visually unchanged except
that a modified wheel zooms and hover dress stands where it always
visibly did. The clipboard is no longer desktop work. No domain,
format, audio, or state change; no new dependency; one pure module
of gesture judgments and one shell of events.

The costs, plainly. Two axes are more standings to keep true than
one breakpoint, and the test holds the tokens, not the look: a
coarse block can still crowd a medium window nobody measured. The
browser's primary-pointer word is taken on trust, and browsers
differ on hybrid hardware in ways no check here enumerates. A long
press is 550 milliseconds of nothing visibly happening - no
progress ring stands - and a still finger that meant to begin a
slow drag gets a menu instead, which Escape or an outside press
closes with nothing edited. Scripted pointer events in the smoke
run establish the wiring, not a finger: real touch timing, the
platform's own long-press and callout behavior, pinch as Safari
grants pointer events, momentum, a pen, a trackpad on a tablet, and
every audible claim remain owed real hardware, as ADR 0036 left
them. The scope there also stands: a phone is still the wrong place
to write a song, and a tablet, better furnished, is not promised
parity either.
