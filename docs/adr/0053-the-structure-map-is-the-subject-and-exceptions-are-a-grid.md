# ADR 0053: The structure map is the subject, and exceptions are a grid

- Status: Accepted
- Date: 2026-12-23
- Supersedes: [ADR 0045](0045-the-song-bar-states-its-two-levels-and-notices-stand-by-weight.md)
  in its layout part - the strip's blocks and the inspector's form.
  ADR 0045's notice routing, its title row, and its add dialog
  stand untouched.
- Extends: [ADR 0028](0028-sections-are-reusable-parts.md) (the song
  as a sequence of instances over an expanded timeline),
  [ADR 0051](0051-pictograms-over-words-and-fixed-control-sizes.md)
  (whose list of words kept as form commits loses one entry: there
  is no longer a Set exception commit to keep)

## Context

ADR 0045 named the Song screen's two levels and stood its blocks
half again as tall, and the screen still read the wrong way round.
The structure strip was a row of like buttons - every block the
same width whatever its part's length - so the song's form, the
one thing the strip exists to state, was the one thing it did not
show; the eye went to the expanded timeline, which is a display
and edits nothing, and the strip read as its accessory. The
exceptions had the same flatness in words: dropping a track was a
row of toggles, and excepting one bar was a small form - a track
chosen from a list, a bar from a list, a clip from a list, and a
commit press - whose answer could not be seen until it was read
back as text chips. Nothing on the screen showed the exceptions
where they stand: on the part, by track and bar.

## Decision

**The structure strip is a map, and the map is the screen's
subject.** Its blocks are connected - no gaps, shared edges, one
continuous row - and each block is as wide as its part is long:
the blocks share the strip's width in proportion to their bar
counts, so an eight-bar chorus stands twice as wide as a four-bar
intro and the song's form is the strip's shape. A block states its
part's name large, its instance label where one is set, its bars
and where they stand in the song, and its exception badges as
marked counts. The least widths stand where names must stay
readable; where they overflow, the map scrolls sideways in itself,
as the strip always did. Drag reorder, the menus, the tap gate,
and the double-click into the part are unchanged - the map is the
same surface, drawn as what it is.

**The timeline stands under the map as its display, dressed as
one.** It keeps its head row, its lanes, and its whole budget -
nothing is taken from its height or its reading - but the raised
panel, the red rule, and the large type belong to the map above
it, and the inspector now stands between the map and the
timeline, so the screen reads in the order it is worked: the
form, the form's editing, then the expansion the form derives.

**Exceptions are a grid, not a form.** The inspector states the
instance in hand as tracks down the side and the part's bars
across, over the part itself:

- A cell states its standing by shape and mark, never by color
  alone: a filled block where the part sounds as written, a
  hollow block at the part's own rest, the mute mark on a bar
  silenced for that track, and the swap mark with the clip's name
  where a clip replaces the part from that bar. A dropped track's
  row stands struck and dimmed under its header.
- A track's header is its drop press: it silences the track for
  this instance, or sounds it again, clearing its overrides on
  the way down, as the toggle row did - the press moved onto the
  row it governs.
- A cell press puts the cell in hand and opens its picker under
  the grid: the part as written, silence for that bar, or one
  clip of the track's own kind in full from that bar, the
  standing choice marked as pressed. Each pick is its one
  existing command; choosing the part clears that cell's
  override. The eraser over the grid clears every exception in
  the one command that already stood for it.

The model, the commands, and their refusals do not change: an
override is still stated by instance, track, and 1-based bar,
still refused past the part, over another, or on a silenced
track, in the domain's words, and a cell on a dropped track
states that refusal rather than opening a picker over a row that
cannot hold it. The three selects, the Set exception commit, the
toggle row, and the exception chips are gone; the label field
stays, a name being the one thing here that is text by nature.

## Consequences

Proportional widths are a wide window's property: at a phone's
width the least widths bind and the blocks read even, scrolling
as before - the form's proportions return with the room to state
them, and nothing else about the small window changes: the
inspector is still its sheet, the sheet's cap untouched, the
timeline's floor untouched. The grid spends the inspector's
height on eight rows that were three lines of presses; a part of
many bars scrolls its grid sideways inside the inspector rather
than shrinking its cells below a finger. What the grid cannot
state is an override's span: a clip picked at a bar sounds in
full for its own bars, and the cell states its first bar alone -
the expansion below states the rest, which is what a display is
for. Whether the map's proportions teach the form faster than
even blocks did, and whether the grid reads at a glance on a real
phone, are a person's eye on the deployed page, as they were for
the decision this one supersedes.

## Addendum (2026-12-23): the map dressed as a panel, the picker over the timeline

Six refinements from the maintainer's hands on the screen this
decision built, recorded together because they are one reading of
it: the map was the subject but not yet dressed as one, and the
picker still stood in the inspector's flow.

**The map has a head row, as the timeline does.** The word
Structure stood inside the strip, beside the blocks; it now
stands on top in its own head row, in the timeline head's dress -
the same letters, the song's counts at its right, the counts
leaving the title row, which keeps the name and the tools. Two
panels, two heads, one treatment.

**A block's length is a grid, and a start row stands over the
map.** The count in numbers ("8 bars / 9-16") is gone from the
blocks. In its place each block carries one unit cell per bar of
its part, a lane in miniature, and a dedicated row over the
blocks states each appearance's first bar at its left edge, in
the map's own proportions - a ruler's row, numbers being a
ruler's business. The block's accessible name still states its
bars in words; the grid is the sighted reading, the row the
positional one.

**The label is edited from the title.** The field and its Set
label commit stood in the inspector's line, a form tax on every
glance. The title itself is now the press - the name with a
pencil beside it - and opens the one small dialog holding the
field (full-modal at the small window, as ADR 0052 states for
dialogs there). This revises the sentence above that the label
field stays: the field stays, in the dialog; the line is the
title's again. ADR 0051's list of words kept as form commits
loses the same entry here as it lost Set exception there.

**The picker stands over the timeline.** It opened under the
grid and pushed the inspector's layout down; in the docked
presentation it is now portaled into an overlay standing over
the timeline lanes. In Song the timeline is only a playback
preview, so covering it while a choice is made costs nothing
that is being worked on. In the small window's sheet the picker
stands in the sheet as before - the sheet is already over the
song, and the choice stays beside the grid it answers.

**Excepted cells stand colored.** A silenced bar now fills red
behind its mute mark, and a replacement fills its track's own
color behind the swap mark and the clip's name. The marks stay:
color is a second carrier, never the only one, as the visual
direction has always required. The exception badges on the map's
blocks already spend the red the same way.

**A picker clip can be heard before it is chosen.** Each clip in
the picker carries its own hearing press beside the pick. The
hearing is the clip-audition path with the temporary assignment
set to the grid track exactly as the song states it - the
track's own preset slot for a note clip, the project's one kit
for a pattern - never the Clips mode's temporary assignment, so
what sounds is the clip as the song would play it on that track.
It is view state, like every audition: no command, no undo step,
no autosave, and picking, closing the picker, changing the
instance in hand, or pressing the song transport puts it down.
An empty preset slot on the track is stated instead of playing
silence, as the clip audition states it.

## Addendum (2026-12-24): the choice is a dialog, the fit is stated, the rows line up

Three refinements from the maintainer's hands on the screen the
addendum above dressed, and one on the map itself. Together they
retire the picker the addendum stood over the timeline.

**The choice is a dialog.** The picker stood over the timeline
in the docked presentation and in the sheet's flow in the small
window; the choice is now the shell's one short question about
the cell already pointed at - a dialog, modal in either
presentation, full-modal in a small window as ADR 0052 states -
and its title states the cell it answers: the track, the bar,
the part. The overlay the picker was portaled into, and the
stage that held it over the lanes, are gone. What the first
addendum said about covering a preview is retired with the
panel it described: a dialog asks its question and closes, an
accepted pick is the close, and a refusal - an overlap is still
the domain's to state - leaves it open on the cell it answers.

**The fit is stated before the choice.** A clip whose bars
would cross the part's end from the chosen bar was met as the
domain's refusal after the pick. It is now no choice at all:
the pure reading `clipFitsAt` - a clip's bars within the bars
from the bar to the part's end - greys the unfitting clips
where they stand in the dialog, disabled and dimmed, their
lengths in their own column so the reason reads at a glance.
The part as written and silence state no clip, and always
stand. A hearing stays live on a greyed row: hearing states no
setting, and a clip that fits nowhere here may still be worth
hearing before an earlier bar is chosen for it.

**The dialog's rows are a grid.** A clip's hearing, name, and
length stood as a wrapping row of pairs, their offsets
wandering with each name's length. They are now three columns
the dialog states once - hearing, name, length - so the
hearings line up, the names line up, and the lengths line up
down the list. The hearing itself is unchanged from the first
addendum: the track's own song sound, view state, stopped by
picking or by closing.

**The blocks share one row structure.** A block's rows sat at
different heights by what it carried - a badge or a label moved
its unit grid - because the rows were spread between the
block's edges. The block is now a grid of three stated rows -
head, unit grid, meta - the meta's row reserved at a line's
height even where a block carries no label and no badge, its
content footed at the block's bottom: names, unit grids, and
meta rows line up across the strip, at a desktop and a phone
alike. No height is spent: the reserved line stands inside the
heights the blocks already kept at both sizes.
