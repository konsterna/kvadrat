# UI design

The current interface, whole and in one place. This document is the
state of the implemented code, not its history: the decisions and
their reasons stand in the ADRs linked at the end, and where this
document and the code disagree, one of them is a bug. Deferred work
is marked deferred where it stands, never dressed as present.

Kvadrat is an 8-track chiptune DAW in one browser window. The window
is the surface: 100dvh, the page itself never scrolls, a fixed header
and status strip, and every work area scrolling inside its own frame.
One immutable project; every mode is a view and commands over it.
Radix unstyled primitives and Lucide icons, dressed from the design
tokens in CSS Modules; no component library, no utility CSS.

## The two hierarchies

Two stacks meet at the song, and no screen may guess which level it
edits:

```text
SONG > SECTION > CLIP        what plays, and when
SONG > TRACK   > SOUND       what it sounds like
```

- A **clip** is notes or a drum pattern. It holds no sound.
- A **section** is a reusable part: a name, bars, self-contained
  chords, and clips placed at relative ticks, closed inside the part.
  Editing a part changes every instance of it; there are no copies.
- The **song** is a sequence of section instances, each with a label,
  dropped tracks, and per-bar replacements and silences. The absolute
  timeline is a derived expansion, displayed, never edited block by
  block.
- A **track** owns its sound: a preset slot for a chip track, the
  project's one kit for the drum track. A **sound** is made in Sounds
  and assigned nowhere there; a track's sound is chosen on its header
  in Song.
- A clip heard in its editor sounds through a temporary sound -
  one source, never a pair: a track as the song plays it, a preset
  slot on a neutral seat, or a kit through the drum track (ADR
  0054). The editor's frame states the source on one button; its
  dialog chooses it, under a first line stating the final sound is
  decided by the track and this one is for hearing only. Switching
  it writes no command, no undo step, no autosave.

## The four modes

Sounds, Clips, Sections, Song - hierarchy order, small material
first, mode selection at the far left. Improvised performance (Loop)
is a separate axis, deferred to v2 beside user-imported samples, and
is never a fifth hierarchy tab; scenes stay reserved in the model and
formats with no interface.

| Mode | Owns | Does not own |
| --- | --- | --- |
| Sounds | The 256 preset slots and the synth panel: oscillator, envelopes, arpeggio, vibrato, duplicate, save-as, a two-octave keyboard and the computer keyboard beside it, held-note audition. Used-by is information. | Assignment to a track, any timeline. |
| Clips | The clip library whole - its rows in the order its bar's sort states: the project's own, by name, or by category, a view choice held on the screen and never saved (ADR 0056) - and one clip's editor - the piano roll or the drum step sequencer - in a frame stating its temporary sound. The clip looped alone, placed or not. Step input, plain, split, or compressed, and a MIDI keyboard. The pattern library dialog (ADR 0046): the named patterns as a radio list, the clip name as the one text field, a refusal in the dialog, one command and one undo step. | Placement, the project kit, a saved sound. |
| Sections | The parts with their usage, and one part open on its relative timeline: chords picked, blocks placed, moved, trimmed, copied, deleted inside the part, the clip dock, the part looped alone, and the draft dialog (ADR 0043): style and mode as segmented selections, parts as LED toggles, a refusal in the dialog, one command and one undo step, the same question whole on a small window. | The sequence, instance exceptions, track sound. |
| Song | The song bar in two named levels (ADR 0045), the structure level drawn as the screen's subject (ADR 0053): the title row - `Song - <title>` on its own row, and the bar's tools, the add press and Song settings by its icon alone - over the structure map under its own head row, named **Structure** in the dress the timeline's head wears, the song's counts at its right, its instances as connected blocks in order, each as wide as its part is long, so the song's form is the map's shape, a start row over the blocks stating each appearance's first bar and each block stating its length as one unit cell per bar, the blocks sharing one row structure - head, unit grid, meta - so those rows stand at one height across the strip; the instance inspector stands under the map - its title the label's press, the pencil opening the label dialog - its exceptions a grid of tracks by bars over the part, an excepted cell colored behind its mark (red for silence, the track's color for a replacement), a track header dropping the track, a cell opening the exception dialog that states what plays there instead - the part, silence, or one clip that fits the bars left in the part, a clip that would cross the part's end standing greyed and unchoosable, its length in a column of the dialog's aligned hearing, name, and length columns - each clip hearable first through the track's own song sound; and under them the expanded timeline, named **Timeline** in its own head row, display-only (ruler seek and bar loop, mute and solo, provenance badges), each track's sound on its header, Song settings and Mixer docked behind the title row's Settings toggle, and the song transport. The title never stands in the header, whose right hand states the build instead. What to add is a dialog's question: every part named with its bars, one press each, the structure template at its foot. | Block editing - a click selects the instance, a double-click opens the part. |

### The build stamp

The menu row's right hand is a readout, not a title: the release
version and the short hash of the commit the page was built from,
as `0.1.0 (9de93fb)`. The build states the revision - CI from the
commit it built, a local build from the checkout's own `.git` - and
a build that can name no commit states `dev` rather than guessing.
Credits states the version too, for a report; the stamp is the same
fact where a screenshot already shows it. In a small window the
stamp stands down with the wordmark, and Credits keeps the version;
the title keeps its own row small too (ADR 0045), its count beside
it giving ground, and the title is whole in Song settings at every
size.

### Transport ownership

The song transport - play, stop, position, tempo, loop range, follow,
the timeline snap and zoom - stands in Song only. Its controls are
stated fixed boxes, and the bar's families wrap whole inside
themselves at every size, so no transport control is ever sliced
by the frame (ADR 0055). Song's snap is one button and a dialog
(ADR 0056): the magnet and the standing word in the bar, and the
three choices as rows in the dialog, each stating what a drag or
a scrub lands on under it; the editors keep their own snap strips. Leaving Song stops
song playback: no invisible playback, ever. Each other level
auditions alone: a preset held in Sounds, a clip looped in Clips, a
part looped in Sections. Space sounds the subject on the screen, or
nothing where no subject stands open, and plays only from the page
itself - an open menu or dialog owns the keyboard whole, and fields
are never intercepted. The playhead is followed by page in Song, a
part, and the roll; a hand scrolling mid-run takes the view for that
run, and the switch is the application's, kept in the browser.

## The two axes: size and hand

How wide the window is and what points at it are separate facts, and
no rule may read one as the other. Capability is the evidence - the
platform's pointer and hover queries and each event's own pointer
type - never a user agent or a device list, because a tablet's
browser may state a desktop agent.

**Size governs layout alone**, in rem so it follows the reader's font:

- **Small (S)**, 48rem and under, with 30rem refinements: the stacked
  single column, compact chrome, icon controls, track headers in two
  rows above the timeline, inspectors as sheets - the instance
  inspector the whole window, modal (ADR 0040, addendum
  2026-12-26) - dense grids
  scrolling inside their own frames, editor bars as one sideways
  strip each.
- **Medium (M)**, to 72rem: the multi-pane panel compressed; a surface
  whose own content breaks at another width (the synth modules, a
  header word) states that width, for layout alone, from a tested
  list.
- **Large (L)**, past 72rem: the panel whole.

**Height is layout too** (ADR 0040, addendum 2026-12-26): a short
window - 30rem and under, a phone on its side the standing case -
scrolls the Song work column as one column, and the timeline frame
states a floor of its heading lanes and one track lane whole, its
own scroll reaching the rest. The fixed rows once took a 390-pixel
window whole and left the frame at zero height under the shell's
clipped edge, unreachable by any scroll. The header stands outside
the column, so the modes and the transport are never scrolled away,
and the page itself never scrolls, at any height.

**The hand governs density and operations alone:**

- A **coarse primary** pointer gets the 44-pixel main targets, the
  16-pixel fields, and the taller lanes and rows, at every size but
  the small Song lane, whose budget is the window's (below).
- **Any coarse pointer** gets the scroll-first touch actions, because
  touch-action governs touch alone and a mouse beside the finger never
  reads it.
- **Hover** dress and tooltips stand only where hover stands.
- A **fine primary** keeps the compact panel at every size: a desktop
  window pulled narrow stacks without growing.
- Safe-area insets are unconditional; they are the platform's own
  numbers, zero where none stand.

A test over the stylesheets holds the line: every width from the
shared list, no finger token inside a width block, no hover rule
outside its query.

## Controls: selection, toggle, action

The shape alone says whether a press picks, switches, or does.

- A **selection** is one of many: modes, an editor's snap, a tool,
  a kit, a waveform. Wide, it is a connected segmented control in an inset
  track, the standing segment filled, radio semantics, arrows walking
  it. Mode tabs wear the same track with tab roles.
- A **toggle** is an independent on or off: loop, follow, mute, solo,
  a panel, a silenced track, module power. A standalone button with
  an LED, lit with an accent border while on, `aria-pressed` saying
  the same. A toggle is never connected to its neighbors and never
  cycles. The transport's two toggles are the stated exception
  (ADR 0055 and its addendum): loop and follow carry no LED and no
  word in the layout - off, their pictograms stand dim on a
  transparent ground; on, the ground fills cream and the pictogram
  stands ink on it - in the same fixed square, their names and
  `aria-pressed` saying the same.
- A **plain action** is neither: no LED, no track.
- **Content is not a control family**: clip rows, preset slots,
  instances, blocks, and drum steps keep their own dress, because they
  are the material. A long named list stays a native select.
- **Pictograms over words, at fixed sizes** (ADR 0051): a control
  whose meaning an icon carries is its icon alone at every size -
  the modes, the toolbars' verbs, the palette's creation verbs -
  its word in the accessible name and the tooltip, never in the
  layout; and a control's box is stated, not measured from its
  content, so no wording in any language stretches a control or
  reflows its row. Lucide is the one icon source. What keeps its
  word is stated in the ADR: dialog titles and their answering
  buttons, field labels and the commit beside a field, menus, a
  confirming destructive press, selections stating values, and
  the person's own names for their material.
- Musical input is picked, not typed: grids, steppers and sliders at
  the domain's bounds, native selects; text only for a name, a title,
  a comment. A refusal is shown in the surface that earned it, in the
  domain's words. Edits save immediately; every gesture is one domain
  command and one undo step, a slider previewing a draft while it
  travels and committing once.

### Compact chrome in the small window

Compaction comes from fewer controls and stated rows, never from a
smaller target; a coarse hand keeps its 44 pixels throughout.

- **A toolbar selection is the one value standing**: the control's
  icon and its value, one button. A tap cycles to the next value,
  wrapping. A long press opens every choice in a dialog, the standing
  one marked - and so do a right press and the down arrow, because a
  long press alone is not a route; the arrows beside walk the values.
  The long press cancels on travel, a scroll, or a second finger, and
  its release states no click, so opening the dialog never also
  cycles. Cycling is for view state (snap, tool, note length, MIDI
  step duration, drum brush, grid, the Song settings
  panel choice); a choice that edits the music on the way past, a
  clip's bars above all, opens the dialog on the tap itself.
  Selections inside a work area - synth modules, docked settings,
  dialogs - keep their segments, because that panel is the work.
- **Tempo is a readout**: the number is the button, its dialog a
  slider at 40 to 240 with steppers, an exact field, and the draft
  large. Sliding states a draft; Done commits one command; Cancel,
  Escape, or the close discards it. This stands at every size and
  under every hand (ADR 0055) - no window keeps an inline stepper -
  and the readout itself answers the up and down arrows, one beat
  committed at once, so the keyboard steps the tempo without the
  dialog.
- **No zoom buttons where pinch stands.** A coarse primary pinches
  Song, a part, and the roll at every size, so those buttons are gone
  under a finger, a large tablet included. A fine primary keeps them
  at every size, beside the modified wheel and Song's View menu. The
  drum grid and envelopes state no zoom levels and never had buttons.
- **Icons and readouts alone.** The small header is two stated rows:
  the square and, where the menus stood, the file tool buttons -
  the menubar stands at the large window alone, and below it the
  bar's verbs stand as buttons in its row (ADR 0052); the four modes as icons
  with history and snap beside them; the transport whole. The wordmark
  and the build stamp stand down (the version whole in Credits, the
  title whole in Song settings and beside the Song panel),
  control words give ground to icons, and the essential readouts stand
  - position, tempo, a compact selection's value. Menus keep their
  words. Every icon control keeps its accessible name and title.
  Since ADR 0051 the pictogram rule is not the small window's alone:
  the toolbars and the modes are icons at every size, and only the
  header's compaction remains a small-window matter.
  Explanatory text is minimal everywhere: no interface text narrates
  what the UI already shows, and the instance hint stands down small.
  The song bar's title row is the one stated exception to the
  stand-down: it is the panel's name and carries its tools, in Song
  alone, at every size (ADR 0045).

Measured, coarse, on the built export: at 390 by 844 the header is
159 pixels (19 percent); before compact chrome it stood 352, and
352 again at 360 by 740, where it now stands 159 (22 percent).

### Track headers in the small window

Wide, the sticky header column stands beside the lanes - 220 pixels
in Song, 180 in a part, the name and sound one press, mute and solo
beside them. Small, that column was 160 of a 382-pixel timeline and
the music showed about 2.3 bars, so the headers leave it: two rows
of four chips above the timeline, Song and a part alike, each chip
its color edge, number, name as far as a quarter of the window goes,
and the **M** or **S** of its standing where one stands, never color
alone, its accessible name whole. The timeline keeps a 28-pixel
gutter - each lane's color and number, sticky, nothing pressed -
and the Sections, Chords, and Bars words stay for a reader, hidden
from the eye. One time axis still runs under all eight lanes, full
width; the timeline is never split into columns of tracks, and no
track hides behind a picker.

A chip in Song opens that track's sheet: the detail whole, mute and
solo as LED toggles with their words, and the one route to the same
sound dialog the header opens wide, replacing the sheet rather than
stacking over it; one sheet stands at the foot at a time. A chip in a
part opens the track's menu there, because the blocks are the part's
and the sound is Song's. A long press or right press on a chip is the
track's own menu either way, the quick mute included, never the only
route. A small Song lane stands 38 pixels under either hand, its
block 34, because the strip is height and the overview is what it
was bought for; this is the one size where a coarse lane is not
the taller one. The lane first stood 44, as a part's does; the
song bar's two named rows (ADR 0045) spend about ninety pixels
over the same window, and its addendum pays for them here -
a Song lane is a reading, where a part's lane, its blocks
dragged, keeps its 44 - and from the heading lanes, which stand
at their wide 26 pixels under the strip rather than a coarse
hand's 34.

Measured, coarse, at 390 by 844: strip 102 pixels, gutter 28, music
353 where 221 stood - about 3.7 bars of 96 where about 2.3 stood.
The timeline stood 464 where 571 had stood when the strip came;
the song bar's rows then spent about ninety of those pixels, and
the lanes and headings above are the trim that leaves all eight
lanes whole under the bar again - the smoke states the floor and
the lanes, and is the measurement. At 360
by 740 the music is 323 and five lanes stand whole; a short window
scrolls its lanes sooner and reads far more of each bar.

### Controls per size and hand

| | Small, coarse | Small, fine | Medium or large, coarse | Medium or large, fine |
| --- | --- | --- | --- | --- |
| Layout | Stacked, two header rows | Stacked, two header rows | Multi-pane, compressed or whole | Multi-pane, compressed or whole |
| Mode tabs | Icons, 44px | Icons, compact | Icons, 44px | Icons |
| Menus and file tools | Tool buttons, one overflow | Tool buttons, one overflow | Below large: tool buttons, one overflow; at large: the menubar | Below large: tool buttons, one overflow; at large: the menubar |
| Toolbar selection | One button; tap cycles, long press dialog | One button; click cycles, right-click or down-arrow dialog | Segments, 44px | Segments |
| Tempo | Readout and slider dialog | Readout and slider dialog | Readout and slider dialog | Readout and slider dialog |
| Zoom, Song/part/roll | Pinch | Buttons, modified wheel, View menu | Pinch | Buttons, modified wheel, View menu |
| Inspector | Instance: full modal; track and block: bottom sheet | Instance: full modal; track and block: bottom sheet | Docked | Docked |
| Track headers | Two rows of chips, 44px, a track sheet; 28px gutter, 38px lanes | Two rows of chips, compact; 28px gutter, 38px lanes | The sticky column, taller lanes | The sticky column |
| Targets and fields | 44px, 16px fields | Compact panel | 44px, 16px fields | Compact panel |
| Hover, tooltips | None where no hover | Where hover stands | None where no hover | Where hover stands |

## Dialogs, docked panels, and bottom sheets

- **Modal dialog**: reading (credits, shortcuts), or one short
  question about one thing already pointed at - a chord bar, a clip, a
  new clip, a track's sound, every choice of a compact selection, the
  tempo, the Song snap. Radix traps focus, answers Escape, returns focus. A modal
  never holds work done while the song plays. In the small window a
  modal is the whole window, a sheet from edge to edge with no
  floating frame (ADR 0052); at medium and large it keeps the panel.
- **Docked**: working in, beside or under the work, the level's
  audition still reachable - Song settings and Mixer in Song, the clip
  editors' frame, the part's clip dock, and, wide, the instance and
  block inspectors.
- **Snackbar**: at the foot of the window, over the work and under
  any dialog - where a notice stands when it is not the work
  (ADR 0045). Information (an outcome: a restore, a copy, an
  export) dismisses itself in four seconds; a warning (a refusal or
  a caveat at a surface, in the domain's words) in eight, because
  the person's next press is its answer. At most three stand, a
  repeat of one standing is stated once, and each carries its own
  close press - a timer is never the only way a fact leaves. A
  warning is an alert to a reader, information a status. The one
  failure class that blocks - an error the person must act on, a
  store refused, a stored autosave unread, an engine that cannot
  sound - is a modal dialog instead, never timed, answered by its
  one press, a newer failure replacing the one standing. The status
  strip at the head of the window states only where the hand
  stands: the breadcrumb, or the clip being placed.
- **Half-modal bottom sheet**: in a small window, the settings of the
  one thing in hand - a placed clip in a part, or a track in Song -
  over the foot of the window at no more than about half its height,
  the timeline standing above and keeping its height. The cap in a
  small window is 42 percent of it (ADR 0045's addendum): at the
  old 52 the sheet's top rose above the timeline's head - the song
  bar's rows had moved that head down - and covered the timeline
  whole, where the sheet's terms are that the music above stands
  clear of it. Non-modal on
  purpose: the music above stays reachable and another press restates
  the sheet. Escape, the close, and a drag down on the handle put it
  away, which puts the selection down; it scrolls inside itself and
  keeps the safe area. Move and trim stay on the block itself.
  One sheet stands at a time. Deferred: the docked Song settings and
  Mixer and the chord, clip, and track-sound dialogs are not sheeted -
  a track's sheet hands over to its sound dialog - and the sheet does
  not resize.
- **Full-modal sheet**: the one exception, the instance inspector in
  a small window (ADR 0040, addendum 2026-12-26). On a real phone
  the half sheet squeezed the timeline's head under its rule, and
  the exception grid is a working surface, not a glance: it takes
  the whole window as a modal, in the whole-window form ADR 0052
  states for dialogs there, the page behind it inert, the same
  grid and the same dialogs inside it, its close in its header
  putting the instance down and returning to the map. What the
  half form bought - another block's press restating it - is the
  price, stated in the addendum. Wide, the inspector stays docked.

## Gestures

| Operation | Touch (coarse) | Pointer (fine) | Keyboard |
| --- | --- | --- | --- |
| Scroll a dense frame | One-finger swipe, native | Wheel, trackpad | Focus and arrows where stated |
| Tap to select or open | The release of a still, lone, uncancelled finger, never the landing: a swipe, a scroll, a pinch, or a long press selects, opens, places, and sounds nothing | Click, as it always stood; a block in a part selects on a mouse landing | Enter and Space on the real button; focus the keyboard walks to selects a chip |
| Zoom Song, a part, the roll | Two-finger pinch through the stated levels, the music under the hand kept under it; the first finger's preview discarded | Buttons; control or command wheel, a trackpad pinch included; Song's View menu | The buttons and menu are reachable and named |
| The surface's own menu | Long press, held still; travel, a scroll, or a second finger cancels; the preview under the finger discarded, no click on release | Right press | The same verbs by shortcut and menus |
| A compact selection's dialog | Long press | Right press | Down arrow; arrows beside walk the values |
| Drag a block, note, chip | The surface's own drag where it owns its touch; click-only surfaces give the swipe back to scrolling, and Move earlier/later reorder a sequence | Drag; Alt copies notes; a clip dragged from the dock under a ghost the domain judges | Cut, copy, paste, duplicate, delete |
| Scrub | The playhead handle in Song; a part and a clip cued by their rulers | The same | Arrows on the focused handle move a bar |
| Hover | Nothing essential behind it | Dress and tooltips where hover stands | Focus dress everywhere |

An editing drag that owns its touch still begins where it lands -
its preview is the work - and commits nothing there: only the primary
pointer begins or travels it, a second finger discards the preview
whole and begins nothing, and a finger's selection, audition, and
ruler cue stand on the release that proved the press. A drum finger
writes the one step it tapped, still; a run is the mouse's. The
Sounds keyboard and the roll's pitch gutter answer the landing on
purpose, because they are instruments, not selections.

No swipe switches modes or deletes anything, on purpose: the modes
are tabs, delete is a menu verb with an undo, and a hidden swipe over
dense music traps the scroll it rides on. One typed clipboard stands
inside the song; a fragment that does not fit is refused whole.

## Accessibility

Real `button`, `a`, and `input` elements with visible text or an
`aria-label`; a label for every control; one `h1`; radio semantics
for a selection, `aria-pressed` for a toggle, tab roles for the modes
with manual activation, so a passing arrow key stops no playback.
Icon-only controls keep their name and title, and a compact selection's
name states its value and every route to its choices. A long press is
never the only route. Focus is dressed everywhere, dialogs trap and
return it, and the keyboard has one owner at a time, decided purely.
Track colors are chosen for color-vision diversity, and standing is
never color alone - an LED has `aria-pressed`, a segment is checked, a
badge is a word.

The gaps, plainly. A snackbar leaves on its timer whether or not
it was read; its close press is a second route, not a remedy for a
reader mid-sentence, and no notice history stands behind it - the
project and its undo are the record. The piano roll is Canvas:
notes are drawn, not listed, and its label says so; the keyboard auditions and writes
there and the toolbars carry the same edits, but a note-by-note reader
route does not exist. A semitone in the roll and a thirty-second step
are under 44 pixels even coarse; precise work is zoom and the sliders,
not a promise. A small Song block stands 40 pixels tall in its
44-pixel lane, and the 28-pixel gutter beside it is pressed by
nobody; mute and solo are two presses through a track's sheet where
the column stated one, and a long track name truncates on its chip,
whole in the sheet and the accessible name. The mode tabs
govern no tab-panel element, because the panels are the whole work
area. A non-modal sheet does not trap focus. Mode icons must be
learned where words were read. One real phone has used the page - a tap
defect found there was fixed and the phone improvements deployed - and
no tablet, pen, or Safari has verified any of this; the systematic
checks are emulated Chromium windows, size and hand emulated
separately, and scripted touches.

## Decisions

This document is the current state; these are why, in order:

- [0027](adr/0027-radix-primitives-and-lucide-icons.md) - Radix
  primitives and Lucide icons; modal for reading and one short
  question, docked for working in; picked, not typed; the window is
  the surface.
- [0028](adr/0028-sections-are-reusable-parts.md) - sections are
  reusable parts, the song a sequence of instances.
- [0029](adr/0029-five-modes-in-hierarchy-order.md) - the modes in
  hierarchy order (superseded in part by 0030).
- [0030](adr/0030-four-modes-transport-ownership-selection-vs-toggle.md)
  - four modes, transport ownership, selection versus toggle, Loop to
  v2.
- [0031](adr/0031-two-hierarchies-and-entering-a-loop.md) - the two
  hierarchies; Sounds assigns nothing; entering a loop range.
- [0032](adr/0032-basic-editing-operations.md) - own menus, a typed
  clipboard, drags, a grabbable playhead.
- [0033](adr/0033-sounds-is-a-synth-panel.md) - Sounds is a synth
  panel of modules, native sliders, and a keyboard.
- [0034](adr/0034-held-note-audition-in-the-worklet.md) - held voices
  in the worklet, by the hand that pressed them.
- [0035](adr/0035-midi-split-keyboard-and-settings.md) - a MIDI
  keyboard split for writing, settings drawn as the keyboard.
- [0036](adr/0036-a-phone-window-not-parity.md) - a phone window:
  playback, browsing, and basic edits, not parity.
- [0037](adr/0037-installable-and-offline-one-release-whole.md) -
  installable and offline, one release whole, an update never taken
  unasked.
- [0038](adr/0038-the-playhead-turns-the-page.md) - follow by page,
  never under a hand.
- [0039](adr/0039-size-and-hand-are-separate-axes.md) - size and hand
  are separate axes; long press and pinch.
- [0040](adr/0040-compact-chrome-the-music-keeps-the-window.md) -
  compact chrome: one value standing, a tempo slider, no zoom buttons
  where pinch stands, bottom sheets, icons and readouts.
- [0041](adr/0041-track-headers-above-a-small-timeline.md) - track
  headers above a small timeline: two rows of chips, a 28-pixel
  gutter, a track's sheet, one time axis.
- [0042](adr/0042-a-tap-is-answered-on-its-release.md) - a tap is
  answered on its release, never its landing; a second finger ends
  an editing gesture whole.
- [0043](adr/0043-a-draft-band-from-the-chord-lane.md) - a draft
  band from the chord lane.
- [0044](adr/0044-structure-templates-and-visible-harmony.md) -
  structure templates and visible harmony.
- [0045](adr/0045-the-song-bar-states-its-two-levels-and-notices-stand-by-weight.md)
  - the song bar states its two levels: a title row, Structure over
  Timeline, tools and a dialog for adding; and notices stand by
  weight - snackbars for outcomes and refusals, one dialog for a
  failure that must be acted on.
- [0051](adr/0051-pictograms-over-words-and-fixed-control-sizes.md)
  - pictograms over words, and controls at fixed sizes: localize by
  removing language, Lucide the one icon source, a control's box
  stated rather than measured from its wording.
- [0052](adr/0052-menus-stand-only-at-the-large-window.md) - menus
  stand only at the large window: below it the bar's verbs stand as
  tool buttons and one overflow, and a modal dialog in the small
  window is the whole window.
