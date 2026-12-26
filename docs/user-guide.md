# Kvadrat user guide

Kvadrat is an 8-track DAW for 8-bit chiptune pop that runs as one
static web page: seven chip tracks, one drum track, and four modes
in hierarchy order - **Sounds, Clips, Sections, Song** - over one
project. Tracks own sound; clips hold notes or steps; sections are
reusable parts; the song sequences them. That hierarchy is
composition, and it is the whole of v1: one complete song, made end
to end. Improvised performance is a separate axis, planned for v2. There is no account, no server,
and no upload. Your song stays in your browser and in the files you
save.

**Status, plainly:** Kvadrat is 0.x, released from v0.1.0
([release-notes-v0.1.0.md](release-notes-v0.1.0.md)). v1.0.0 has not
been released, and its acceptance has not been claimed; the formats
and factory presets may change during 0.x, every change stated in the
release notes that makes it. A preview site
stands at <https://kvadrat-5fo.pages.dev> - a preview address whose
URL will change when a custom domain or subdomain is put in place, and
whose browser autosaves will not follow a song there. The maintainer
has confirmed playback in Chrome on a Mac, auditioned both demos, made
one complete song end to end, verified that preview in a real browser,
and used the page on a real phone, where a tap defect was found and
fixed; Safari, dropouts under load, latency, and a real MIDI device
are still unverified (see [MILESTONES.md](MILESTONES.md)). This
guide describes the page as it is built today, including the things
it cannot do yet, which are collected under
[Known limits](#known-limits) at the end. Save `.kvadrat` files of
anything you care about.

Button and field names below are the words on the screen, in
**bold**.

## What you need

- A current browser with Web Audio and `AudioWorklet`.
- The page served in a **secure context**: over HTTPS, or over
  `http://localhost` for local use. `AudioWorklet` does not exist
  outside a secure context, so a page opened as a `file://` file, or
  served over plain HTTP at a LAN address such as
  `http://192.168.1.10:8000`, cannot play. Kvadrat says so in words
  naming the origin, instead of failing quietly; the remedy is to
  serve the same build over HTTPS or `http://localhost`.
- A keyboard and a pointing device are assumed for writing a song.
  The grid screens (drums, presets) are real buttons and work by
  keyboard; the piano roll is a canvas with keyboard audition, step
  input, and toolbar edits, and its notes are drawn, not listed. A
  small window gets a stacked layout for playback, browsing, and
  basic edits, and a finger gets its own density and operations at
  every size ([Phones, tablets, and hands](#phones-tablets-and-hands)
  below); touch has been used on one real phone, not a device matrix.

No browser plug-in, no `SharedArrayBuffer`, and no special hosting
headers are needed. Safari has not been checked yet; if playback
fails there, that is an open item, not something you did wrong.

To run it from a checkout instead of a hosted page:

```sh
pnpm install
pnpm dev
```

`pnpm dev` serves the app locally (a secure context, because it is
`localhost`). Building needs the acoustic drum samples and the demo
songs in place; a checkout without them fails the build by name
rather than shipping a page whose kit is quietly absent. See
[deployment.md](deployment.md).

## Phones, tablets, and hands

How wide the window is and what points at it are separate facts, and
the page reads them separately. Size decides the layout alone:
small at 48rem and under (the stacked single column, with
refinements below 30rem), medium to 72rem (the multi-pane panel
compressed), large past it. The hand decides the density and the
operations alone: a coarse primary pointer - a finger - gets
44-pixel main targets, fields no browser zooms to read, and taller
lanes, rows, and steps - the small Song lane the one exception,
below - while a mouse keeps the
compact panel at every size. So a tablet gets the layout its width
allows, slots beside the panel and full track headers, at a
finger's density; a desktop window pulled narrow stacks without
growing; and no device is detected or named anywhere - the browser
states its window and its pointer, and a trackpad attached or a
window turned restates both.

What each hand does:

- **Scroll.** One finger swipes a dense frame natively; a wheel or
  trackpad does the same. The page itself never scrolls sideways,
  in any mode at any size.
- **Zoom.** Two fingers pinch the Song timeline, a part's timeline,
  and the piano roll through the same zoom levels the presses
  state, the music under your fingers staying under them. Control
  or command with the wheel - a trackpad pinch included - does the
  same for a pointer. The drum grid and the envelopes state no zoom
  levels and are not pinched; their steps grow under a finger and
  scroll.
- **Menus and the clipboard.** A long press, held still, opens the
  same menu a right press opens - cut, copy, paste, duplicate,
  delete, wherever they stand. Moving, scrolling, or a second
  finger cancels it, and the note or step previewed under the
  finger is discarded, never written under the menu.
- **Hover.** Tooltips and hover dress stand only where a hand can
  hover. Nothing essential is behind them.

In a small window the chrome is compact, so the music keeps the
window. A toolbar choice - snap, a tool, a grid - is one button
stating the value standing: tap it for the next value, long-press it
(or right-click, or the down arrow) for every choice in a dialog. A
choice that edits the music, a clip's bars, opens that dialog on the
tap itself. The tempo is the number itself; press it for a slider at
40 to 240, steppers, and an exact field - Done states it as one
change, Cancel keeps the tempo standing. That readout and its dialog
stand at every size, and the readout's up and down arrows step the
tempo one beat at a time without opening it. Zoom buttons stand only where no pinch
does: a finger pinches, a mouse keeps its buttons, the modified
wheel, and the View menu. A placed clip in a part answers in a sheet
over the foot of the window, about half of it at most, the timeline
still above; close it, press Escape, or drag its handle down. An
instance in Song takes the whole window instead - a modal with its
exception grid, its close in its header - because the grid is work,
not a glance, and the half sheet squeezed the timeline it answered
for. Modes and controls are icons at this size, with the
position, tempo, and standing values still stated; every icon keeps
its name. Targets do not shrink - there are fewer controls, in stated
rows. [ui-design.md](ui-design.md) states the whole interface.

The track headers move too. Wide, they are the column beside the
lanes; small, that column took 42 percent of a phone's timeline and
left about two bars of music, so the eight tracks stand above the
timeline instead, two rows of four chips - color, number, name, and
an **M** or **S** where a track is muted or solo - in **Song** and
in a part in **Sections** alike. The lanes keep a slim gutter of
color and number and run full width on the one time axis, about 3.7
bars at 390 pixels where about 2.3 stood, all eight lanes standing
whole at that height. Press a chip in **Song** for that track's
sheet: **Mute** and **Solo** with their words, and **Choose sound**,
the same dialog the header opens wide. In a part a chip opens the
track's menu there - copy its blocks, paste, clear it - because the
sound lives in **Song**. A long press on a chip is the track's menu
either way, a quick mute in it. Mute is two presses where the column
stated one; that is what the bars cost.

A phone is still for playback, browsing, and basic edits, in that
order: the transport reachable without hunting, all four modes read
at a size a person can read, and the edits that are presses, picks,
and now menus. It is not a place to write a song comfortably. The
fine drags - a note trimmed exactly, an envelope painted frame by
frame - are on the page and not promised under a finger; painting a
run of drum steps by touch drag gives way to taps and the brush,
because the swipe scrolls. Keyboard shortcuts, step input, and a
MIDI keyboard remain keyboard work. A tablet is better furnished
and is not promised parity either.

Plainly: a smoke test states these contracts at emulated Chromium
windows, size and hand emulated separately. The maintainer has used
the page on a real phone - a tap defect found there was fixed and the
phone improvements deployed - and that is one phone, not a device
matrix; no real tablet has verified any of it. Safari and iOS - audio as a
phone grants it, the silent switch, an interruption mid-song, a
pinch and a long press as Safari grants them - are unchecked, as
are a phone's file picker and downloads. If playback fails on your
phone, that is an open item, not something you did wrong; the
desktop browser remains the checked place to work.

## Installing it, and offline

The hosted page can be installed as an app where the browser
offers it (Install in Chromium, Add to Home Screen in Safari),
and after a first visit it opens offline whole: the instrument,
both demos, and the acoustic kit are cached as one release, so
the page never mixes files from two versions. That first visit
carries the kit, about 3.3 MB beside the page. A new version is
offered, never taken: a banner asks, your song stays autosaved in
that browser either way, and declining keeps the version you have
until every tab closes. The cache is the browser's to evict under
storage pressure, and an installed window on a real phone is
unverified yet; a saved `.kvadrat` file remains the durable copy.

## First run: the demo songs

A first run opens **Soda Pop Heart**, an original technopop song in
C major at 148 BPM with sampled acoustic drums, 60 bars. (It also
carries five scenes as reserved data; v1 neither shows nor plays
them. See Known limits.) If your browser already holds an autosave, that song
opens instead; a demo never replaces stored work on its own.

Press **Play**, or the space bar. The counter in the header shows
bar and beat (`001.1`); the song bar states the title on its own
row, and the timeline's head states the meter, key, drum kit, and
bar count. **Pause** holds the position;
**Stop** returns to the cue, the place you last sought to, which is
the start until you seek. Click the **Bars** ruler to seek.

The other demo is **Square Heart**, chiptune pop in D major at
138 BPM with synthesized electronic drums, also 60 bars. Pick it in
the **File** menu's demo songs.

- While a demo stands untouched, the two demos switch freely.
- Once you have edited anything - an undone edit counts, because its
  redo branch is work - or when the standing song came from the
  autosave, **Open**, or **New**, loading a demo asks first, naming
  both songs. A confirmed load replaces the autosave at once, so
  **Save .kvadrat** first if you want to keep what stands.
- Loading the demo that already stands untouched does nothing and
  says so.

Both demos use all eight tracks, sections with a chord lane, and
factory presets, so every screen has something real to show. They
are ordinary Kvadrat JSON in
[`demos/`](../demos/README.md), MIT licensed like the code: read
them, remix them, ship the remix.

A good first ten minutes: play Soda Pop Heart in **Song**, drag
across a few bars of the ruler to loop the chorus, mute tracks with
**M** to hear the parts, click the chorus instance to see its one
exception, double-click it to open the part in **Sections** and loop
the part alone, then open a clip in **Clips** and hear it by itself.

## The four modes at a glance

The menubar is always there. **File** holds **New**, **Open...**,
**Paste JSON...**, the
**Demo songs**, **Save .kvadrat**, **Export JSON**, **Copy JSON**, and **Export
WAV**; **Edit** holds undo, redo, the selected instance's verbs, and
new clips; **Song** the song settings, mixer, and loop range; **View**
the mode, snap, and zoom; **Help** the keyboard shortcuts,
credits, and **GitHub** - the one route to the source. Under it, mode selection stands at the far left, and the
controls to its right belong to the mode you stand in. The song
transport - play or pause, stop, the position, the tempo - is in
**Song** only; the other modes audition their own level alone, and
leaving **Song** stops song playback, so nothing sounds invisibly.
Every icon states its name and shortcut in a tooltip. A status line
states where you stand (`Sections / chorus`). What happened, and
what was refused, stands at the foot of the window instead: an
outcome as a short note that leaves on its own, a refusal as a
warning that stands a little longer, each with its own close
button. A failure you must act on - a stored song that cannot be
read, a save the browser refused - stops you with a dialog, never
a note. Read them: Kvadrat refuses illegal edits by name instead
of silently doing something else.

Controls say what kind of choice they are. A selection - one of many,
the modes first - is a connected segmented control with the standing
choice filled. A toggle - an independent on or off, mute and solo
among them - is a standalone button with an LED, lit when on. The
transport's loop and follow toggles are the exception: no LED - off,
their pictograms stand dim; on, the button fills and the pictogram
stands dark on the filled ground. A plain
action is neither.

The modes stand in hierarchy order, small material first:

- **Sounds** - the 256 preset slots, where sounds are made. It assigns
  nothing.
- **Clips** - every note clip and drum pattern. A clip holds no sound.
- **Sections** - reusable parts: chords and clip placements, relative
  to the part. Editing a part changes every appearance.
- **Song** - the sequence of instances, one instance's exceptions,
  the expanded timeline displayed, and the song transport.

Two stacks meet at the song, not one (ADR 0031): **SONG > SECTION >
CLIP** and **SONG > TRACK > SOUND**. A clip is written in Clips, a part
in Sections, an exception on its instance in Song; a sound is made in
Sounds, and the sound a track plays is chosen on the track, in Song.

One project under all four, and edits save immediately: every accepted
edit is one undoable command, autosaved, so no editor offers a save
button that would save nothing. A drag is one command, committed on
release, however far it traveled; Escape during a drag discards it
whole.

Kvadrat fills the window, and the page itself never scrolls: the
menubar, control row, and status line stand, and every work area takes
the height that is left and scrolls inside itself where a song holds
more than the window shows.

## Editing, everywhere

Right-click the thing itself - a note or the empty roll, a drum step,
a clip, a block, an empty track, a track header, a part, an instance,
the ruler - and its own menu stands where the pointer is, shortcuts
stated in the items. Escape or a press outside closes it, the arrows
walk it, and the ContextMenu key answers at the focused element.
Text fields keep the browser's own menu, spelling and paste included.

One clipboard holds one fragment at a time: selected notes, a drum
bar, row, or pattern, a clip, blocks, an instance with its exceptions,
or a part whole. Ctrl/Cmd+X, C, and V cut, copy, and paste the material
in hand, and the menus state the same verbs where you pointed. A paste
is one undo step, whole or refused in words: a fragment past a clip or
part end, off the eight tracks, overlapping a block, or naming a clip
deleted since pastes nothing rather than the part that fit. Pitches
stand as copied - pasting at a row does not transpose - drum hits
replace their own cell, and a cut is held only where its deletion was
accepted. The clipboard is screen state inside one song: not autosaved,
gone on reload, and material between songs travels as a file.

## Song

The song is a sequence of instances of parts, never copies
(ADR 0028, ADR 0029, ADR 0030). The song bar states its two levels.
Its title row names the song - **Song -** and its title - and
carries the bar's two tools: the add button, and **Settings** by
its icon alone. Under it, the **Structure** map stands under its
own head row - named Structure as the timeline's head below names
it, the section and bar count at its right - and states the
appearances in order as blocks: number, name, label, one unit
cell per bar of the part, and a red badge where an appearance
differs (`1 override`, dropped tracks). A start row over the
blocks states each appearance's first bar at its left edge. The
map scrolls sideways inside itself where the song is long. Under
the map, the **Timeline** states every bar of the song, expanded;
its head row names it and states the meter, key, drum kit, and
bar count.
The add button asks what to add: every part, named with its bars,
sequenced **After** the instance in hand, or **At end** where none
stands selected. At the dialog's foot, **Structure template...**
replaces the parts and the sequence whole with one named shape -
**Pop form**, **AABA**, or **Technopop** - with **Suggested**
chords in the song's key (C major where it states none) or
**None**. Parts are reused, never copied:
the pop form's chorus is one part sequenced four times, its dropped
chorus that same part with the drum, bass, and arpeggio tracks
silenced on that one appearance. A template writes no clips; where
any part already holds a placed clip the whole template is refused
by name, and the one press is one undo step. The CLI states the
same template headlessly (`kvadrat template`, below).

A click selects an instance; a double-click, on the block, the
section lane, a chord, or a block in the timeline, opens the part
itself in **Sections**.

Left and Right walk the sequence; they never move an
instance by accident. Drag a chip along the strip to reorder the
sequence - the cream edge states where it would land, and its own
place is no command - and right-click a chip, the section lane, or a
block for the instance's verbs: edit its part, cut, copy, paste after
it, duplicate, move, remove. A block here answers for its instance,
never for the block, because the expanded timeline displays only.

Under the map, the expanded timeline displays what sounds: the
**Sections** lane, the **Chords** lane, the **Bars** ruler, and the
eight track rows, each header stating number, name, and preset or kit
with **M** and **S** - in a small window the headers are the two rows
of chips above the timeline and the lanes keep a gutter of color and
number ([Phones, tablets, and hands](#phones-tablets-and-hands)).
The name and sound are one button: press it to choose that track's
sound (below). A block that differs says why - **override** for
a per-bar replacement, **cut** where an override cut the part's
material out of its bar. Blocks do not drag here, on purpose: an
expanded block is derived, and a drag would have to guess whether you
meant the part, the appearance, or an exception. The mode you stand
in answers that instead. **Snap** in Song governs the ruler seek only:
the magnet button in the song bar states its standing - **Bar**,
**Beat**, or **Off** - and pressing it opens the dialog where the
choice is made, each row stating what a drag or a scrub lands on.

### One instance's exceptions

The inspector under the structure map states the selected appearance:
its part, bars, and badges; press its title - the name, with the
pencil beside it - for the **Label** dialog (**Set label** in the
dialog; empty text clears the label, and the part's name stands
again); move earlier and later, **Duplicate** (exceptions and all),
**Edit section**, and **Remove**. Under it, the **Exceptions**
grid: the tracks down the side, the part's bars across. A filled
block in a cell is the part sounding as written, a hollow one the
part's own rest there; the mute mark is a bar silenced, standing
red, and a cell naming a clip is that bar replaced, standing in
its track's color behind the name.

- **Drop a track**: press its header at the grid's left to silence
  it for this appearance whole, press it again to bring it back.
  The dropped chorus is a duplicate and a few presses, no copy.
  Silencing a track clears its overrides first, so a drop is one
  press, not an ordering puzzle.
- **Except one bar**: press its cell, and in the dialog that
  opens choose what plays there - the **Part** as written,
  **Silence** for that bar, or one clip in full from that bar.
  The clips stand in a grid - hearing, name, and length in
  columns that line up - and a clip longer than the bars left
  in the part stands greyed, unchoosable: the fit is stated
  before the choice, not refused after it. The part's material
  is cut out of that bar and resumes at the offset it would
  have reached. Pressing **Part** on an excepted cell clears
  that one exception; the eraser over the grid clears them all
  in one command.
- **Hear a clip first**: the play square beside a clip in the
  dialog sounds that clip through the track's own song sound -
  its preset, or the project's kit on the drum track - so the
  choice is heard as the song would play it, before it is made.
  The hearing sets nothing; press the square again to stop it,
  and picking or closing the dialog stops it too.

Legality is the domain's, refused in words: an override past the
part, overlapping another override on the track, or naming a silenced
track. There is no per-instance chord override; a final chorus whose
last bar reharmonizes is its own part.

### Loop range, seek, mute, and solo

- Click the **Bars** ruler to seek. Drag across the ruler to loop
  whole bars. Drag the red playhead handle in the ruler to scrub,
  playing or stopped, snapped as **Snap** is set - a bar snap scrubs
  by bars, **Off** by the tick - and the arrows move the focused
  handle a bar. Scrubbing past a loop range hears what stands there;
  the loop never drags an explicit seek back.
- The transport loop button is the repeat pictogram alone: dim
  on no ground while no range stands, and a filled tile - the
  pictogram dark on cream - while one does, its name stating the
  range (**Loop bars 9-16**) or **Loop off**. Turning it on restores the range you last used, or
  the first bars where there is none. Enabling a range - the button
  or a ruler drag - brings a playhead outside it to its start, so
  turning bars 1-4 on at bar 9 plays bars 1-4 rather than lighting a
  toggle playback never reaches. A playhead inside sounds on from
  where it stands, and seeking past the range afterward still hears
  what stands there: the loop never drags an explicit seek back.
- **M** and **S** on a track header - **Mute** and **Solo** in a
  small window's track sheet - are project data here: they undo,
  autosave, and travel into exports. If any track is solo, only solo
  tracks sound. Pressing the lit button again turns the track back
  on. Mute and solo are toggles: the lit LED is the state.

### Following the playhead

While music sounds, the view turns the page for you: it stands still
while the playhead is in sight, then flips once, shortly before the
playhead would leave, to the page the music is entering - a page at
a time, never the music flowing under a pinned playhead. A loop
returning, a clip wrapping, or playing from a seek far away turns
the page the same way. This stands in **Song**, in a part in
**Sections**, and in the piano roll, sideways only: the tracks or
pitches you scrolled to stay yours. It is what makes a song watchable
whole on a phone, where the timeline holds a few bars, and at a close
zoom anywhere.

Your hand wins. Scroll a surface sideways while it sounds and that
surface stops following for the rest of that run, so you can look at
the intro while the chorus plays; the next **Play** follows again,
as does turning **Follow** off and on. Scrolling up and down suspends nothing,
and no page turns in the middle of a drag. **Follow** is one switch
in three places, on by default: in **Song** its pictogram in the
transport, wearing the loop button's filled tile while on; in a part and the roll,
the LED toggle of the same name. Turn it off and no view moves on its own. It is an
application setting kept in that browser, never part of a song, so a
song you send somebody does not rearrange their window.

The timelines turn with the browser's smooth scroll, instantly where
you prefer reduced motion; the piano roll flips instantly for
everyone. The drum sequencer does not follow at all, on purpose: its
page is the one you chose, and it never jumps under a hand.

### A track's sound

Press a track's name and sound in its header, or, in a small window,
its chip above the timeline and then **Choose sound** in the sheet. A
chip track picks a
preset slot - **Search**, **Occupied**, **Empty**, or **All 256**, the
current slot marked, an empty slot allowed because silence is a stated
choice. The sounds the song already plays stand first, under **Used
in this song**, each stating the tracks naming it (`/ tracks 1, 3`,
this track's own `/ current` - an empty slot a track still names is
used, because silence is what it plays), and the rest under **Not
used**; the grouping holds under the search and the filing, and a
group with nothing in it is not shown. **Audition C4** sounds the
selection alone, no mixer or
effects, before **Use this sound** commits it as one undoable command.
Confirming the sound already standing commits nothing. The drum track
picks **Acoustic** or **Electronic**, the kit in use marked **(in
use)**, with **Kick**, **Snare**, and
**Hat** heard from the kit stated; the dialog says what the model
holds, one kit for the whole project, not a kit a track. Sounds are
made in **Sounds**; this is where a track is given one.

## Sections

The parts, each a row: name, bars, placements, and where it returns,
in words (`3 times in song: #4 "chorus" at bar 17, #7 "chorus-2" at
bar 37, ...`), with
**Add to song**, duplicate, and delete beside it, and **New section**
over the list. An unused part is allowed; deleting a sequenced one is
refused naming its uses. A duplicate is a real second part, fresh
identifiers and all - the one honest copy, asked for by name.
Right-click a part to copy it whole, paste a held part as a new one,
add it to the song, duplicate, or delete it.

Click a part to open it on its own relative timeline, bars numbered
from 1. **All sections** and the close at the end of the bar bring the
list back. The bar states the **Name** and **Rename**, **Bars**
stepped, **Loop part** (the part alone, through the tracks' real
sounds; the song is not rewritten), **Snap**, zoom, **Add to song**,
**Duplicate**, and **Delete**. Under it, the usage in words: edits here
change every instance; exceptions live in Song. Shrinking a part past
a placement is refused rather than the placement being cut quietly.

### Chords

A part's chord lane is self-contained: its first stated slot is never
a continuation, so a part means the same music wherever it is
sequenced. Click any beat for the chord picker: the **Whole bar** or
one **Beat**, a root of twelve (the flat name stands beside the
sharp), every quality the song format holds, an optional **Slash
bass**, **N.C.**, and **Continue .**, with the symbol you are
assembling stated large before you set it. The arrows beside it move
to the bar before or after, inside the same part, setting a chord you
picked on the way, so a progression is written in a run. Nothing
musical is typed; a refusal is stated in the dialog itself. While a
dialog stands the controls behind it cannot be pressed, and a chord
cannot be auditioned from inside its picker.

### Draft band

With chords stated, **Draft** in the part's bar writes a first band
from the chord lane: a **Style** (**Technopop**, **Chiptune**, or
**Lullaby**), the **Parts** you want (**Bass**, **Arpeggio**, **Pad**,
**Drums**, each its own switch), and what happens where material
already stands. **Fill empty only** refuses the whole draft if a
chosen track already holds a block in this part, and says which;
**Replace** replaces only those tracks' blocks in this part and keeps
the old clips in the library. What lands is ordinary clips on the
tracks whose roles are bass, arp, and pad, and the drum track, sounding
through the sounds already chosen - open them, edit them, move them,
delete them, or undo the whole draft in one step. The same chords and
choices always draft the same band; there is no dice roll. Slash chords
put the stated bass underneath, N.C. beats drop the pitched parts out
over the drums, and no melody is written: the top line is yours. A part
with no chords, or past 32 bars, is refused in the dialog by name. The
CLI states the same draft headlessly (`kvadrat draft`, below).

### Blocks in a part

A block is one clip placed on one track, closed inside the part: a
placement never crosses a section boundary, though drum ring-out,
envelope release, and effect tails sound past it. The same clip can
be placed many times; editing the clip changes every block of it.
Placements are free inside the part - any tick, trimmed at either
end, no looping inside a block, no overlap on a track. **Snap**
(**Bar**, **Beat**, **Off**) is a screen behavior over that.

- The clips stand under the timeline: drag one onto a track - the
  ghost states where it would land, red where the domain would refuse
  it - or pick one, then click a track to place it there. Pick it
  again to put it down.
- The part's playhead stands on its timeline, and its **Bars** ruler
  cues by click or drag: a sounding part restarts where you drag, a
  stopped one keeps the cue for **Loop part** or Space.
- Right-click a block to edit, cut, copy, paste after it, duplicate,
  or delete it, and to copy its track's blocks or the part's whole;
  right-click empty track to paste exactly there or clear the track.
  Blocks select one at a time; there is no marquee here, so a track's
  or a part's blocks are the larger fragments a menu copies.
- **Select** a block by clicking it; its **Edit clip**, **Duplicate**,
  and **Delete** stand under the clips while it stands selected.
- **Move** by dragging the body, across tracks too. A drum clip only
  fits the drum track, and a note clip only a chip track; an illegal
  drop is refused in words.
- **Trim** by dragging either end. Trimming changes which part of the
  clip sounds, never the clip. A note sounds if it starts inside the
  block's window, and is cut at the block's end; a drum hit inside
  the window rings out past it; a note that started before the window
  stays silent.
- **Duplicate** where the block ends, or drag with Alt/Option held to
  copy instead of moving. Ctrl/Cmd+D and Delete answer on the focused
  block. Deleting a block leaves the clip in the library.
- **Open** a block's clip by double-clicking it, or with **Edit clip**.

## Clips

The library whole in its mode: every clip, placed or not, in
columns of one-line rows - a chip in the color of the track its first
block stands on (a square for notes, a disc for drums, dim where
nothing places it), the name, its bars, and how many placements and
reserved scenes use it, stated in words. The bar's **Sort** states the
rows' order - **Project**, the order the project holds them in;
**Name**; or **Category**, the note clips before the drum patterns -
a choice of the screen only, never saved with the song. **Filter** narrows it by a piece of a name, or by `drum`
and `note`.

- Right-click a clip for its verbs - cut, copy, paste a held clip as
  new unplaced material, duplicate, rename, delete - and the library
  itself for a new clip or a paste. A copied clip pasted into a part
  places the clip itself, shared as clips are.
- Double-click a clip to edit it, placed or not; Enter on a focused
  clip does the same.
- **...** at the end of a row is that clip's whole menu: its editor,
  **Place in a section** (Sections, the clip in hand), **Duplicate**
  as the variation to edit next, **Rename...** (what uses it, the
  name, placements and scenes following), and **Delete clip**, refused
  in words by its uses where anything uses it - a reserved scene
  included, and v1 has no scene editor to clear that use (see Known
  limits).
- **New note clip...** and **New drum pattern...** ask first: a name
  (or none, for the first fresh one), bars stepped or picked, the
  track to **Hear through**, and whether the editor opens. A new clip
  stands unplaced: a clip holds no sound and no place until a section
  places one.
- **Pattern library...** adds a ready-made drum pattern instead of
  an empty one: **Four on the floor**, **Eight beat**, **Sixteen
  beat**, **Half time**, **Double time**, and fills of one and two
  bars, under a clip name the dialog offers and you can change. What
  lands is an ordinary drum clip, unplaced, exactly as if you had
  written it step by step - open it, edit it, place it, or undo the
  addition in one step. A pattern names sounds, never samples, so it
  sounds through whichever kit the song states, and the same pattern
  always adds the same clip. Grooves read the song's meter per beat;
  a fill is stated from its ending, and a song whose bars are too
  short to hold that ending is refused in the dialog by name. The
  CLI states the same addition headlessly (`kvadrat pattern`,
  below).

### The clip editor frame

One clip's editor stands in a frame that says where you are and how to
leave: **Clips** / the clip's name, **Edits save immediately**, and a
large **Close** - the breadcrumb, the close, and Escape all leave, and
none of them can lose work, because every edit already landed.

Because a clip holds no sound, the frame states its **temporary
sound** on one button - its one source: a **Track**, a **Preset**, or
a **Kit**. The button opens the **Temporary sound** dialog, whose
first line states the standing: the final sound is decided by the
track, and this sound is temporary, for hearing the clip only. A
track hears the clip exactly as that track plays it in the song; a
preset hears the slot itself, on a neutral seat, no track's place in
the mix claimed; a kit hears a pattern through the drum track in the
chosen kit rather than the project's. A clip opens at its track.
The choice is screen state only, never written to the clip and never
assigned to a track, so trying the other kit - or any preset -
changes neither the song nor its history; the project's kit changes
only on the drum track, in **Song**. An empty preset slot is named
silent in the dialog and before you press play. **Play clip** loops
the clip alone through that
sound, placed or not, unmuted in the audition copy only; **Stop clip**
and Space in the editor do the same work. To hear a clip in context,
loop its part in **Sections** or its bars in **Song**.

## Piano roll

One note clip on a canvas, pitch up the side, time across, a velocity
lane under it, inside the clip frame above: the temporary sound,
**Play clip**, and **Close** stand over it. Its own toolbars
state the **Clip** (switch clips here), **New clip**, and the clip's
**Bars** (1, 2, 4, 8, 16, 32, or its current count). Shortening a clip
under its notes is refused rather than deleting them quietly. Where
the editor was opened from a trimmed block, notes outside that window
stand dimmed; the clip alone still plays whole, because the window is
the block's, not the clip's.

Where the editor was opened from a block in a part that states
chords, the part's harmony stands over the clip: the chord's name
in the ruler where it takes over, its tone rows lit, and a note
outside the chord standing at its start drawn dimmed. Dimmed is
not forbidden - a melody may go anywhere, and the roll only makes
the harmony visible while you decide. A clip opened from the
library, or a part stating no chords, shows no chord marks.

### Tools and mouse

- **Draw**: press on empty roll to write a note at the **Length**
  value, velocity 100, and drag to state its length. The pitch sounds
  as you write.
- **Select**: drag on empty roll for a marquee; Shift adds to the
  standing selection. Shift-click a note toggles it in the selection.
- Drag a note's body to move the selection, Alt/Option held to copy
  it instead; drag either end to resize it. Clicking a note auditions
  it. Right-click a note for cut, copy, paste, duplicate, quantize,
  and delete; right-click empty roll to add a note or paste there.
  Ctrl/Cmd+V pastes at the cursor the ruler states.
- Click the pitch gutter on the left to hear a pitch. Click or drag
  the ruler to cue and scrub - a sounding clip audition restarts
  where you drag - and to put the step-input cursor there.
- The velocity lane: press or drag a note's stem to set velocity, for
  the whole selection where the note is in it.
- **Snap**: **Off**, **Bar**, **Beat**, **1/8**, **1/16**, **1/32**.
  There are no triplet snap values; triplets written in JSON are kept
  and played, and **Quantize** moves note starts to the stated grid,
  so quantizing a triplet at **1/16** will move it. Ends are not
  quantized.
- **Quantize**, **Duplicate** (the selection, one span later, where
  the clip holds the copies), and **Delete** are toolbar buttons as
  well as keys. Zoom with **-** and **+**; the **Time** and **Pitch**
  sliders scroll, as does the wheel (Shift for time).

### Computer keyboard and step input

Two rows of keys are an instrument, by physical key position, so the
shape is right on QWERTY, JIS, AZERTY, and the rest even where the
printed letters differ. On a QWERTY board the help line says it
plainly: keys Z-M and Q-P play, black keys on the rows over them,
seventeen keys a row. A clip opens with the lower row from C3 and the
upper from middle C. **[** and **]** shift the octave, as do **Oct -**
and **Oct +**, because Z and X are notes here.

Keys audition always. With **Step input** on, they also write: each
key writes a note of the **Length** value at the cursor and advances
it. **Rest** advances without writing, **Back** steps back, and
Backspace steps back and deletes what starts in that step. The left
and right arrows walk the step cursor in step mode.

Audition is the core's own chip voice for the temporary preset, held
while a key stands. It is the preset, not the mix.

### A MIDI keyboard, split for writing

In a browser with Web MIDI (Chrome and Edge; Safari does not carry it,
and the settings screen says so), a MIDI keyboard plays the temporary
preset, and with **Step input** on it writes. **Edit, Settings** draws
the keyboard itself - registers colored, every key wearing its
function, the split points dragged along the keys - and picks the
layout and the device. **Regular** is every key its pitch at its touch.
**Split** puts one function octave low (whole to thirty-second, dot,
triplet, rest, tie, back, erase), velocity in the middle (24 to the
accent at 127, touch ignored on purpose), and pitch high, so one hand
never leaves the keys. **25 keys** fits nine functions, three
velocities, and C to C; its modifier key cycles dot and triplet, and
tie and erase stay on the screen. A chord gathers until every pitch
key is released, then writes as one undo step and advances once; a
single note writes on its release, though it sounds on the press. The
strip over the roll states the standing duration and velocity and the
key map. The same screen switches MIDI input, audition, the computer
keyboard, and the autosave; settings are kept in the browser, never in
a song. No real MIDI device has been tested yet, and there is no
real-time recording, sustain pedal, or pitch bend.

## Drum step sequencer

One pattern as twelve rows of real buttons, in the layout both kits
share: Kick, Snare, Clap, Rim, Hat, Open hat, Tom high, Tom mid, Tom
low, Crash, Ride, Shaker. Switching kits never changes the pattern.

It stands in the same clip frame, its temporary sound stated on the
frame's button, like a note clip's. The toolbars state the
**Pattern**, **New pattern**, **Bars**,
the brush, the resolution, paging, and **Swing (song)**.

- Brushes: **Normal** (velocity 100), **Accent** (127), **Ghost**
  (55), and **Erase** - the JSON step characters' own numbers, so a
  pattern written here exports as the characters it looks like.
- Drag paints with the brush, right-drag erases, one command a
  gesture. Enter on a focused step toggles it with the brush. A
  right-click that never becomes a drag states the step's bar: cut,
  copy, or clear the bar, paste held hits there, duplicate the bar to
  the next, and the sound's row or the pattern whole. The grid holds
  no selection, so the bar, the row, and the pattern are the fragments;
  Ctrl/Cmd+X, C, V, and D act on the focused step's bar.
- **1/16** or **1/32**, two bars a page, with the previous- and
  next-bars buttons beside the page readout.
- Click a sound's name to audition it through the core's own hit.
- The kit here is temporary, never project data: a pattern opens at
  the project kit, through its drum track; picking another pattern
  stands it there again. Choosing the other kit in the frame's
  **Temporary sound** dialog saves nothing - no undo step, no
  autosave - while hit audition and **Play clip** follow it. The
  project's kit changes only on the drum track, in **Song**. The
  acoustic kit's samples are
  fetched and judged even in an electronic song; a sample that did
  not arrive is refused by name, never replaced with the electronic
  kit quietly.
- **Swing (song)** is the song's swing, 0 to 100, not the pattern's:
  it delays every odd sixteenth on every track, in playback and in
  WAV export alike, and touches nothing else. At 100 the odd
  sixteenth sits two thirds through the eighth. The slider commits
  once, when the gesture ends.

The grid is a reading over a domain that allows any tick, so nothing
is lost by looking at it: hits off the stated grid are marked in the
step they fall in and listed under the grid (`n off the 1/16 grid,
kept:`), deletable one at a time; a custom velocity shows its number
on the cell; a stack of hits shows its count. A trimmed placement
dims the steps outside its window and says they do not sound in this
placement; an unplaced pattern plays alone from the frame, and the
song does not play it yet.

## Sounds

Sounds makes sounds and assigns nothing (ADR 0031): the sound a track
plays is chosen on its header in **Song**. All 256 slots as real
buttons, 000 to 255, with
the count of slots held, and **Edits save immediately** beside the
heading: an envelope drag is a command, not a draft. A new project and an imported JSON song carry
the 64 factory presets in slots 0 to 63 ([factory-presets.md](factory-presets.md));
the rest are empty, and an empty slot is silence. Slots are editable,
factory slots included, and the edit is in your project, not in the
factory set.

- **Search** by name; **Show** filters to **All 256**, **Occupied**,
  **Custom**, or **Empty**. A factory category (lead, arp, bass, pad,
  pluck, FX, percussion) stands only while a slot holds that factory
  preset whole; edit it and the slot reads `custom`, because category
  is catalog metadata, not song data. The panel also states which
  tracks use the slot.
- An empty slot offers **New preset**. An occupied one stands in the
  panel's modules - **Oscillator**, **Envelope**, **Arpeggio**,
  **Vibrato** - with its name and **Rename** in the header, beside
  **Duplicate** (whole, into the first empty slot), **Clear**, and
  **Save as...**: a name, then **Save copy** into the first empty
  slot, the source untouched - the way to keep a factory preset and
  edit your own beside it. A taken or unparsable name is refused in
  words. Clearing a slot a track names warns first, naming the track,
  because it leaves silence there. Which tracks name a slot stands on
  its row and beside the editor - what an edit or a clear would change,
  stated, never a control here - and picking a slot to look at changes
  nothing. A slot's right-click states its own verbs - audition,
  duplicate, save as, clear - and a double-click auditions it.
- The **Oscillator** draws the voice two cycles wide, a pulse high
  for exactly its duty; **Waveform** (**Pulse**, **Triangle**,
  **Noise**) and **Base duty** (12.5, 25, 50, or 75 percent, pulse
  only) are picked by their drawings. Noise draws a fixed shape,
  because a preset carries no register state.
- The keyboard under the panel sounds the preset alone: two octaves
  of keys, the octave stepped, **Velocity** on a slider, a pointer
  gliding across keys, and the computer keyboard's two rows (Z-M and
  Q-P, brackets for the octave, Space for the last note) playing the
  same notes. A key holds its note for as long as it stands - the
  preset alone, no mixer and no sends - so a pad's loop can be heard
  settling; letting go is a short fade, because the model has no
  release stage. A MIDI keyboard plays the standing preset here too.
  A preset that sounds right alone may still need its track level set
  in the song file.

### Envelopes, arpeggio, vibrato

**Volume**, **Pitch**, and (pulse only) **Duty** envelopes are drawn
as the frames the project stores: one stepped bar per 1/60-second
frame, at most 128 frames, no curve fitted over them. A frame is
1/60 second whatever the tempo, so a decay is a duration, not a note
value. Volume is 4-bit, 0 to 15; pitch is cents, -2400 to 2400; duty
is one of the four cycles. Without a loop start the last value holds
while the note is held - there is no release in the model, so a
sustained preset ends where the note ends and a percussive one decays
to zero on its own.

The envelope stands against its axes - levels, octaves of cents, or
the four duty cycles at the left, frames under a short one and seconds
under a long one, the loop region in red. Drag to paint frames, one
command a gesture, Escape discarding it. The pointer is never the
only route: the frame values stand in text, sliders state the held
**Frame**, its value, and **Loop from**, **Exact** states what a
slider step cannot (pitch to one cent, where a drag states ten),
**+ Frame** and **- Frame** insert and delete, **Loop** is an LED
toggle, and each module's **On** toggle states or takes away the
whole thing - undo holds what stood. Every slider previews while it
travels and commits once when the hand lets go, so a drag is one undo
step, and its readout is exact, in its own unit.

The **Arpeggio** is semitone steps against a zero axis (2 to 16
offsets, -24 to 24, cycled while held), painted by drag, the held
step and **Frames / step** on sliders; 2 frames a step is the classic
chip blur. Remember an arpeggio preset decides the chord quality of
every note written through it. The **Vibrato** is **Delay**, **Rate**,
and **Depth** on sliders, the curve the oscillator states drawn over
them and moving as a slider travels; the factory leads take vibrato
only after a delay, so a note starts straight and moves once held.

There is no per-preset noise mode in version 1: long or short LFSR
mode is render-wide character, and adding a field would be a format
decision.


## Mixer and effects, as implemented

The sound engine has, per track, volume, pan, mute, solo, and delay
and reverb sends; a send delay (beat division, feedback, level; the
feedback path darkens, and 100 percent feedback is a long stable
tail, not an unstable loop); a send reverb (size and level); and a
stereo-linked master limiter, always on, ceiling 0.98, leaving a mix
already under it untouched. Playback and WAV export run the same
rendering code, effect tails included.

**Mixer**, under **Settings** in **Song** itself, is the panel: every track's name, role,
volume, pan, delay and reverb sends, mute, and solo, and the delay
(time as a note value, feedback, level) and reverb (size, level)
they feed. A slider commits once, on release, so one drag is one
undo step, and the keyboard reaches the same values. There is no
master control, because the limiter has no setting. Swing and the
drum kit stand in the step sequencer. An edit while playing governs
what starts next; a changed delay or reverb rebuilds its lines, tail
cut. The same values are JSON fields (`mixer` per track, `effects`
per song); see [ai-composition-guide.md](ai-composition-guide.md)
for starting levels, and the demo songs for worked mixes.

There are no per-track plug-in chains and no automation lanes in v1,
by decision. Expression comes from note velocity and preset
envelopes.

## Files

Three formats, three jobs. Nothing is ever lost silently.

### Save .kvadrat - the project

The canonical, exact project: a custom chunked binary with CRC checks
([binary-format.md](binary-format.md)). It holds everything the
editor can make, including off-grid notes, part placements, the sequence, edited
preset slots, and every setting the panels state. **Save .kvadrat**
downloads it under a name made from the title (letters, digits, dash,
and underscore kept; a title in another script alone downloads as
`untitled`, with the title inside the file untouched). This is the
file to keep.

### Open

**Open** takes a `.kvadrat` project or a JSON song, judged by content
and never by file name. A refusal states every reason in the status
line and leaves the standing song alone.

The file is parsed before anything is asked, so a file that does not
open never asks. Then the demo rule decides: an untouched demo is
replaced freely, and edited or stored work asks first, naming the
file, the song standing, and the autosave. A cancel leaves both
exactly as they stood; a confirmed open replaces the autosave at
once, so save `.kvadrat` first to keep the current song.

### Paste JSON - the AI composition entrance

**Paste JSON...** in the **File** menu opens a song from text
instead of a file: paste one whole JSON document - the song an AI
agent wrote, from the [AI composition guide](ai-composition-guide.md) -
and press **Open song**. The judging is the file import's own, so a
paste and a file with the same text open or refuse identically. A
refusal stands in the dialog, every error in the document's own
names, where the text can be corrected and opened again; the
standing song is untouched. A valid paste then opens exactly as
**Open** does: the same confirmation over edited or stored work,
and the autosave replaced at once. The pasted text itself is kept
nowhere - closing the dialog loses it.

**Copy JSON**, beside **Export JSON**, puts the exact export's
text on the clipboard, for handing the standing song to an agent
as text. It is exact only: where the project is not exactly
representable it copies nothing and states why, and the lossy way
stays a file chosen in the menu.

### Export JSON - the composition format

JSON is the language a person or an AI agent writes a song in:
sections with base clips and per-bar overrides, notes and drums as
compact strings ([json-format.md](json-format.md),
[ai-composition-guide.md](ai-composition-guide.md)). It is not a dump
of the project, so it cannot say everything the binary holds: a note
nudged off the grid, overlapping notes where notation states one
event at a time, a drum hit between step velocities, a placement
starting off a bar line or crossing a section boundary, and more.

- **Export JSON** succeeds only where the project is exactly
  representable, arrangement included. Otherwise it writes no file,
  lists every unrepresentable item, and offers **Export lossy JSON**.
- **Export lossy JSON** is the explicit second choice, never the
  default. It quantizes and drops what JSON cannot say and reports
  every change in a warning note at the foot of the window. Read
  that report; keep the `.kvadrat` file as the real song.

A song that came in as JSON and was edited only in ways JSON can say
exports back exactly, and JSON to binary to JSON is stable.

### Export WAV

Stereo 16-bit PCM at 48000 hertz, the same engine playback runs, with
the master limiter and a two-second tail for delays, reverb, and the
last cymbal. There are no options: the same song renders the same
file everywhere, in the page and in the CLI. The render is
synchronous, so a long song blocks the page while **Rendering WAV.**
stands in a note at the foot of the window; that is stated rather
than hidden, and a worker is a later decision. A song sounding the acoustic kit fetches
the bundled samples; a sample that does not arrive is refused by
name.

The song is what exports. A loop range and reserved scenes do not
change the file; project mute and solo do.

### The CLI

From a checkout, the same parsers, exporter, and renderer run
headlessly, so the page and the CLI cannot disagree about a file:

```sh
pnpm kvadrat validate song.json
pnpm kvadrat json-to-binary song.json song.kvadrat
pnpm kvadrat binary-to-json song.kvadrat song.json
pnpm kvadrat render song.json song.wav
```

See [cli.md](cli.md). There is no published or installable CLI yet;
it runs from a checkout.

## Autosave

Every accepted edit autosaves the canonical binary project into your
browser's `localStorage`, one key, one song, for that origin. The
binary is exact, so autosave holds everything the editor can make,
and its CRC and version checks judge corruption.

- Reopening the page restores it. A corrupt or old autosave can never
  prevent the app opening: the demo (or an empty project) opens
  beside it, the refusal is stated, and the stored text stays
  untouched until you actually edit or load something.
- **New**, **Open**, and a confirmed demo load replace it at once.
  There is no autosave history and no second slot.
- It is per browser, per origin, and per profile. A different domain,
  a private window, cleared site data, or a quota refusal means it is
  not there; a write refusal is stated rather than swallowed, and
  file save still works.
- Undo history is not autosaved. Reloading restores the song, not the
  steps that made it.

Autosave is a safety net, not storage. Save `.kvadrat` files.

## Starting from empty

**New** asks first, then makes `Untitled`: 120 BPM, 4/4, one 4-bar
section, acoustic kit, seven chip tracks (lead, harmony, arp, bass,
pad, noise, other) and drums, the factory presets in the first 64
slots, and every chip track naming slot 0, `square-lead`. Make sounds
in **Sounds**, write clips in **Clips**, place them in the part in
**Sections**, and in **Song** sequence the part and give each track its
sound from its header - the two stacks, SONG over SECTION over CLIP and
SONG over TRACK over SOUND.

**Song settings**, under **Settings** in **Song** itself (Song settings and Mixer are one selection there, and neither stands in another mode), is where the song itself is set: title,
author, comment, tempo stepped (the same tempo the transport's
readout states, there as a slider dialog), meter
stepped, key picked, and the sections, each a press into **Sections**
with its chord bars as presses into the picker, and **New section...**
beside them. Setting a chord in a
section that states none states the section around it, the other
bars `N.C.`. The JSON chord notation (`Am . F G7`) is the agents'
composition language and stays in JSON; the page picks. Sections are
parts: adding or removing an instance shifts what follows whole,
editing a part changes every appearance, and shrinking a part past a
placement, or changing the meter under clips and chord
slots written to the old bar line, is refused in words rather than
the music being re-read - so set the meter before writing, or start
that song in JSON. A clip in the library duplicates whole as the
variation to edit next, renames with its placements and scenes
following (a clip name is an identifier: lowercase, digits, dash),
and deletes where nothing uses it, its uses stated either way.
Stating the skeleton in JSON and editing it here stays an equal
route, and it is the route an AI agent takes; the minimal song in
[ai-composition-guide.md](ai-composition-guide.md) is a working
skeleton to copy.

## Keyboard shortcuts

Ctrl/Cmd means Control on Windows and Linux, Command on macOS.
Typing in a field is never intercepted, on any screen, and an open
menu or dialog owns the keyboard whole. Enter works every button, and
a focused button, tab, or menu item keeps Space for itself: Space
plays from the page itself, so after pressing a button with the
pointer, Space presses that button again until focus returns to the
page. Undo and the other shortcuts still work from a button.

### Everywhere

| Key | What it does |
| --- | --- |
| Space | The standing mode's own sound, from the page itself: the song in Song, the preset in Sounds, an open clip in Clips, an open part in Sections. No screen starts the song but Song |
| Ctrl/Cmd+Z | Undo |
| Ctrl/Cmd+Shift+Z, Ctrl/Cmd+Y | Redo |
| Escape | Discard a drag or selection; close a clip editor, menu, or dialog |
| Right-click | The verbs of the thing pointed at; fields keep the native menu |
| Ctrl/Cmd+X, C, V | Cut, copy, paste the material in hand, one undo step |

### Song

| Key | What it does |
| --- | --- |
| Ctrl/Cmd+D | Duplicate the selected instance, exceptions and all |
| Delete, Backspace | Remove the selected instance |
| Left, Right | Select the instance beside this one |
| Home | Cue the start |
| Double-click | Open the part itself in Sections |
| Drag the playhead | Scrub in the ruler, playing or stopped; the ruler beside it drags the loop |
| Drag a chip | Reorder the sequence |

### Sections

| Key | What it does |
| --- | --- |
| Ctrl/Cmd+D | Duplicate the focused block where it ends |
| Delete, Backspace | Delete the focused block |
| Alt/Option+drag | Copy a block instead of moving it |
| Double-click | Open the clip a block plays |
| Drag a clip | Drop it on a track of the part |
| Drag the ruler | Cue the part, sounding or stopped |


### Piano roll

| Key | What it does |
| --- | --- |
| Z-M row, Q-P row (physical positions) | Audition; write in step input |
| [ and ] | Octave down, octave up |
| Ctrl/Cmd+A | Select all notes |
| Ctrl/Cmd+D | Duplicate the selection |
| Delete | Delete the selection |
| Backspace | Delete the selection; in step input, step back and delete that step |
| Left, Right | Nudge the selection by the snap step; walk the step cursor in step mode |
| Shift+Left, Shift+Right | Nudge by a bar |
| Up, Down | Nudge one semitone |
| Shift+Up, Shift+Down | Nudge one octave |
| Escape | Cancel a gesture or the selection |
| Shift+click, Shift+marquee | Add to the selection |
| Alt/Option+drag | Copy the notes instead of moving them |
| Drag the ruler | Cue or scrub the clip |

### Drum step sequencer

These act on the focused step; Tab reaches the grid, and the swing
slider keeps its own arrows.

| Key | What it does |
| --- | --- |
| Arrows | Walk the grid |
| Home, End | First, last step of the page |
| Enter | Toggle the step with the brush |
| X, A, G | Strike normal, accent, ghost |
| Delete, Backspace | Erase the step |
| Right-drag | Erase; a right-click states the bar |
| Ctrl/Cmd+D | Duplicate the focused bar to the next |

### Sounds

| Key | What it does |
| --- | --- |
| Z-M row, Q-P row | Play the preset alone, by physical key position |
| [ and ] | Octave down, octave up |
| Space | The last note again |
| Arrows on a slider | One step, committed when the key is let go |
| Double-click a slot | Audition it |

Tab reaches the whole mode; every envelope edit a drag can do, the
sliders and fields can do. Escape discards a drag in hand.


## Known limits

Honest, and current as of this build. Planned scope and what is out
of v1 by decision are in [specification.md](specification.md) and
[MILESTONES.md](MILESTONES.md).

**Not yet verified.** The real-hardware evidence is one person, one
Mac, and one phone: playback in Chrome on the Mac, both demos
auditioned, one complete song made end to end, the preview site
(<https://kvadrat-5fo.pages.dev>, whose URL will change) verified in a
real browser, and the page used on a real phone, where a tap defect was
found, fixed, and deployed from CI - beside headless Chromium checks
and sample-exact engine tests. Dropouts under load, latency, Safari, a
real MIDI device, a tablet, and an installed offline window are
unchecked, and a headless smoke test, however often CI repeats it, is
still headless. Kvadrat is 0.x; v1.0.0 is not released and its
acceptance is not claimed.

**Settings, with their walls stated.** The **Song** and **Mixer**
panels state title, author, comment, tempo, meter, key, sections,
the chord lane, track names and roles, volume, pan, sends, and the
delay and reverb, and the clip library duplicates, renames, and
deletes clips. The song timeline displays only: a block is moved in
its part or excepted on its instance, never dragged in the expanded
song, and there is no per-instance chord override and no ripple
editing. One meter and one tempo a song still: a meter change under
music written to the old bar line is refused whole, a chord cannot be
auditioned from inside its picker (the dialog holds the keyboard), the
chord lanes are a tab stop a beat, clip and part audition are the
material alone rather than the mix, and there is no master volume,
metronome, or count-in.

**Editing, with its edges.** One clipboard fragment, inside one song,
gone on reload, with no history; a part's blocks select one at a time
(a track's or a part's blocks copy whole from a menu), a drum pattern
copies by bar, row, or whole, and a chord lane, a preset slot, and a
track's sound have no clipboard. The sequence drags by its chips, not
by the section lane. Scrubbing snaps as the ruler is set, and a clip
or part audition scrub restarts a rendered buffer at each stated tick
rather than bending one. No drag auto-scrolls a long timeline. A
sounding scrub and a menu under a real hand are owed real hardware,
like every switch here.

**Files and safety.** **Open** asks before replacing edited or
stored work, and a confirmed open is final for the song it replaced.
Autosave is one song in one browser origin, with no
history. WAV export blocks the page while it renders and states no
options (48000 hertz, 16-bit, two-second tail). JSON export refuses
what JSON cannot say, and lossy export really loses it. The binary
format is version 1 and is not frozen until v1.0.0: it may change
during 0.x, every change stated in that release's notes with a tested
migration or an explicit documented rejection, never a silent break.
Keep a JSON or WAV export beside a file you cannot afford to lose.

**Editing.** No triplet snap in the piano roll (triplets from JSON
play and are kept; quantize will move them). One clip editor at a
time, one clip in it. No real-time recording and no MIDI files (a v1.1
candidate); a MIDI keyboard writes step input at a cursor, in a
browser with Web MIDI (not Safari), and no real device has been
tested yet. No automation, no tempo or meter
changes inside a song. Clip bars in
the page are 1, 2, 4, 8, 16, 32, or the clip's current count.

**Sound.** The 64 factory presets have been heard in use, with no
systematic tuning pass over all 64: names and slot order are meant to
last, numbers may move during 0.x with the change stated in the
release notes, and a
binary project carries the preset data it was made with. No
per-preset noise mode, no release stage in envelopes, no user samples
(v2.0.0), and no vocal or audio-recording track at any version. The
acoustic kit needs its twelve samples beside the page; missing ones
are refused by name.

**Scope.** No plug-ins, external MIDI output, collaboration, cloud
storage, or accounts, and the CLI runs from a checkout, not as a
published binary. There is no Loop mode in v1: improvised performance
is a separate axis from the composition hierarchy, planned for v2
beside user-imported samples (ADR 0030). Scenes a file carries are
reserved data - kept, saved, and exported unchanged, never shown,
edited, or played, and there is no scene editor. A clip a scene uses
is still used, so deleting it is refused naming that use; the escape
is that the reserved scenes can be cleared from the page, after which
a clip only a scene used can be deleted. Keep a copy of the file first
if the scenes matter for later. Checking a combination
of clips is a part looped alone in **Sections**. The song transport
is in **Song** only, and leaving Song stops playback: hearing the
whole song while editing a preset or a clip is not offered, on
purpose.

## Where to go next

- [ai-composition-guide.md](ai-composition-guide.md) - writing a song
  as JSON, for an AI agent or a person, with validated examples.
- [json-format.md](json-format.md) - the format, exactly.
- [cli.md](cli.md) - validate, convert, and render headlessly.
- [factory-presets.md](factory-presets.md) - the 64 presets and what
  each is for.
- [`demos/`](../demos/README.md) - the two demo songs as JSON.
