# ADR 0027: Radix unstyled primitives and Lucide icons, not a component library whole

- Status: Accepted
- Date: 2026-12-20

## Context

AGENTS.md said, from the foundation on: CSS Modules with design
tokens, no component library, no utility CSS framework, and no
state-management library. The first three were one rule with one
fear behind it - a borrowed look. A styled library brings its own
panel, its own type, its own radii, and a theme system to argue
with, and Kvadrat's dark hardware panel with constructivist red,
cream, and black would become a skin over somebody else's product.
That fear stands, and this record does not retire it.

What changed is the shape of the screen. Every slice so far added
its verbs to one toolbar, because a button was the furniture the
page had: transport, modes, loop, undo, presets, panels, snap, zoom,
a demo picker, and five file buttons in one wrapping row. That is a
feature list, not an application shell. A DAW's verbs divide the way
every desktop application divides them - File, Edit, Song, View,
Help in a menubar, the transport always under the hand, panels
docked, reading matter in a dialog - and a menubar is exactly the
control whose behavior is hard and whose look is trivial. Roving
focus, arrow keys between menus, typeahead, Escape returning focus
to the trigger, submenus that open on intent rather than on a
diagonal mouse path, the roles and the checked states: none of that
is music, all of it is specified elsewhere, and hand-writing it here
would be a second, worse copy of a solved problem, tested by nobody.
A modal dialog is the same shape: focus trapped, the page behind
inert, Escape, focus returned where it came from.

So the rule as written refuses two different things with one word:
a borrowed appearance, which this project still refuses, and
borrowed behavior for platform-standard controls, which it now has a
concrete need for. The maintainer approved the narrowing explicitly,
with the packages named.

## Decision

Radix unstyled primitives and Lucide icons are allowed, and nothing
else the old rule refused is.

- `@radix-ui/react-menubar`, `@radix-ui/react-dialog`,
  `@radix-ui/react-tabs`, and `@radix-ui/react-tooltip`, exact
  versions in the lockfile like every dependency, MIT. They ship no
  styles. Every surface is dressed in CSS Modules from the existing
  design tokens, and standing is read from the data attributes Radix
  states. A further Radix primitive (a select, a slider, a context
  menu) is a new dependency and argues its own case in its own
  change; this record admits the four named, not the catalog.
- `lucide-react`, ISC, for icons. An icon never carries meaning
  alone: every icon button has an accessible name and a tooltip
  stating that name and its shortcut where one exists.
- Still banned, unchanged: a styled component library, a utility CSS
  framework, and a state-management library (ADR 0006). Radix holds
  no project state. Menus and dialogs receive handlers as props, the
  project stays one immutable value in the studio, and view state
  stays the studio's own.
- Modal is for reading, docked is for editing. Credits and the
  keyboard shortcuts are dialogs. Song, Mixer, the piano roll, the
  drums, and the presets stay docked with the transport reachable,
  because a mixer that cannot be touched while the song plays is not
  a mixer. A later slice that wants a dialog for an edit (a section,
  a chord, a clip) must say why that edit may take the transport
  away, or dock it.
- The keyboard has one owner at a time, decided purely. An open menu
  or dialog owns it whole; typing, a select, and editable content
  are never intercepted; Space plays only from the page itself,
  because a focused button, tab, or menu item is promised Space by
  the platform. The other shortcuts still apply from a button, so
  undo right after a pointer press works.

Why not the alternatives:

- MUI, or any styled library: the look is the product here. Its
  theme system, its type scale, and its surfaces would have to be
  fought token by token, its size is paid for controls this page
  does not use, and its styling runtime would sit beside CSS Modules
  as a second way to dress a button. It answers a question Kvadrat
  is not asking, which is how to look like a competent web
  application quickly.
- React Aria: the strongest rival, and the refusal is narrow. Its
  behavior is at least as careful, but it arrives as hooks and
  larger collections to assemble, with its own styling conventions
  in its components, where Radix arrives as four small unstyled
  packages that compose in JSX the way this page already reads. For
  a menubar, a dialog, tabs, and a tooltip, the smaller surface is
  the whole argument. If a control appears that Radix does badly - a
  combobox over 256 presets is the plausible one - this is the
  paragraph to re-litigate, with that control in hand.
- Native only: `dialog` and `popover` are real and were weighed. A
  native dialog traps focus and answers Escape, and for the credits
  alone it would do. There is no native menubar, no native tabs, and
  no native tooltip with a delay; the hard control would still be
  hand-written, and the page would carry two overlay behaviors with
  two focus stories. One primitive family, consistently, beats a
  native dialog beside a hand-rolled menu.
- Hand-written everything: the menubar's behavior is a specification
  somebody else maintains and tests across browsers. Writing it here
  spends the project's testing budget on arrow keys instead of on
  formats, commands, and sound, and the first version would be wrong
  in the places a keyboard user notices and a pointer user never
  does.

## Consequences

- Five new dependencies and their transitive packages, exact and
  lockfile-frozen, in the web shell only. The pure packages import
  none of them, and the CLI does not know they exist. The static
  export grows; the size is paid once, for behavior, not for a look.
- The shell is an application: a menubar carrying File, Edit, Song,
  View, and Help with shortcuts stated in the items, a transport row
  of icon buttons with the position, tempo, loop, mode tabs, history,
  snap, zoom, and panel toggles, and no row of text buttons
  duplicating the menus. The demo picker is a submenu; the lossy
  export offer stays a visible prompt beside its refusal as well as
  a File item, because a refusal whose remedy hides in a menu is a
  dead end.
- Space changes, and the change is a cost stated plainly: after
  pressing a button with the pointer, Space presses that button
  again instead of playing, until focus returns to the page. Before
  this record the studio stole Space from every button, which made
  the transport convenient and every control on the screen lie to a
  keyboard user. The shortcuts dialog and the user guide say so.
- The mode tabs govern the whole work area, editors included, so no
  tab panel element wraps them. That is a gap in the tab pattern -
  the triggers name no panel - stated in the code rather than dressed
  over with an empty panel. Activation is manual, because entering
  the loop machine stops playback and builds an audio graph, which a
  passing arrow key must not do; the value is controlled, so a switch
  the player refuses leaves the tab where it stood.
- A disabled icon button shows no tooltip, because a disabled button
  takes no pointer events. Its accessible name stands, and the menu
  item beside it states the same verb; undo with nothing to undo is
  the ordinary case.
- The browser smoke contract is preserved, not renegotiated: the song
  title in the header, `data-action` play, stop, undo, redo, and
  mode-loop as always-visible real buttons (a tab trigger is a
  button), the play button carrying its word as hidden text, and the
  position by its label. W19 needs no edit for this slice.
- Radix's roles and open states are now load-bearing for the keyboard
  guard, which reads them from the DOM. A Radix upgrade that renamed
  a role or a data attribute would break the guard quietly, so the
  reading lives in one small file and the smoke run drives the real
  controls.
- What this slice does not do: sections, chords, and clips still edit
  in the Song panel and the palette. Their dialogs or docked editors
  are a later slice, under the modal-is-for-reading rule above.

## Addendum, 2026-12-20: the arrange dialogs, and what modal may edit

The rule above said modal is for reading, docked is for editing, and
that a later slice wanting a dialog for an edit must say why that
edit may take the transport away. This is that slice, asked for
directly: arrange input was text boxes, and it should be proper
graphical dialogs. A chord bar was a field in the JSON notation, so
writing `C#m7/G#` meant remembering a grammar and spelling it right
before the domain would even judge the chord; a section's bars, a
tempo, and a meter were numbers typed into fields that could state
values no parser accepts; a new clip guessed its name, its two bars,
and its track. The JSON notation is a composition language for
agents, and it stays one. It was never a good control for a hand.

The answer to the rule is a distinction inside editing, not an
exception to it. An editor a person works in while the song plays -
the piano roll, the drums, the presets, the mixer, the loop grid -
stays docked with the transport reachable, unchanged. A short,
focused question about one thing already pointed at is different
work: this section's name and bars, this bar's chord, this clip,
this block, the clip about to exist. It has one subject, one
committing press, and it closes back onto the arrangement it was
opened from. That is the shape every DAW gives these edits, and
docking it instead would cost more than it saves: a panel that is
mostly absent, a chord grid competing with the timeline for the
same rows, and a picker still open about a bar the hand left long
ago. What modal takes away is stated plainly, because it is real:
while a dialog stands, the transport cannot be pressed and Space
presses the focused button, so a chord cannot be auditioned against
playback from inside the picker. The song keeps playing if it was
playing - a dialog stops nothing - and the edit lands in the player
like every other revision, so the next bar says what was picked.
Auditioning a chord before committing it is the plausible reason to
re-litigate this, and it would want a sound, not a dock.

So the rule, narrowed: **modal is for reading and for one short
question about one thing; docked is for working in.** A dialog that
grows a second subject, a list to browse, or work measured in
minutes has left the first kind and belongs in the work area.

What the dialogs are, and what they refuse to be:

- No new primitive. The dialog admitted above, native `select` and
  checkbox, and grids of real buttons dressed from the tokens. A
  Radix select or slider would buy a listbox the platform already
  has; the grids are buttons because a root, a quality, and a bass
  are choices to see at once, not a list to open.
- A picker cannot state a value the domain does not hold: twelve
  roots, the domain's own qualities, an optional bass, no chord and
  continuation as states beside the grids, steppers at the domain's
  bounds. Text stays only where the value is text, which is a name.
  The notation reader the Song panel used is deleted rather than
  kept beside the picker as an advanced field, because two ways to
  state one bar is two behaviors to keep true; JSON import is where
  that notation lives, whole.
- Spelling is still not domain data. The root grid spells sharps, as
  the lane does, and reads the flat name beside it as the other name
  of the same pitch class. A key-aware spelling remains the format
  package's private rule, for the reason the lane already states.
- Legality is still the domain's. A continuation opening the song,
  a section shrunk past a block, a clip deleted under its uses, a
  meter the clips do not fit: the command is stated and the refusal
  is shown in the dialog, where the hand is, not only in the status
  line behind the overlay. Controls are not pre-disabled to hide a
  rule the domain owns.
- One gesture, one command, where the gesture is one: a section's
  name and bars save together, a picked slot states an unstated
  section around it in the same command, and the bar beside this
  one sets a picked chord on the way, because a progression is
  written in a run. A new clip placed is two commands and still
  says two undo steps. A block dialog's presses are one command
  each and it stays open, restated from the project.
- The lanes are presses now. A section marker and every beat of the
  chord lane are real buttons with the bar, the beat, and the
  standing chord in their names, which is also the first keyboard
  route to a chord bar the arrangement has had. The cost is a tab
  stop a beat, which a long song makes many; the Song panel's bar
  presses are the shorter route, and roving focus over the lane is
  the fix if the stops bite, not removing the buttons.

## Addendum, 2026-12-20: the window whole, and the clip dock

The shell this record built was an application drawn on a document:
the page scrolled, the timeline stood as tall as its tracks, and the
clips were a narrow column beside it, each clip a card of two lines
with an Edit button and an ellipsis under it. A demo song holds 34
clips, so that column showed about a sixth of them, scrolled for
thousands of pixels, and stole timeline width to do it. The
maintainer asked for the two halves of one answer: the clips wide
enough to stand one to a line without scrolling, double-click to
edit, one ellipsis menu a row - and the application filling the
window, with no page scrolling at all.

So: **the window is the surface.** The root stands at `100dvh` and
does not scroll; the menubar, transport, and status strip are fixed
height, and the work area takes what is left, `min-height: 0` all the
way down. Every area holding more than it shows scrolls inside its
own frame - the timeline both ways, with the section, chord, and bar
lanes sticky over the tracks as the track headers already were
sticky past the bars; the clip dock; a docked editor, whose canvas
or grid takes the pixels its toolbars leave rather than stating a
height of its own; the Song and Mixer panels, capped at a share of
the window; a dialog, capped under the window with its body
scrolling. The song's one line - meter, key, kit, bars - moved from
the transport, where it wrapped the bar onto a second row at
ordinary widths, to the status strip, and the footer went: the
licenses it stated stand whole in Credits, the source link stands in
the strip, and an application spends its height on the song.

The clips are a dock across the window under the timeline, not a
wider sidebar. Dozens of short names are columns, and a sidebar wide
enough for two columns of one-line rows would take a third of the
timeline. Rows read down a column and into the next, by name, so a
clip stands with its family; one line each - the earliest
placement's track color as a square for notes or a disc for drums,
the name, bars, uses, and one ellipsis. The dock stands as tall as
its clips need to a share of the work area and scrolls inside itself
past that, the timeline keeping the rest, so a small window degrades
into two scrolling frames rather than a scrolling page. A filter by
name or kind stands in its bar. The block in hand stands at the end
of that bar, only while a block is selected.

The gestures: a click picks a clip up for placing, as before, and
says so in red and in the status line; a double-click, or Enter on
the focused row, opens its editor, putting placing down first -
a double-click arrives as two clicks that toggle placing, so without
that the editor could open over a gesture nobody meant to leave
standing. The ellipsis is the row's only other control: place, edit,
duplicate, rename, delete refused by its uses.

No new primitive, again. The ellipsis menu is the menubar this record
admits, standing alone with one menu in it, not the dropdown-menu
primitive argued in for one control: the behavior that matters -
arrows, typeahead, Escape returning focus, the roles, a menu near
the bottom of the window opening upward - is the same family, the
items are the same component the bar states, and the keyboard guard
already reads the roles it states. The cost, plainly: the roles say
menubar where a reader might expect a plain menu button. A second
menu beside a row, or a menu whose items are not verbs, is the moment
to argue the dropdown primitive properly.

What this does not do: no resizable split between timeline and dock
(the share is stated in CSS, and a drag handle is state to keep for a
proportion nobody has yet asked to change), no clip drag from the
dock onto a track, and no grouping headings in the dock - name order
already stands the leads together, and headings would spend the rows
the dock exists to save.
