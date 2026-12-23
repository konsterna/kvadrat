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
