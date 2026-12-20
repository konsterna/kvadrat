# Tutorial: Twinkle Twinkle Little Star, from zero

One complete song, made in the order Kvadrat is built for: make a
sound, write clips, place them in reusable sections, sequence the
song, save it, and export a WAV. The melody is traditional and in the
public domain. It is a good first song because it is secretly three
two-bar parts played six times - **a b c c a b** - so you write twelve
bars of music by writing six, with no copies anywhere.

The finished song stands beside this tutorial as
[tutorial/twinkle-twinkle-little-star.json](tutorial/twinkle-twinkle-little-star.json),
validated and rendered through the CLI. Build yours first; open that
file with **File, Open...** afterward to compare, or whenever you get
stuck. Your version will differ in small ways - preset slots, exact
envelope frames, the tracks you left empty - and that is fine. The
music is the point.

Button and field names are the words on the screen, in **bold**. The
four modes stand at the far left: **Sounds, Clips, Sections, Song**.

## 0. A new project

**File, New**. It asks first if work stands; confirm. You get
`Untitled`: 120 BPM, 4/4, one 4-bar section, the acoustic drum kit,
eight tracks, and the 64 factory presets in the first 64 slots. 120
BPM in 4/4 is exactly what this song wants, so the song settings need
almost nothing. We will set the title at the end, in Song, where song
settings live.

## 1. Sounds: make the star bell first

A clip holds no sound, and a track is given its sound later, in Song.
But writing a melody is pleasanter when the sound already exists, so
start in **Sounds**.

1. In **Search**, type `chip-bell` and pick that slot. Play the
   keyboard under the panel: a bright pluck, one frame an octave up,
   then a decay. Hold a key and notice it dies away on its own.
2. Press **Save as...**, name it `star-bell`, and **Save copy**. The
   factory preset stays untouched; your copy stands in the first empty
   slot, and everything below edits the copy. Pick `star-bell`.
3. In **Oscillator**, set **Base duty** to 25 percent. The drawing
   over the module is the voice itself, two cycles wide; 25 percent is
   rounder than the narrow 12.5 the bell came with. Hold a key again.
4. In **Envelope**, **Volume** stands as stepped frames, 1/60 second
   each, levels 0 to 15. The bell decays to silence; a melody sound
   should settle and hold, because the last frame holds while a note
   stands. Drag the tail up so the frames fall gently and end near 8
   instead of 0 - something like 15, 14, 13, 12, 11, 10, 10, 9, 9, 8.
   One drag is one undo step, so try it and undo freely. The **Frame**
   and value sliders, and **Exact**, state the same frames where a
   drag is too coarse.
5. In **Vibrato**, turn the module **On** and set a late, small
   movement: **Delay** around 24 frames, **Rate** around 5 Hz,
   **Depth** around 25 cents. The curve over the sliders is the
   oscillator's own; a note should start straight and move only once
   held. Hold a long key and listen for the last note of a phrase
   settling.

That is the whole sound. Edits save immediately - there is no save
button in the editor, because every edit already landed as one
undoable command.

## 2. Clips: melodies, bass lines, arpeggios, one drum pattern

Go to **Clips**. Every clip below is 2 bars, except the drums.

### The melodies

**New note clip...**: name it `melody-a`, 2 bars, and open the editor.
The frame states a **Temporary sound, not saved** - set its **Preset**
to `star-bell`, so you write through the sound you just made. Nothing
about that choice is written into the clip.

In the piano roll, set **Snap** to **Beat**. With **Draw**, press on
empty roll to write a note at the **Length** value, and drag to state
its length; the pitch sounds as you write. Or turn **Step input** on
and play the computer keyboard - each key writes at the cursor and
advances it. Either way, `melody-a` is:

| Bar | Beat 1 | Beat 2 | Beat 3 | Beat 4 |
| --- | --- | --- | --- | --- |
| 1 | C5 | C5 | G5 | G5 |
| 2 | A5 | A5 | G5, two beats | (held) |

Quarter notes, except the last G5, which stands two beats. Press
**Play clip**: the clip loops alone through the temporary sound.
**Close** when it sings.

Write the other two the same way:

`melody-b`

| Bar | Beat 1 | Beat 2 | Beat 3 | Beat 4 |
| --- | --- | --- | --- | --- |
| 1 | F5 | F5 | E5 | E5 |
| 2 | D5 | D5 | C5, two beats | (held) |

`melody-c`

| Bar | Beat 1 | Beat 2 | Beat 3 | Beat 4 |
| --- | --- | --- | --- | --- |
| 1 | G5 | G5 | F5 | F5 |
| 2 | E5 | E5 | D5, two beats | (held) |

A faster route exists and is worth knowing: right-click a clip in the
library, **Duplicate**, and edit the copy. These three phrases share
one rhythm, so the copy needs only its pitches moved - drag a note's
body, or marquee a bar with **Select** and move it whole.

### The bass lines

Three 2-bar clips, half notes only, the roots under the chords. Set
the temporary preset to `triangle-bass` while writing them.

- `bass-a`: C2, G2, then F2, C2
- `bass-b`: F2, C2, then G2, C2
- `bass-c`: C2, F2, then C2, G2

Each note stands two beats: beats 1 and 3 of each bar.

### The arpeggios

The bass states the root; the arpeggio states the rest of the chord,
one note at a time, which is how a chip with few voices pretends to
have harmony. Three 2-bar clips of eighth notes, the temporary preset
`harp-pluck` - a pluck made for arpeggiated chords written out. Set
**Snap** to **1/8** and **Length** to an eighth, and the roll becomes
a grid you can fill by pressing.

One chord is four eighths: root, third, fifth, third. Only three
chords stand in this song, so only three shapes exist:

- C: C4 E4 G4 E4
- F: F3 A3 C4 A3
- G: G3 B3 D4 B3

Each clip is those shapes in the order the chords change, two shapes
a bar:

- `arp-a`: C C, then F C
- `arp-b`: F C, then G C
- `arp-c`: C F, then C G

Write `arp-a` whole, then duplicate it twice and move the shapes that
differ - marquee four eighths with **Select** and drag them whole, or
copy and paste a shape from one clip into another. This is the clip
clipboard earning its keep: three shapes, twelve placements, no shape
typed twice unless you want the practice.

A distinction worth knowing now: this arpeggio is written out, so it
follows the tempo and the chords exactly. The factory presets also
hold automatic arpeggios - `pulse-arp` blurs a major chord out of one
held root note, at a fixed rate in envelope frames, not in tempo.
Written patterns and automatic arpeggios are different tools. This
song wants the written one; a technopop chorus often wants the blur.

### The drums

**New drum pattern...**: `drums-soft`, 1 bar. In the step sequencer,
**1/16**, brush **Normal**, paint:

- **Kick** on beats 1 and 3
- **Rim** on beats 2 and 4
- **Hat** on every offbeat eighth - the "and" after each beat

Drag paints, right-drag erases, one command a gesture. The kit here
is a **Temporary kit, not saved**: try **Electronic** against
**Acoustic** freely; the project's kit changes only on the drum
track, in Song. One bar is enough - a part repeats a base clip, and
you will place this bar twice in each part, or let the placement say
it.

## 3. Sections: three parts, no copies

Go to **Sections**. A section is a reusable part: chords and clip
placements, relative to itself. Editing a part changes every
appearance, which is the whole trick of this song.

The new project brought one 4-bar section. Open it, set its **Name**
to `a` with **Rename**, and step **Bars** down to 2. Then:

1. Click a beat of the chord lane. The picker states the symbol you
   are assembling, large. Bar 1 is **Whole bar** C. Bar 2 changes on
   the beat: F for beats 1-2, C for beats 3-4. Nothing musical is
   typed; the arrows beside the picker walk the bars.
2. The clips stand under the timeline. Drag `melody-a` onto the lead
   track, `bass-a` onto the bass track, `arp-a` onto a track of its
   own, and `drums-soft` onto the
   drums track - the ghost states where a block would land, red where
   the domain would refuse it. The drum bar covers half the part;
   duplicate its block where it ends (right-click, or Alt-drag) so
   both bars sound.
3. **Loop part**. The part alone, through the tracks' real sounds -
   which are still the default slot 0 everywhere, so it sounds plain.
   That is next step's work, and it is deliberate: sounds are given to
   tracks in Song, not guessed here.

**New section** twice more, 2 bars each:

- `b`: chords F then C in bar 1, G then C in bar 2; `melody-b`,
  `bass-b`, `arp-b`, drums both bars
- `c`: chords C then F in bar 1, C then G in bar 2; `melody-c`,
  `bass-c`, `arp-c`, drums both bars

Each part's bar states its usage in words once it is sequenced - edits
here change every instance. Remember that sentence; it is why the
second `c` below costs nothing.

## 4. Song: sequence, sounds, and one exception

Go to **Song**. The transport lives here, and only here.

### The sequence

Part `a` already stands from the new project. With **Add**, pick a
part and press **At end** (or **After this**, where an instance stands
selected), in order: `b`, `c`, `c`, `a`, `b`. Six instances, twelve bars,
three parts. The strip at the top states each appearance; drag a chip
if one lands in the wrong place. Click an instance to select it;
double-click it to open the part itself in Sections.

Press **Play**. The tune is whole already, in the default sound.

### Give the tracks their sounds

Press the lead track's name and sound in its header. The dialog groups
**Used in this song** first, then **Not used**; **Search** `star-bell`,
**Audition C4** to hear it alone, then **Use this sound**. Do the same
on the bass track with `triangle-bass`, and on the arpeggio track with
`harp-pluck`. The drum track's dialog picks
the project's one kit, **Acoustic** or **Electronic**, with **Kick**,
**Snare**, and **Hat** to hear first - acoustic suits this song.

Play again. This is the moment the two stacks meet: SONG over SECTION
over CLIP, and SONG over TRACK over SOUND.

### One exception: the ending

Select the last instance, the final `b`. In the inspector under the
timeline, give it the **Label** `ending` with **Set label**, and under
**Drop tracks** press the drums. The part is untouched - the first `b`
still has its drums - and the badge on the chip states the difference.
A dropped final phrase is a duplicate and a few presses in a bigger
song, never a copy; here it is one press.

If you want a second exception to try: a **Bar exception** replaces
one bar of one track in one appearance, or silences it. The part's
material resumes at the offset it would have reached.

### Title and mix

**Settings**, in the Song screen itself. **Song settings**: title
`Twinkle Twinkle Little Star`, key C major; the tempo and meter
already stand right. **Mixer** is the other half of the same
selection: lead around 90 with some reverb send, bass around 90, the
arpeggio under both, around 70 with a little reverb - it is the
harmony, not the tune - and drums around 80. A slider commits once, on release.
There is no master control; the limiter has no setting.

## 5. Prove the no-copy claim to yourself

Double-click either `c` instance, change one melody note in the part,
and come back to Song. Both appearances changed, because there is one
part. Undo if you liked it better before. This is the difference
between this and copying bars in a timeline: later arrangement
changes stay cheap, in a twelve-bar nursery song and in a sixty-bar
technopop song alike.

## 6. Save and export

- **File, Save .kvadrat** - the canonical project, exact, the file to
  keep. Autosave already holds the song in this browser, but autosave
  is a safety net, not storage.
- **File, Export WAV** - stereo 16-bit PCM at 48000 hertz, the same
  engine playback runs, effect tails included. A short song renders
  at once.
- **File, Export JSON** - the composition format a person or an AI
  agent writes. Compare yours with
  [tutorial/twinkle-twinkle-little-star.json](tutorial/twinkle-twinkle-little-star.json):
  three parts defined once, a sequence of six, one silenced track on
  the ending. If an edit of yours cannot be said in JSON - a note
  nudged off the grid, say - the export refuses in words and offers
  the explicit lossy choice. The `.kvadrat` file stays the real song.

From a checkout, the same files run headlessly:

```sh
pnpm kvadrat validate docs/tutorial/twinkle-twinkle-little-star.json
pnpm kvadrat render docs/tutorial/twinkle-twinkle-little-star.json twinkle.wav
```

## Where to go next

- Open a demo from **File, Demo songs** and read a real arrangement:
  parts, exceptions, a dropped chorus, eight tracks.
- The [user guide](user-guide.md) states every screen, the clipboard,
  step input from a MIDI keyboard split for writing, and the known
  limits plainly.
- The [AI composition guide](ai-composition-guide.md) is the same
  song-writing model from the other side: state the parts in JSON and
  let an agent write the next one.
- [future.md](future.md) says where this is going: the same hierarchy,
  with the first sound closer.
