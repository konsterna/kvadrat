# ADR 0032: Basic editing operations - own menus, a typed clipboard, drags, and a grabbable playhead

- Status: Accepted
- Date: 2026-12-20
- Amends: [ADR 0027](0027-radix-primitives-and-lucide-icons.md) (the
  menubar primitive stands at a point as well as in a bar and a row;
  no new primitive is admitted) and
  [ADR 0020](0020-drum-grid-is-a-reading.md) in one gesture (a right
  press on a step is a menu, a right drag still erases)

## Context

The maintainer worked in the four modes and found the operations every
editor taught a hand missing at the surface: right-click answered with
the browser's menu, cut, copy, and paste did not exist, a clip could
not be dragged onto a track, the sequence could not be reordered by
dragging it, and the playhead - the one line every timeline is about -
could not be grabbed. Much stood underneath already, and stating it is
part of the record: the piano roll dragged notes as a group, resized,
marqueed, and duplicated; a part's blocks moved, trimmed, and copied
under Alt with a ghost; clips carried an ellipsis menu; the ruler
sought on a click and looped on a drag; instances moved by inspector
presses. What was missing was the layer a hand reaches for first, and
its absence made finished gestures feel unfinished.

Three choices had to be made rather than drifted into. A context menu
is behavior that is hard to get right by hand, which is why ADR 0027
admitted Radix at all, but a further primitive argues its own case
there, and a new dependency argues supply chain beside it. A clipboard
could be the system one, text under a serialized shape, or the
application's own typed fragment. And the ruler already meant
something by dragging - whole bars looped - so a scrub had to stand
beside that meaning, not over it.

## Decision

### The menubar primitive, standing at a point

A right-click stands the surface's own menu where the pointer is: a
note or the empty roll, a drum step, a clip row or the library, a
block, an empty track, a track header, a part, an instance chip, the
section lane, a block in Song (its instance's verbs, below), and the
ruler. It is the menubar primitive ADR 0027 already admits, controlled
open over a one-pixel trigger at the pointer - arrow keys, typeahead,
Escape, an outside press closing it, the roles, and a menu near a
window edge opening back inside it - dressed from the same tokens,
its items the same actions and toggles the bar states, shortcuts at
the right because a menu is where shortcuts are learned.

The dedicated context-menu primitive was weighed and not admitted. It
would state plainer roles, and that is nearly all it would add: the
behavior family is the same, no menu here nests a submenu, and a new
exact-pinned dependency carries the supply-chain quarantine and a
second menu to dress and keep honest beside the two the menubar
already stands as. A hand-written menu was weighed below both: focus,
typeahead, collision, and dismissal are exactly the behavior ADR 0027
refused to re-earn. The price is the one the overflow menu already
pays, stated plainly: the roles say menubar where a reader might
expect a plain menu. A menu that must nest submenus over a canvas
would be the moment to argue the dedicated primitive properly.

Fields keep the native menu whole. The pure keyboard guard decides
from what the pointer stands on, so a name being typed keeps spelling
and paste, a select keeps its own, and no surface has to remember to
ask. The ContextMenu key and Shift+F10 arrive as the same event and
are answered at the element. An open menu owns the keyboard by the
guard that already stood, Space included, and focus returns to the
work the menu stood over, never to its pixel.

One gesture had two meanings to keep. A right drag on drum steps
erases, as it always did; a right press that never becomes that drag
is the step's menu, decided on release, because the platform's own
context menu event arrives before the release on one system and after
it on another. The event is answered, never obeyed twice.

### One typed clipboard, whole or refused

The clipboard is the application's own: one discriminated fragment at
a time - notes, drum hits, a clip, blocks, an instance, a part - held
as screen state beside the selection, never project data, not
autosaved and gone on reload. The system clipboard would need a
serialized shape, a parser, and a permission to move material inside
one song, and a fragment from another song names clips and sections
this one may not hold; cross-song material travels as a file, which
is what files are for.

Ctrl or Cmd with X, C, V, D, and A where a selection stands, Delete
as before, and the same verbs in the menus. What each level copies is
its musical fragment: the selected notes; a drum bar, a sound's row,
or the pattern whole, because the step grid holds buttons and no
marquee; a clip whole; a block, a track's blocks, or a part's blocks;
an instance with its exceptions; a part whole. A paste lands where a
hand pointed - the menu's tick and track, the piano roll cursor, the
focused bar, after the instance in hand - and nowhere a screen
guessed.

The rules are the pure module's, stated once. One gesture is one
command is one undo: notes and hits replace their clip whole, blocks
update their part whole, an instance or a part is inserted whole, all
commands the domain already had, so no domain or format change stands
under any of this. Whole or refused: a fragment past a clip end, a
part end, or the eight tracks, or naming material deleted since, is
refused by name with nothing pasted, because music silently shortened
is a surprise discovered by ear. Overlap and clip kind against track
stay the domain's judgment on the one command. Offsets are relative
inside the fragment and pitches stand as copied: pasting at a row does
not transpose, because the row a menu opened on is where the hand
was, not a transposition it asked for. Drum hits replace their own
cell at the copied velocity and hits nobody copied over stand. A cut
is held only where its deletion was accepted. Identity is minted
fresh where it is global, past the project and past the fragment
itself; a copied clip pasted into a part places the clip itself,
shared material as ADR 0028 states, and is refused by name where it
was deleted since, never resurrected from a snapshot.

The levels keep their meanings. A block in Song answers with its
instance's verbs and edits no block, because the expanded timeline
displays only and no gesture may guess which level it edits; a part's
blocks paste in Sections, exceptions stand in Song, and Sounds gains
no clipboard in this slice - a preset slot already duplicates and
saves as, and a sound fragment is a decision of its own.

### Drags are pointer gestures, judged by the domain

A clip drags from a part's dock onto its tracks, a ghost standing
where it would land, snapped as blocks are; the sequence's chips drag
to a new place, the insertion read from chip centers; notes copy
under Alt as blocks already did. Pointer gestures, not HTML5 drag and
drop: every gesture this application had is pointer capture and a
preview, and a second drag model with its own ghost and refusal shape
would be two hands to learn. Below a threshold a press is a click and
no command is asked for; a chip dropped in its own place and a clip
dropped outside the timeline are no command at all, not undo steps
that changed nothing.

A ghost dresses by the domain itself, the command applied to the
immutable project and read as legal or refused. No screen keeps a
second copy of overlap, kind, or the part end to color a preview, and
the refusal words still arrive from the command where a hand lets go.

### The playhead is grabbable, and the ruler keeps its drag

The playhead carries a handle in the Song ruler. Dragging it scrubs:
the engine's own seek at every stated tick, playing or stopped,
snapped as the ruler is, arrows moving a bar from the focused handle.
The ruler beside the handle still clicks to seek and drags whole bars
to loop, as it always did - two meanings standing beside each other,
each where a hand looks for it, the way hardware and the older DAWs
settled it. A loop range standing keeps the engine's rule whole
(ADR 0031): an explicit scrub past its end hears what stands there,
and enabling a range still enters it.

A part stands its own playhead now, and its ruler cues by click or
drag; the piano roll's ruler drags likewise. An audition is a rendered
buffer, so its scrub is a restart at each stated tick, the second pass
plus the cue so tails cross the join - not a tape dragged under a
head, stated plainly. A stopped cue is kept for the next play, Space
included; a sounding one is seeked directly, never re-rendered per
pixel.

## Consequences

The operations a hand reaches for first stand in every mode, one undo
step each, with refusals in words and no new dependency, domain
command, or format change. The pure readings - the clipboard whole,
insertion places, drop rows, cues, a command judged by the domain -
are tested without a browser, and the committed smoke test drives the
real gestures: a menu opened and escaped, an instance copied, pasted,
and undone, a chip reordered, the playhead scrubbed, a clip dropped, a
block pasted where a menu pointed, a part cued, notes copied whole.

The costs, plainly. The menu roles say menubar. The clipboard is one
fragment, inside one song, gone on reload; there is no history and no
cross-song paste. A part's blocks select one at a time still - a
track's or a part's blocks copy whole from a menu, but no marquee
stands in Sections, and a chord lane, a preset slot, and a track's
sound have no clipboard. The sequence drags by its chips, not by the
section lane, which displays. Scrubbing snaps as the ruler is set, so
a bar snap scrubs by bars until Snap says otherwise, and an audition
scrub restarts a buffer rather than bending one. Touch is not broken -
the gestures are pointer gestures and the menus answer the platform's
long press where it states a context menu - but no touch story is
claimed, and nothing here has been heard or handled on real hardware:
a sounding scrub, a drag under load, and a menu under a real hand are
owed the same listening every switch is.
