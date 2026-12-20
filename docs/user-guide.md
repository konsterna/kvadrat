# Kvadrat user guide

Kvadrat is an 8-track DAW for 8-bit chiptune pop that runs as one
static web page: seven chip tracks, one drum track, and five modes
in hierarchy order - **Sounds, Clips, Sections, Song, Loop** - over
one project. Tracks own sound; clips hold notes or steps; sections
are reusable parts; the song sequences them; the loop machine
performs the same clips. There is no account, no server,
and no upload. Your song stays in your browser and in the files you
save.

**Status, plainly:** Kvadrat is pre-release. v1.0.0 has not been
released, and its acceptance has not been claimed: the page has been
driven in headless Chromium and the sound engine is tested
sample-exactly, but real-hardware listening, Safari, and a public
deployment are still owed (see [MILESTONES.md](MILESTONES.md)). This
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
- A keyboard and a pointing device are assumed. The grid screens
  (drums, presets, loop machine) are real buttons and work by
  keyboard; the piano roll is a canvas with keyboard audition, step
  input, and toolbar edits, and its notes are drawn, not listed.
  Touch editing has not been checked on real hardware.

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

## First run: the demo songs

A first run opens **Soda Pop Heart**, an original technopop song in
C major at 148 BPM with sampled acoustic drums, 60 bars, and five
loop scenes. If your browser already holds an autosave, that song
opens instead; a demo never replaces stored work on its own.

Press **Play**, or the space bar. The counter in the header shows
bar and beat (`001.1`), and the header states the title, tempo,
meter, key, drum kit, and bar count. **Pause** holds the position;
**Stop** returns to the cue, the place you last sought to, which is
the start until you seek. Click the **Bars** ruler to seek.

The other demo is **Square Heart**, chiptune pop in D major at
138 BPM with synthesized electronic drums, also 60 bars and five
scenes. Pick it in the **Demo** menu and press **Load demo**.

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
exception, double-click it to open the part in **Sections**, then
press the **Loop** tab and launch scenes with the digit keys `1` to
`5`.

## The five modes at a glance

The menubar and the transport are always there. **File** holds **New**,
**Open...**, the **Demo songs**, **Save .kvadrat**, **Export JSON**, and
**Export WAV**; **Edit** holds undo, redo, the selected instance's
verbs, and new clips; **Song** the song settings, mixer, and loop
range; **View** the mode, snap, and zoom; **Help** the keyboard
shortcuts and credits. Under it, the transport: play or pause, stop,
the position, the tempo, the song loop toggle in **Song**, the five
mode tabs, undo and redo, **Snap** and zoom where they apply, and the
song and mixer toggles. Every icon states its name and shortcut in a
tooltip. A status line under the transport states where you stand
(`Sections / chorus`), what happened, or a refusal in words. Read it:
Kvadrat refuses illegal edits by name instead of silently doing
something else.

The tabs stand in hierarchy order, small material first:

- **Sounds** - the sound each track owns, and the 256 preset slots.
- **Clips** - every note clip and drum pattern. A clip holds no sound.
- **Sections** - reusable parts: chords and clip placements, relative
  to the part. Editing a part changes every appearance.
- **Song** - the sequence of instances, one instance's exceptions,
  and the expanded timeline, displayed.
- **Loop** - scenes over the same clips, launched at the bar.

One project under all five, and edits save immediately: every accepted
edit is one undoable command, autosaved, so no editor offers a save
button that would save nothing. A drag is one command, committed on
release, however far it traveled; Escape during a drag discards it
whole. Entering **Loop** stops playback and builds its audio graph,
which is why arrowing across the tabs only moves focus.

Kvadrat fills the window, and the page itself never scrolls: the
menubar, transport, and status line stand, and every work area takes
the height that is left and scrolls inside itself where a song holds
more than the window shows.

## Song

The song is a sequence of instances of parts, never copies
(ADR 0028, ADR 0029). The strip at the top states the appearances in
order - number, label, start bar, bars, and a red badge where an
appearance differs (`1 override`, dropped tracks) - scrolling
sideways inside itself where the song is long. **Add** sequences a
part **After this** instance, or **At end** where none stands
selected. A click selects an instance; a double-click, on the chip,
the section lane, a chord, or a block, opens the part itself in
**Sections**. Left and Right walk the sequence; they never move an
instance by accident.

Under the strip, the expanded timeline displays what sounds: the
**Sections** lane, the **Chords** lane, the **Bars** ruler, and the
eight track rows, each header stating number, name, and preset or kit
with **M** and **S**. A block that differs says why - **override** for
a per-bar replacement, **cut** where an override cut the part's
material out of its bar. Blocks do not drag here, on purpose: an
expanded block is derived, and a drag would have to guess whether you
meant the part, the appearance, or an exception. The mode you stand
in answers that instead. **Snap** in Song governs the ruler seek only.

### One instance's exceptions

The inspector under the timeline states the selected appearance: its
part, bars, and badges, a **Label** (**Set label**; empty text clears
it, and the part's name stands again), move earlier and later,
**Duplicate** (exceptions and all), **Edit section**, and **Remove**.

- **Drop tracks**: press a track to silence it for this appearance
  whole, press it again to bring it back. The dropped chorus is a
  duplicate and a few presses, no copy. Silencing a track clears its
  overrides first, so a drop is one press, not an ordering puzzle.
- **Bar exception**: a **Track**, a **Bar** of the part, and what
  **Plays** there - a fitting clip in full, or **Silence, this bar** -
  then **Set exception**. The part's material is cut out of that bar
  and resumes at the offset it would have reached.
- **Exceptions** lists each one with its own clear, and **Clear all
  exceptions** takes the lot in one command.

Legality is the domain's, refused in words: an override past the
part, overlapping another override on the track, or naming a silenced
track. There is no per-instance chord override; a final chorus whose
last bar reharmonizes is its own part.

### Loop range, seek, mute, and solo

- Click the **Bars** ruler to seek. Drag across the ruler to loop
  whole bars.
- The transport loop button states its range (**bars 9-16**) or
  **off**. Turning it on restores the range you last used, or
  the first bars where there is none.
- **M** and **S** on a track header are project data here: they undo,
  autosave, and travel into exports. If any track is solo, only solo
  tracks sound. Pressing the lit button again turns the track back
  on. (The loop machine has its own performance mute and solo, which
  are never saved; see below.)

## Sections

The parts, each a row: name, bars, placements, and where it returns
(`x3: #4 "chorus" at bar 17, #7 "chorus-2" at bar 37, ...`), with
**Add to song**, duplicate, and delete beside it, and **New section**
over the list. An unused part is allowed; deleting a sequenced one is
refused naming its uses. A duplicate is a real second part, fresh
identifiers and all - the one honest copy, asked for by name.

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
dialog stands the transport cannot be pressed, though a playing song
keeps playing and the edit lands in it like any other, and a chord
cannot be auditioned from inside its picker.

### Blocks in a part

A block is one clip placed on one track, closed inside the part: a
placement never crosses a section boundary, though drum ring-out,
envelope release, and effect tails sound past it. The same clip can
be placed many times; editing the clip changes every block of it.
Placements are free inside the part - any tick, trimmed at either
end, no looping inside a block, no overlap on a track. **Snap**
(**Bar**, **Beat**, **Off**) is a screen behavior over that.

- The clips stand under the timeline: pick one, then click a track to
  place it there. Pick it again to put it down.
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

The library whole in its mode: every clip, placed or not, by name in
columns of one-line rows - a chip in the color of the track its first
block stands on (a square for notes, a disc for drums, dim where
nothing places it), the name, its bars, and how many placements and
scenes use it. **Filter** narrows it by a piece of a name, or by `drum`
and `note`.

- Double-click a clip to edit it, placed or not; Enter on a focused
  clip does the same.
- **...** at the end of a row is that clip's whole menu: its editor,
  **Place in a section** (Sections, the clip in hand), **Duplicate**
  as the variation to edit next, **Rename...** (what uses it, the
  name, placements and scenes following), and **Delete clip**, refused
  in words by its uses where anything uses it.
- **New note clip...** and **New drum pattern...** ask first: a name
  (or none, for the first fresh one), bars stepped or picked, the
  track to **Hear through**, and whether the editor opens. A new clip
  stands unplaced: a clip holds no sound and no place until a section
  places one.

### The clip editor frame

One clip's editor stands in a frame that says where you are and how to
leave: **Clips** / the clip's name, **Edits save immediately**, and a
large **Close** - the breadcrumb, the close, and Escape all leave, and
none of them can lose work, because every edit already landed.

Because a clip holds no sound, the frame states a **Temporary sound,
not saved**: a **Track** and a **Preset** for a note clip, screen state
only, never written to the clip and never assigned to the track. An
empty temporary slot is named silent before you press play. A
pattern's sound is the project kit, stated rather than offered as a
choice no clip owns. **Play clip** loops the clip alone through that
sound, placed or not, unmuted in the audition copy only; **Stop clip**
and Space in the editor do the same work. To hear a clip in context,
loop its part in **Sections** or its bars in **Song**.

## Piano roll

One note clip on a canvas, pitch up the side, time across, a velocity
lane under it, inside the clip frame above: the temporary track and
preset, **Play clip**, and **Close** stand over it. Its own toolbars
state the **Clip** (switch clips here), **New clip**, and the clip's
**Bars** (1, 2, 4, 8, 16, 32, or its current count). Shortening a clip
under its notes is refused rather than deleting them quietly. Where
the editor was opened from a trimmed block, notes outside that window
stand dimmed; the clip alone still plays whole, because the window is
the block's, not the clip's.

### Tools and mouse

- **Draw**: press on empty roll to write a note at the **Length**
  value, velocity 100, and drag to state its length. The pitch sounds
  as you write.
- **Select**: drag on empty roll for a marquee; Shift adds to the
  standing selection. Shift-click a note toggles it in the selection.
- Drag a note's body to move the selection; drag either end to resize
  it. Clicking a note auditions it.
- Click the pitch gutter on the left to hear a pitch. Click the ruler
  to seek and to put the step-input cursor there.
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

Audition is the core's own chip voice for the temporary preset,
rendered as a short buffer. It is the preset, not the mix.

## Drum step sequencer

One pattern as twelve rows of real buttons, in the layout both kits
share: Kick, Snare, Clap, Rim, Hat, Open hat, Tom high, Tom mid, Tom
low, Crash, Ride, Shaker. Switching kits never changes the pattern.

It stands in the same clip frame, the project kit stated as its
sound. The toolbars state the **Pattern**, **New pattern**, **Bars**,
the **Kit** (**Acoustic** or **Electronic**), the brush, the
resolution, paging, and **Swing (song)**.

- Brushes: **Normal** (velocity 100), **Accent** (127), **Ghost**
  (55), and **Erase** - the JSON step characters' own numbers, so a
  pattern written here exports as the characters it looks like.
- Drag paints with the brush, right-drag erases, one command a
  gesture. Enter on a focused step toggles it with the brush.
- **1/16** or **1/32**, two bars a page, with the previous- and
  next-bars buttons beside the page readout.
- Click a sound's name to audition it through the core's own hit.
- **Kit** is project data, one undoable command. The acoustic kit's
  samples are fetched and judged; a sample that did not arrive is
  refused by name, never replaced with the electronic kit quietly.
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

The eight tracks stand across the top, each with the sound it owns -
a preset slot for a chip track, the kit for the drums, where no slot
can stand. Under them, all 256 slots as real buttons, 000 to 255, with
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
- An empty slot offers **New preset**. An occupied one offers **Name**
  and **Rename**, **Waveform** (**Pulse**, **Triangle**, **Noise**),
  **Base duty** for pulse (12.5, 25, 50, or 75 percent),
  **Clear slot**, **Track** plus **Assign slot to track**, and
  **Save as...**: a name, then **Save copy** into the first empty
  slot, the source untouched - the way to keep a factory preset and
  edit your own beside it. A taken or unparsable name is refused in
  words. Clearing a slot a track names warns first, naming the track,
  because it leaves silence there. Assignment is the only press here
  that changes a track; picking a slot to look at changes nothing.
- **Audition** sounds the preset alone for 0.7 seconds at a chosen
  **Pitch** (C2 to C6): no mixer, no sends, no limiter, and the
  screen says so. A preset that sounds right alone may still need its
  track level set in the song file.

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

Drag on the envelope to paint frames, one command a gesture, Escape
discarding it. The pointer is never the only route: the frame values
stand in text, and **Frame**, **Value** (or **Duty**), **Set frame**,
**Insert frame**, **Delete frame**, **No loop**, **Loop from frame**,
and **Remove envelope** state the same frames numerically, pitch to
one cent where a drag states ten.

**Add arpeggio** states **Arpeggio semitones** (2 to 16 offsets,
-24 to 24, cycled while held) and **Frames/step**, then **Apply
arpeggio**; 2 frames a step is the classic chip blur. Remember an
arpeggio preset decides the chord quality of every note written
through it. **Add vibrato** states delay frames, rate, and depth in
cents, then **Apply vibrato**; the factory leads take vibrato only
after a delay, so a note starts straight and moves once held.
**Remove** takes either away.

There is no per-preset noise mode in version 1: long or short LFSR
mode is render-wide character, and adding a field would be a format
decision.

## Loop machine

**Loop** is the performance face of the same project: eight tracks
by scenes, the same clips, no second project to synchronize. A scene
holds at most one clip per track. The demos carry five scenes each; a
song with none offers **Add scene**.

Press **Play**, then launch. Everything lands on the next bar
boundary, sample-exactly in the engine; whether a switch is
inaudible on real hardware is listening still owed, so this guide
does not promise it.

- A clip cell: press to launch at the next bar. Press a queued cell
  to cancel the queue, a playing cell to queue its restart, and an
  empty cell to stop that track at the next bar. States are words
  beside the color: **Queued**, **Armed**, **Playing**,
  **Restart queued**, **Stop queued**. Armed is a launch stated
  while stopped, waiting for play.
- A scene button launches the whole scene at the next bar, and a track
  whose slot in that scene is empty stops. Digits `1` to `9` launch
  scenes 1 to 9; `0` and **Stop all** stop everything at the next
  bar. The last command before a boundary wins.
- A clip starts at its beginning at its launch bar and loops at its
  own whole-bar length, so a 1-bar drum pattern and an 8-bar lead run
  against each other as written. Chip notes are released at a switch;
  drum hits and effect tails ring out. A clip in no scene is not
  launchable.
- **M**, **S**, and the track stop button in a track header are the
  performance's own, seeded from the project and never written back:
  they do not undo, autosave, or change an export.
- The bar line and counter state where inside the bar the performance
  stands. **Edit at next bar** appears while an edit made during
  performance waits for its boundary, rather than landing mid-bar or
  pretending it already has.

A performance is not project data and is never saved. Capturing one
into the song is out of v1.

**Edit scenes** turns the grid to its other face: scene names are
fields, each cell is a clip picker (**None** included), **Remove**
deletes a scene, and **Add scene** adds an empty one and turns the
grid to editing. These are domain commands: undoable, autosaved, and,
while playing, landing on the next bar. Digit launching is off while
editing scenes, so typing a name launches nothing.

## Mixer and effects, as implemented

The sound engine has, per track, volume, pan, mute, solo, and delay
and reverb sends; a send delay (beat division, feedback, level; the
feedback path darkens, and 100 percent feedback is a long stable
tail, not an unstable loop); a send reverb (size and level); and a
stereo-linked master limiter, always on, ceiling 0.98, leaving a mix
already under it untouched. Playback and WAV export run the same
rendering code, effect tails included.

**Mixer**, in the Song menu or the transport, opens the panel: every track's name, role,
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
  every change in the status line. Read that report; keep the
  `.kvadrat` file as the real song.

A song that came in as JSON and was edited only in ways JSON can say
exports back exactly, and JSON to binary to JSON is stable.

### Export WAV

Stereo 16-bit PCM at 48000 hertz, the same engine playback runs, with
the master limiter and a two-second tail for delays, reverb, and the
last cymbal. There are no options: the same song renders the same
file everywhere, in the page and in the CLI. The render is
synchronous, so a long song blocks the page while **Rendering WAV.**
stands in the status line; that is stated rather than hidden, and a
worker is a later decision. A song sounding the acoustic kit fetches
the bundled samples; a sample that does not arrive is refused by
name.

The arrangement is what exports. A loop range, a loop-machine
performance, and performance mute and solo do not change the file;
project mute and solo do.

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
slots, and every chip track naming slot 0, `square-lead`. Set each
track's sound in **Sounds**, write clips in **Clips**, place them in
the part in **Sections**, and sequence the part in **Song** - the
hierarchy in the order the tabs stand.

**Song settings**, in the Song menu or the transport, is where the song itself is set: title,
author, comment, tempo stepped (the transport's **BPM** stepper is
the same tempo, with -10 and +10 beside the single steps), meter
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
| Space | Play or pause, from the page itself; in a clip editor, play or stop the clip |
| Ctrl/Cmd+Z | Undo |
| Ctrl/Cmd+Shift+Z, Ctrl/Cmd+Y | Redo |
| Escape | Discard a drag or selection; close a clip editor, menu, or dialog |

### Song

| Key | What it does |
| --- | --- |
| Ctrl/Cmd+D | Duplicate the selected instance, exceptions and all |
| Delete, Backspace | Remove the selected instance |
| Left, Right | Select the instance beside this one |
| Home | Cue the start |
| Double-click | Open the part itself in Sections |

### Sections

| Key | What it does |
| --- | --- |
| Ctrl/Cmd+D | Duplicate the focused block where it ends |
| Delete, Backspace | Delete the focused block |
| Alt/Option+drag | Copy a block instead of moving it |
| Double-click | Open the clip a block plays |

In Loop, Space and history still work; instance and block keys do
not, because neither stands selected there.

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
| Right-drag | Erase |

### Sounds

Tab reaches the whole mode; every envelope edit a drag can do, the
numeric fields can do. Space, undo, redo, and Escape during an
envelope drag are the keys.

### Loop machine

| Key | What it does |
| --- | --- |
| 1 to 9 | Launch that scene at the next bar |
| 0 | Stop everything at the next bar |

Digit launching is off while editing scenes or typing in a field.

## Known limits

Honest, and current as of this build. Planned scope and what is out
of v1 by decision are in [specification.md](specification.md) and
[MILESTONES.md](MILESTONES.md).

**Not yet verified.** No demo, switch, or edit has been listened to
on real hardware. Headless Chromium checks and sample-exact engine
tests exist; audible sound, dropouts under load, latency, Safari,
touch, and a public deployment are unchecked, and a headless smoke
test, however often CI repeats it, is still headless. v1.0.0 is not
released and its acceptance is not claimed.

**Settings, with their walls stated.** The **Song** and **Mixer**
panels state title, author, comment, tempo, meter, key, sections,
the chord lane, track names and roles, volume, pan, sends, and the
delay and reverb, and the clip library duplicates, renames, and
deletes clips. The song timeline displays only: a block is moved in
its part or excepted on its instance, never dragged in the expanded
song, and there is no per-instance chord override and no ripple
editing. One meter and one tempo a song still: a meter change under
music written to the old bar line is refused whole, a chord cannot be
auditioned from inside its picker (the dialog holds the keyboard and
the transport; a playing song keeps playing and takes the edit), the
chord lanes are a tab stop a beat, clip and part audition are the
material alone rather than the mix, and there is no master volume,
metronome, or count-in.

**Files and safety.** **Open** asks before replacing edited or
stored work, and a confirmed open is final for the song it replaced.
Autosave is one song in one browser origin, with no
history. WAV export blocks the page while it renders and states no
options (48000 hertz, 16-bit, two-second tail). JSON export refuses
what JSON cannot say, and lossy export really loses it. The binary
format is version 1 and is not frozen by a release until v1.0.0, so
a pre-release file is not promised a migration.

**Editing.** No triplet snap in the piano roll (triplets from JSON
play and are kept; quantize will move them). One clip editor at a
time, one clip in it. No real-time recording, no MIDI keyboard, no
MIDI files (a v1.1 candidate), no automation, no tempo or meter
changes inside a song, no capturing a loop performance. Clip bars in
the page are 1, 2, 4, 8, 16, 32, or the clip's current count.

**Sound.** The 64 factory presets are a draft for audition: names and
slot order are meant to last, numbers may move before v1.0.0, and a
binary project carries the preset data it was made with. No
per-preset noise mode, no release stage in envelopes, no user samples
(v2.0.0), and no vocal or audio-recording track at any version. The
acoustic kit needs its twelve samples beside the page; missing ones
are refused by name.

**Scope.** No plug-ins, external MIDI output, collaboration, cloud
storage, or accounts. A clip in no scene is not launchable, scenes
launch by digit only up to 9, and the CLI runs from a checkout, not
as a published binary.

## Where to go next

- [ai-composition-guide.md](ai-composition-guide.md) - writing a song
  as JSON, for an AI agent or a person, with validated examples.
- [json-format.md](json-format.md) - the format, exactly.
- [cli.md](cli.md) - validate, convert, and render headlessly.
- [factory-presets.md](factory-presets.md) - the 64 presets and what
  each is for.
- [`demos/`](../demos/README.md) - the two demo songs as JSON.
