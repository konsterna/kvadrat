# Tutorial: Twinkle Twinkle Little Star, from zero

One complete song, made in the order Kvadrat is built for: make a
sound, write the melody, state the chords, let the draft band write
the accompaniment from those chords, sequence the song, save it, and
export a WAV. The melody is traditional and in the public domain. It
is a good first song because it is secretly three two-bar parts
played six times - **a b c c a b** - so you write twelve bars of
music by writing six, with no copies anywhere.

The finished song stands beside this tutorial as
[tutorial/twinkle-twinkle-little-star.json](tutorial/twinkle-twinkle-little-star.json),
validated and rendered through the CLI. Build yours first; open that
file with **File, Open...** afterward to compare, or whenever you get
stuck. Your version will differ in small ways - preset slots, exact
envelope frames, the tracks you left empty - and that is fine. The
music is the point. One thing is stated now and explained in
section 6: the draft band and the pattern library write finer than
the named grid - lengths that stop a breath short, velocities
between the step levels. JSON states that fineness exactly, as
fraction durations and velocity suffixes, and the companion JSON
states the accompaniment exactly as the draft and the library
wrote it, so the file and your song are the same music spelled
the same way.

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

One shortcut this song does not take, stated now so it is not a
surprise later: Song's **Template** button lays down a whole
structure in one press - **Pop form**, **AABA**, or **Technopop
form**, with **Suggested** chords in the song's key if you ask for
them. None of the three is **a b c c a b** in two-bar parts, and a
first song is worth building by hand once, so the parts below are
made the long way. They are the same objects a template would have
made: named parts, chord lanes, a sequence. Section 7 points the
template at your second song.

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

## 2. Clips: the melodies, the stars, and one library fill

Go to **Clips**. Only the tune and its twinkle are written by hand in
this tutorial. The bass, the arpeggio, and the main drums are not
written here at all: they are drafted from the chord lanes in
Sections, in section 3, because the chords are their source. Writing
them by hand is always available - a clip is a clip - but stating the
same harmony twice, once as chords and once as notes, is how songs
drift apart.

### The melodies

**New note clip...**: name it `melody-a`, 2 bars, and open the editor.
The frame states the clip's **temporary sound** on its sound button -
open it and choose the **Preset** `star-flute` in the dialog, so you
write through the sound you just made. The dialog says it first: the
final sound is decided by the track, and this one is for hearing the
clip only. Nothing about that choice is written into the clip.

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

The roll shows no chords over these notes yet, because no part places
the clips yet. That changes in section 3, and it is worth going back
for.

### The stars

One high music-box note on the last eighth of every two beats - the
twinkle itself, and the cheapest arrangement trick there is. Hear
them through the temporary **Preset** `music-box`, chosen in the
sound dialog as before; per chord, silence for a beat and a half,
then E6 for C, A5 for F, B5 for G. Three clips, `stars-a`, `stars-b`,
`stars-c`, in the order the chords change in each part: `stars-a`
C C, F C; `stars-b` F C, G C; `stars-c` C F, C G. Four notes a clip.
The stars are written by hand because they are this song's signature,
not a pattern; the draft band below has no stars in it.

### One drum clip, from the library

The main groove comes from the draft. The fill is fetched, not
written: **Pattern library...**, pick **Fill - one bar**, and name
the clip `drums-fill`. It lands in the library unplaced, as an
ordinary drum clip. The library's patterns are stated as sounds, not
samples, so the same clip sounds in either kit; this fill is stated
from its ending, the way fills work - a snare build doubling in
weight, a descent down the toms, and the kick on the last step. The
crash a fill leads into is the next bar's first hit, never smuggled
past the clip's end; section 4 states that crash as its own clip.
Nothing places `drums-fill` yet. It will be spent by exception, in
Song.

## 3. Sections: chords, placements, and the draft band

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
   track and `stars-a` onto a track of its own - the ghost states
   where a block would land, red where the domain would refuse it.
   The bass, arpeggio, and drum tracks stay empty for one more step.

### Draft the accompaniment

With part `a` open, press **Draft**. The dialog asks three things.
**Draft style**: **Technopop**. **Draft parts**: **Bass**,
**Arpeggio**, and **Drums** on; **Pad** off - this song has no pad
track, and a draft asked for a voice with no track to play it is
refused whole, by name, rather than half-applied. The stars already
carry the harmony a pad would state. **Draft mode**: **Fill empty
only**, so a draft can never quietly replace something placed.
Press **Draft**.

Three clips land, already placed: `draft-1-bass`, `draft-1-arpeggio`,
`draft-1-drums`. Read what the band wrote, because it is yours now:

- The bass bounces in eighths, root and octave alternating, the root
  accented - the shape section 2 would once have taught by hand.
- The arpeggio runs sixteenths upward through the chord tones and the
  octave above them, cycling per beat, in a high register around C5.
  It states the chord exactly, once per beat, and follows the lane
  when the chord changes mid-bar.
- The drums are four on the floor: kick on every beat, clap on beats
  2 and 4, open hat on the offbeats, ghost hats on the sixteenths
  between.

Two things to know about a draft. It is deterministic: the same part,
style, and voices always draft the same clips, so a second press is a
refusal, not a variation - variation is your editing, from here. And
it writes like a player, not a notation program: notes stop a breath
short of the grid and carry accents the three step levels do not
state. That fineness is real, it lives in the `.kvadrat` file, and
JSON states it exactly too - section 6 shows the spellings.

**Loop part**. The part alone, through the tracks' real sounds -
which are still the default slot 0 everywhere, so it sounds plain.
That is next step's work, and it is deliberate: sounds are given to
tracks in Song, not guessed here.

### Parts b and c

**New section** twice more, 2 bars each, the same work in miniature:

- `b`: chords F then C in bar 1, G then C in bar 2; place `melody-b`
  and `stars-b`; **Draft** with **Drums** off this time, so only
  `draft-2-bass` and `draft-2-arpeggio` land.
- `c`: chords C then F in bar 1, C then G in bar 2; place `melody-c`
  and `stars-c`; **Draft** the same way, for `draft-3-bass` and
  `draft-3-arpeggio`.

Then drag `draft-1-drums` from the clip list into `b` and into `c`.
A generated clip is an ordinary clip: the one groove serves all three
parts, exactly as a hand-written one would, and there is no generated
layer underneath it to disagree later.

### Read the melody against the chords

Select the placed `melody-a` block in part `a` and press **Edit clip**.
The piano roll has
gained the part's harmony: the ruler states the chord over each span
- C, then F, then C - the rows a chord names stand lit, and a note
outside its chord would stand dimmed. Dimmed, not forbidden: the
marks are assistance, not correction. Every note of this melody is a
chord tone, which is part of why it sounds inevitable; check the held
G5 against the C it rings over. A clip opened from the library, with
no placement behind it, shows no marks - the chords belong to the
part, not to the clip.

Each part's bar states its usage in words once it is sequenced - edits
here change every instance. Remember that sentence; it is why the
second `c` below costs nothing.

## 4. Song: sequence, sounds, and one exception

Go to **Song**. The transport lives here, and only here.

### The sequence

Part `a` already stands from the new project. Press **Add** and pick
a part in the **Add section** dialog - it lands at the end, or after
the instance standing selected, and stands selected itself - in
order: `b`, `c`, `c`, `a`, `b`. Six instances, twelve bars,
three parts. The map at the top states each appearance - a start
row over the blocks gives each one's first bar, and a block states
its length as one unit per bar; drag a block if one lands in the
wrong place. Click an instance to select it; double-click it to
open the part itself in Sections.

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

The fill was fetched in section 2. Select the second `c`. In the
inspector under the structure map, the **Exceptions** grid states the
part as tracks by bars: press the drums row's bar 2 cell and pick
`drums-fill` in the dialog, and that one bar of that one track in
that one appearance is replaced. The first `c` keeps the draft
groove.

The crash the fill leads into is made, not fetched, and making it is
one small edit of generated material - the other half of working with
a draft. In **Clips**, duplicate `draft-1-drums` as `drums-crash`,
open it, set its **Bars** to 1, and paint a **Crash** on beat 1.
Back in **Song**, select the returning `a` and, on the same grid,
give bar 1 of its drums `drums-crash`, so the tune comes back with
a crash the opening did not have.

Select the last instance, the final `b`. Press its title in the
inspector - the pencil beside the name - and give it the **Label**
`ending` with **Set label** in the dialog that opens, and in the
grid press the drums track's
header at the left, which drops the track for this appearance alone.
The part is untouched - the first `b` still has its drums - and
the badge on the block states the difference. The soft flute, the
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
  agent writes. The draft's fineness exports exactly: a note that
  stops short of the grid is spelled as a fraction of a whole note
  (`7/64n`), and a drum velocity between the step levels carries its
  number as a suffix (`x!118`). Nothing is silently rounded, and no
  lossy choice is needed for generated music. The companion
  [tutorial/twinkle-twinkle-little-star.json](tutorial/twinkle-twinkle-little-star.json)
  states this song exactly: the hand-written melody and stars, and
  the accompaniment as the draft band and the pattern library
  generated it - fraction durations, velocity suffixes and all.
  Three parts defined once, a sequence of six, a fill and a crash
  by exception, one silenced track on the ending. Compare yours
  with it. The `.kvadrat` file stays the real song.
- **File, Copy JSON** puts that exact export's text on the clipboard,
  which is how a song is handed to an AI agent; **File, Paste
  JSON...** opens a song from text the same way **Open...** opens a
  file, refusals stated in the dialog where the text stands. The
  agent's side of that exchange is the
  [AI composition guide](ai-composition-guide.md).

From a checkout, the same files run headlessly:

```sh
pnpm kvadrat validate docs/tutorial/twinkle-twinkle-little-star.json
pnpm kvadrat render docs/tutorial/twinkle-twinkle-little-star.json twinkle.wav
```

The draft and the library run headlessly too, and state the same
shapes the screens do:

```sh
pnpm kvadrat draft --section=<id> --style=technopop song.kvadrat out.kvadrat
pnpm kvadrat pattern --pattern=fill-one-bar --name=drums-fill song.kvadrat out.kvadrat
```

## 7. Where to go next

- Start the second song the fast way: Song, **Template**, a form and
  its **Suggested** chords; write a melody over them; then Sections,
  **Draft**, and a backing in one press per part. Everything after
  that is editing, which is the work this tutorial taught.
- Open a demo from **File, Demo songs** and read a real arrangement:
  parts, exceptions, a dropped chorus, eight tracks.
- Fetch the library's other grooves - **Eight beat**, **Sixteen
  beat**, **Half time** - into a part and hear how little of a song
  is its drum pattern and how much is everything around it.
- The [user guide](user-guide.md) states every screen, the clipboard,
  step input from a MIDI keyboard split for writing, and the known
  limits plainly.
- The [AI composition guide](ai-composition-guide.md) is the same
  song-writing model from the other side: state the parts in JSON and
  let an agent write the next one.
- [future.md](future.md) says where this is going: the same hierarchy,
  with the first sound closer.
