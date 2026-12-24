# ADR 0055: The tempo is one readout, and the transport states by icon color

- Status: Accepted
- Date: 2026-12-24
- Supersedes: [ADR 0040](0040-compact-chrome-the-music-keeps-the-window.md)
  in its tempo branch (the wide fine-pointer window no longer
  keeps an inline stepper; the readout and its dialog stand at
  every size). ADR 0040's compact chrome otherwise stands.
- Amends: [ADR 0051](0051-pictograms-over-words-and-fixed-control-sizes.md)
  in its toggle dress, for the transport alone (loop and follow
  state by their icons' color, not a lamp; the lamp rule stands
  everywhere else).

## Context

The transport stated the tempo two ways. Where space or a finger
asked, the number itself was the button and its dialog held the
slider (ADR 0040); only a wide window under a fine pointer kept
an inline stepper - a label, four keys, and the value, the widest
single control in the bar. One fact with two shapes meant two
places to learn, two surfaces for the smoke to state, and a
stepper whose tens a returning hand found only at one size.

The loop stated its standing three ways at once: a lamp, an
accent border, and its range as text inside the button - "off",
or "bars 1-8". The text broke the shell's own rule (ADR 0051):
the button is a stated fixed square, but the nowrap words set
its flex min-content, so the box grew with the range it named,
and its neighbor follow carried a lamp in the same dress as
every other toggle while stating a switch of the view, not of
the song.

And the bar could be cut. A flex row wraps whole items; it
cannot shrink an item under its min-content. The transport's
line carried two items sized by their content - the stepper's
unbreakable strip of label, keys, and value, and the loop
button's nowrap text - and in the small window the transport
group did not wrap at all, one nowrap row the full width of the
bar. Where the min-content outran the line, the excess met a
frame that slices rather than scrolls: the page and the shell
are `overflow: hidden` throughout, so the buttons standing
right of the tempo - loop and follow, at the row's right end -
are what the frame cut.

## Decision

**The tempo is one readout at every size.** The number is the
button; its dialog holds the slider at 40 to 240, the steppers,
the exact field, and the draft, committed once on Done as ADR
0040 stated. The inline stepper leaves the transport; the
`Stepper` control itself stays where dialogs and settings state
their numbers. The keyboard keeps its route: the dialog's slider,
keys, and field answer as they always did, and the readout itself
answers the up and down arrows - one beat, committed at once
through the same command route, the bounds holding. The stepper's
keys were separate tab stops walking the value; on the one button
the tempo now is, the vertical arrows are the closest equivalent,
and the button's name says so.

**The transport's toggles state by their icons' color.** Loop
and follow carry no lamp and no words in the layout: the Repeat
and LocateFixed pictograms stand dim (`--cream-dim`) while off
and lit cream while on, in the same fixed square every icon
button states, the accent border retired with the lamp so the
color is the one carrier on the surface. `aria-pressed` and the
names say the same to a reader - "Loop off", "Loop bars 1-8" -
and the timeline's loop-range control keeps its words, as it is
a selection over the music, not the toggle. Every other toggle
in the application keeps its lamp: this is an addendum to ADR
0051 scoped to the transport, not a new dress. The shared icon
button states the choice as a presentation - lamp by default,
icon where the transport asks - never as a second component.

**No transport control is sliced.** The bar's families are
boxes at every size, each wrapping whole inside itself: a line
that cannot hold a family folds the family as a unit, and a
family that cannot fit folds its own buttons whole, the small
window's transport group included. With the two content-sized
items gone - the stepper's strip and the loop's text - every
remaining transport control is a stated fixed box, so a fold is
always available and the frame's hidden overflow has nothing
of the transport's to cut. The smoke states it at the desktop
window: the tempo, loop, and follow boxes lie whole inside the
bar's box.

## Consequences

A wide pointer window gives up the one-press tens: a large tempo
move is the dialog's slider or its field, two presses where the
stepper's +10 was one. In exchange the tempo is the same control
at every size and under every hand, the bar is narrower by the
widest item it carried, and the loop's box is the square the
shell always claimed it was. The icon-color toggles are a
quieter statement than a lit lamp - color is their only surface
carrier, which ADR 0051's own caution names: the tooltip, the
name, and `aria-pressed` carry the fact for anyone the color
does not reach, and an icon that proves unreadable dim-versus-lit
is a defect against this record. The bar's groups, boxes now
rather than `display: contents`, wrap as families on a narrow
desktop where single buttons folded before - the row reads the
same where it fits whole, which is every window the design
measures.

## Addendum, 2026-12-24: the on standing is a filled ground

Dim against lit did not read at a glance. The decision above
named exactly that failure a defect against this record - an
icon that proves unreadable dim-versus-lit - and the deployed
page proved it one: a foreground color changing is a fact a
reader has to look for, not one that stands out. The icon-tone
pair now states the on standing as a filled tile: the ground
fills cream and the pictogram stands ink on it, while off keeps
a transparent ground and the dim pictogram. The carrier is the
ground, not the glyph's brightness; the box stays the fixed
square, the names and `aria-pressed` are unchanged, and no
other toggle's dress moves.
