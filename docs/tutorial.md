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
eight tracks, and the 64 factory presets in the first 64 slots. 4/4 is right; we will
lift the tempo to 128 and set the title at the end, in Song, where song
settings live. The arrangement is deliberately brighter than the tune:
a soft melody over a busy chip-pop backing, and every busy part is one
small shape reused, so it stays easy to write.

## 1. Sounds: make the soft star flute first

A clip holds no sound, and a track is given its sound later, in Song.
But writing a melody is pleasanter when the sound already exists, so
start in **Sounds**. The backing will be busy and bright, so the melody
sound goes the other way: a triangle, a slow attack, almost no edge.

1. In **Search**, type `flute-lead` and pick that slot. Play the
   keyboard under the panel: a triangle lead, already rounder than any
   pulse, but it still speaks at once and peaks at 15.
2. Press **Save as...**, name it `star-flute`, and **Save copy**. The
   factory preset stays untouched; your copy stands in the first empty
   slot, and everything below edits the copy. Pick `star-flute`.
3. In **Envelope**, **Volume** stands as stepped frames, 1/60 second
   each, levels 0 to 15. Redraw it as a breath, not a pluck: rise from
   silence over about six frames, peak gently, then settle - something
   like 0, 3, 6, 9, 11, 12, 12, 11, 11, 10. The last frame holds while a
   note stands, so long notes stay soft instead of dying. One drag is
   one undo step, so try it and undo freely. The **Frame** and value
   sliders, and **Exact**, state the same frames where a drag is too
   coarse.
4. In **Vibrato**, turn the module **On** and set a late, small
   movement: **Delay** around 30 frames, **Rate** around 4.5 Hz,
   **Depth** around 18 cents. A note should start straight and move
   only once held, and barely even then.

Delay and reverb will finish the softness in the mixer, at the end.
That is the whole sound. Edits save immediately - there is no save
button in the editor, because every edit already landed as one
undoable command.

## 2. Clips: melodies, a bouncing bass, sixteenth arpeggios, stars, drums

Go to **Clips**. Every clip below is 2 bars, except the drums.

### The melodies

**New note clip...**: name it `melody-a`, 2 bars, and open the editor.
The frame states a **Temporary sound, not saved** - set its **Preset**
to `star-flute`, so you write through the sound you just made. Nothing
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

### The bass: one bouncing shape

Half notes would be correct and dull. Chip pop bounces: root, octave,
root, fifth, in eighth notes. One shape covers two beats, and only
three chords stand in this song:

- C: C2 C3 C2 G2
- F: F2 F3 F2 C3
- G: G2 G3 G2 D3

Three 2-bar clips, the temporary preset `triangle-bass`, **Snap**
**1/8**, shapes in the order the chords change, two shapes a bar:

- `bass-a`: C C, then F C
- `bass-b`: F C, then G C
- `bass-c`: C F, then C G

Write one clip, duplicate it, and move only the shapes that differ.
That sentence is the whole backing: learn three shapes, place twelve.

### The arpeggios: sixteenths, wide

The bass states the root; the arpeggio states the rest of the chord,
one note at a time, which is how a chip with few voices pretends to
have harmony. Make it the flashy part: sixteenth notes, over an octave
wide, up and back with a last climb. One shape is two beats, eight
sixteenths:

- C: C4 E4 G4 C5 G4 E4 G4 C5
- F: F3 A3 C4 F4 C4 A3 C4 F4
- G: G3 B3 D4 G4 D4 B3 D4 G4

Three 2-bar clips, the temporary preset `harp-pluck`, **Snap** **1/16**
and **Length** a sixteenth, the same shape orders as the bass:
`arp-a` C C F C, `arp-b` F C G C, `arp-c` C F C G. Marquee a shape with
**Select** and copy and paste it between clips; no shape needs typing
twice unless you want the practice.

A distinction worth knowing now: this arpeggio is written out, so it
follows the tempo and the chords exactly. The factory presets also
hold automatic arpeggios - `pulse-arp` blurs a major chord out of one
held root note, at a fixed rate in envelope frames, not in tempo.
Written patterns and automatic arpeggios are different tools. This
song wants the written one; a technopop chorus often wants the blur.

### The stars

One high music-box note on the last eighth of every two beats - the
twinkle itself, and the cheapest arrangement trick there is. The
temporary preset `music-box`; per chord, silence for a beat and a half,
then E6 for C, A5 for F, B5 for G. Three clips, `stars-a`, `stars-b`,
`stars-c`, the same shape orders again. Four notes a clip.

### The drums: a pop bar, a crash, a fill

**New drum pattern...**: `drums-main`, 1 bar, **1/16**. Paint a small
pop kit, not a lullaby:

- **Kick** on beats 1 and 3, and the eighth after 3
- **Snare** on beats 2 and 4, with a ghost **Clap** on the same steps
- **Hat** on every eighth, offbeats normal and beats ghost, the last
  offbeat given to **Open hat** instead
- **Shaker** ghosts on the sixteenths between

Drag paints, right-drag erases, one command a gesture. The kit here
is a **Temporary kit, not saved**: try **Electronic** against
**Acoustic** freely; the project's kit changes only on the drum
track, in Song.

Duplicate the pattern twice. `drums-crash` is the same bar with a
**Crash** on beat 1. `drums-fill` keeps the first half, then drops the
hats and runs the toms down the last beat - high, mid, high, low, in
sixteenths. Three bars total; the song will spend them by exception,
not by copying sections.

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
   track, `bass-a` onto the bass track, `arp-a` and `stars-a` onto tracks of
   their own, and `drums-main` onto the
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
  `bass-b`, `arp-b`, `stars-b`, drums both bars
- `c`: chords C then F in bar 1, C then G in bar 2; `melody-c`,
  `bass-c`, `arp-c`, `stars-c`, drums both bars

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
**Used in this song** first, then **Not used**; **Search** `star-flute`,
**Audition C4** to hear it alone, then **Use this sound**. Do the same
on the bass track with `triangle-bass`, and on the arpeggio track with
`harp-pluck`, and the stars track with `music-box`. The drum track's dialog picks
the project's one kit, **Acoustic** or **Electronic**, with **Kick**,
**Snare**, and **Hat** to hear first - acoustic suits this song.

Play again. This is the moment the two stacks meet: SONG over SECTION
over CLIP, and SONG over TRACK over SOUND.

### Exceptions: a fill, a crash, the ending

This is where the flashy arrangement stays cheap. The parts never
change; appearances do.

Select the second `c`. In the inspector under the timeline, a
**Bar exception** replaces one bar of one track in one appearance:
bar 2 of the drums, `drums-fill`. The first `c` keeps the main bar.
Select the returning `a` and give bar 1 of its drums `drums-crash`, so
the tune comes back with a crash the opening did not have.

Select the last instance, the final `b`. Give it the **Label**
`ending` with **Set label**, and under **Drop tracks** press the
drums. The part is untouched - the first `b` still has its drums - and
the badge on the chip states the difference. The soft flute, the
arpeggio, and the stars close the song alone. A dropped final phrase
is a duplicate and a few presses in a bigger song, never a copy; here
it is one press.

### Title and mix

**Settings**, in the Song screen itself. **Song settings**: title
`Twinkle Twinkle Little Star`, key C major, tempo 128. **Mixer** is the
other half of the same selection, and it is where soft and flashy are
balanced: the flute in front around 95, with generous reverb and a
little dotted-eighth delay; bass around 88, dry; the arpeggio around
72, panned a little left, with some delay; the stars quieter still,
around 55, panned right, wet; drums around 85. Busy parts sit under a
simple tune, never over it. A slider commits once, on release.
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
  three parts defined once, a sequence of six, a fill and a crash by
  exception, one silenced track on the ending. If an edit of yours cannot be said in JSON - a note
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
