# Composing Kvadrat JSON: a guide for AI agents

You are writing a song for Kvadrat, an 8-track chiptune DAW (seven
chip tracks, one drum track), as one JSON document. This guide is
everything you need to write a valid, musical song in one pass and to
fix it from validator messages when you do not. The exact format is
[json-format.md](json-format.md), the machine-readable schema is
[`packages/project-format/schema/kvadrat-song.schema.json`](../packages/project-format/schema/kvadrat-song.schema.json),
and the CLI is [cli.md](cli.md). Where this guide and json-format.md
disagree, json-format.md wins and this guide has a bug.

Every complete song in this guide was validated with the real CLI,
and the second was also rendered to WAV and converted to binary.
Anything shorter is labeled a fragment. Nothing here was listened to
on real hardware as part of writing it; "valid" means the parser
accepts it, not that it is a good song. That part is yours.

## The loop you are in

```sh
pnpm kvadrat validate song.json          # judge it; every error at once
pnpm kvadrat render song.json song.wav   # hear it, or hand a person the WAV
pnpm kvadrat json-to-binary song.json song.kvadrat
```

Exit code 0 is success, 1 is the song's fault (the stderr lines say
how to correct it), 2 is the invocation's or the file system's -
missing acoustic drum samples included, because the song is not at
fault for a checkout whose binaries have not landed. A refusal writes
no file and leaves an earlier file at the output path untouched.

Plan before you write notes. The reliable order is:

1. Tempo, meter, key, kit, and a section plan with bar counts.
2. The chord lane for every section, one string per bar.
3. Tracks and presets, with mixer levels.
4. Clips, section by section, counting every bar as you write it.
5. Overrides for fills and drops. Scenes only if meant to be carried
   as reserved data (below); v1 neither shows nor plays them.
6. Validate, fix every reported error, repeat. Then render.

Most first-pass failures are arithmetic, not music: a bar an eighth
too long, a step string of 15 characters, two chord slots in 4/4.
The counting rules below exist so you can check a bar before you
write the next one.

## A prompt to hand an agent

If you are the author rather than the agent: copy this, say what
song in the one line it leaves open, and hand it to your own
agent. It points at this guide and the schema, states the
essentials that fit in a prompt, and sets the loop - the agent
returns one document, you paste it into **File > Paste JSON...**
in the page, and any refusal the page states goes back to the
agent verbatim, to be fixed rather than worked around. The
template is the whole of it; nothing in the page carries prompt
text, so this guide stays the one place it lives.

```text
Write a song for Kvadrat, an 8-track chiptune DAW, as one JSON
document. The song: <one line - style, mood, length, anything
that must be in it>.

Read first: the composition guide at
https://github.com/konsterna/kvadrat/blob/main/docs/ai-composition-guide.md
and the schema at
https://github.com/konsterna/kvadrat/blob/main/packages/project-format/schema/kvadrat-song.schema.json
The guide is the format in full; where anything here and the
guide disagree, the guide wins.

The essentials: one JSON object, no comments, no markdown fence.
Required fields: "format": "kvadrat", "formatVersion": "0.2", "title",
"tempo" (integer BPM 40-240), "tracks" (1-8, at most one
"drums", a factory "preset" name on every chip track, none on
drums), "clips", "sections". Identifiers are [a-z][a-z0-9-]{0,31}.
Notes are compact strings that must add up to exactly the
clip's "bars" in the song's meter - count every bar, write bar
lines, restate durations at bar starts. Drums are step strings
of exactly one bar each (16 characters in 4/4), from kick,
snare, clap, rim, hat, open-hat, tom-high, tom-mid, tom-low,
crash, ride, shaker, using x, >, o, and . only. A section's
"chords" has one string per bar, one slot or one per beat.
Unknown fields are errors everywhere; invent nothing.

Return the JSON document and nothing else. I will paste it
into Kvadrat, which validates it; if it refuses, I will send
the refusal back word for word - fix every error it names, in
the names it uses, and return the whole corrected document.
Do not describe the song as sounding good: validated is not
listened to.
```

## A minimal complete song

Three tracks, three clips, one 4-bar section. The 2-bar note clips
and the 1-bar drum clip repeat from the section start, so four bars
of music cost two bars of writing. This exact document validates.

```json
{
  "format": "kvadrat",
  "formatVersion": "0.2",
  "title": "First Square",
  "tempo": 132,
  "key": "C major",
  "drumKit": "electronic",
  "tracks": [
    { "id": "lead", "role": "lead", "preset": "square-lead" },
    { "id": "bass", "role": "bass", "preset": "triangle-bass" },
    { "id": "drums", "role": "drums" }
  ],
  "clips": {
    "lead-a": {
      "bars": 2,
      "notes": "C5 4n E5 8n G5 E5 4n . | A4 4n C5 8n E5 D5 2n"
    },
    "bass-a": {
      "bars": 2,
      "notes": "C2 8n . C2 . G1 . C2 . | A1 8n . A1 . E2 . A1 ."
    },
    "drums-a": {
      "bars": 1,
      "steps": {
        "kick": "x.....x...x.....",
        "snare": "....x.......x...",
        "hat": "x.x.x.x.x.x.x.x."
      }
    }
  },
  "sections": [
    {
      "name": "loop",
      "bars": 4,
      "chords": ["C", "Am", "C", "Am"],
      "clips": { "lead": "lead-a", "bass": "bass-a", "drums": "drums-a" }
    }
  ]
}
```

Required fields are `format` (`"kvadrat"`), `formatVersion` (`"0.2"`), `title`,
`tempo`, `tracks`, `clips`, and `sections`. Everything else has a
default. **Unknown fields are errors everywhere**, duplicate object
keys are errors, and there are no comments in JSON - use `comment`
(a string, at most 2000 characters) and `author` if you want to say
something. An optional `$schema` string may point an editor at the
schema; the parser judges its type and length, then ignores it.

| Field | Range | Default |
| --- | --- | --- |
| `title` | 1-120 characters | required |
| `tempo` | integer BPM, 40-240, one per song | required |
| `timeSignature` | `"n/d"`, n 1-32, d 2, 4, or 8 | `"4/4"` |
| `key` | `"A minor"`, `"F# major"` | absent |
| `swing` | integer 0-100 | `0` |
| `drumKit` | `"acoustic"` or `"electronic"` | `"acoustic"` |
| `tracks` | 1-8, drums included | required |
| `presets` | custom presets by name | absent |
| `clips` | 1-256 clips by name | required |
| `sections` | 1-64 parts, names unique | required |
| `sequence` | 1-512 instances, at most 512 bars total | parts once each |
| `scenes` | up to 32, reserved in v1 | absent |
| `effects` | delay and reverb, below | stated defaults |

Identifiers - track ids, clip names, preset names - match
`[a-z][a-z0-9-]{0,31}`: lowercase, hyphenated, at most 32 characters,
starting with a letter. `lead-chorus` yes; `Lead_Chorus`, `2nd-lead`,
and `lead chorus` no. Section and scene names are names, not
identifiers, but keep them short and plain anyway.

`tempo` is quarter-note BPM whatever the meter, so `6/8` at 132 is
132 quarters, not 132 dotted quarters. `key` and `chords` are
semantic guidance for people and agents: they never transpose,
generate, or rewrite notes, and no musical lint warns you that a
melody leaves the chord. If the chord lane says `Am` and your bass
plays C, the file is valid and the song is wrong. Keep them in
agreement yourself.

Prefer `"electronic"` while drafting in an unknown checkout: the
synthesized kit needs no sample files, so `render` cannot fail for a
reason that is not your song. Switch to `"acoustic"` when the song
wants real drums; the pattern is identical either way.

## Tracks

A track is `id`, `role`, optional `name`, optional `mixer`, and, on
chip tracks, a required `preset` name. Roles are `lead`, `harmony`,
`arp`, `bass`, `pad`, `noise`, `drums`, and `other`. Only `drums`
changes behavior; the rest are guidance. At most one drum track, a
song may have none, and a `preset` on the drum track is an error.
Two tracks may share a role (both demos run two `pad` tracks, keys
and pad).

List tracks in the order you want them on screen. The project always
has eight; unlisted positions become empty chip tracks on import, so
a three-track song is legal and shows five empty rows. A full pop
arrangement usually wants all eight: lead, harmony, arp, keys, pad,
bass, one color track (blips, risers, noise), drums.

Mixer, all optional:

| Field | Range | Default |
| --- | --- | --- |
| `volume` | 0-100 | 80 |
| `pan` | -100 to 100 | 0 |
| `state` | `"on"`, `"muted"`, `"solo"` | `"on"` |
| `delaySend`, `reverbSend` | 0-100 | 0 |

If any track is `solo`, only solo tracks sound - do not ship a solo
you were using to check a part. The page exposes mute and solo but no
volume, pan, or send controls in this build, so the mix you write is
the mix the listener gets. Starting levels, taken from the demos:
lead 88-90, bass 86-92, drums 90-96, arp 52-58 panned about +25,
harmony 46-52 panned about -20, keys 44-50, pad 42-48 with reverb
send about 40, color track about 50. Delay send 18-30 on lead and
arp, reverb send 8-10 on drums, none on bass. Factory preset levels
already put a melody in front of a song that states no mixer at all;
the master limiter is always on, and it is a safety net, not a mix.

## Note notation

A note clip is `{"bars": 2, "notes": "..."}` and the notation must
add up to **exactly** `bars` bars. No implicit padding, no truncation
inside a clip, no repair. Fragment (two bars of 4/4):

```text
A1 8n . A1 8n . C2 8n . E2 8n . | F1 8n . F1 8n . G1 4n -
```

### Cheatsheet

| Writing | Meaning |
| --- | --- |
| `C4` | middle C; scientific pitch notation, `C0` to `B8` after accidentals |
| `F#4`, `Gb4` | both legal, same pitch; no MIDI numbers in JSON |
| `C4+E4+G4` | one chord event, at most 8 pitches, one duration and velocity |
| `.` | rest |
| `-` | tie: extends the previous pitched event by the tie's duration |
| `\|` | optional bar line; where present it must fall exactly on a bar boundary |
| `1n 2n 4n 8n 16n 32n` | whole, half, quarter, eighth, sixteenth, thirty-second |
| `8n.` | dotted: half again as long |
| `2t 4t 8t 16t` | triplets; three `8t` fill one quarter |
| `7/64n` | a fraction of a whole note, for a length no name covers (210 ticks); need not be reduced, must come to whole ticks |
| `A5!112` | velocity 112 for that event only, 1-127, default 100 |
| (no duration) | inherits the previous event's duration |

Rules that bite:

- **Inheritance.** An event without a duration inherits the previous
  event's. The first event of a clip defaults to `4n`. Bar lines do
  not reset inheritance, and rests and ties inherit and set duration
  like any event. So `C5 8n E5 G5 E5` is four eighths, `C5 4n . 8n A4`
  is a quarter, an eighth rest, and an eighth note - the `. 8n`
  changed what `A4` inherits. Restate the duration at every bar start
  and after every change you care about. The demos do: `F4 8n A4 C5 A4
  F4 A4 C5 A4 | G4 8n ...`. It costs a few tokens and removes a class
  of error.
- **Velocity does not inherit.** `A5!112 2n G5 4n` puts `G5` back at
  100. Velocity goes on the event, before the duration: `A5!112 2n`,
  not `A5 2n!112`.
- **`1n` is a whole note, four quarters, not one bar.** In `3/4` and
  `6/8` a full bar is `2n.`; in `7/8` it is `2n. 8n` worth of events.
  A pad clip of `1n` chords is only a bar a chord in 4/4.
- **Ties** need a previous pitched event in the same clip, never
  follow a rest, and never cross a clip boundary. A melody note held
  over a section boundary cannot be tied there; end it, or make the
  clip span the boundary inside one section.
- **One event at a time.** Notation states a single line of events,
  chords included. Two voices with different rhythms on one track are
  not sayable in JSON; use another track, which is what the harmony
  track is for. Duplicate pitches in one chord are an error.
- **Bar lines are a check, not decoration.** Write them. A misplaced
  one is an error naming the bar and the amount, which localizes an
  arithmetic slip to one bar instead of one clip. A final bar line is
  allowed.

### Counting a bar

Count in eighths in 4/4 (a bar is 8), or in sixteenths where the part
is busy (a bar is 16):

| Duration | Eighths | Sixteenths |
| --- | --- | --- |
| `1n` | 8 | 16 |
| `2n.` | 6 | 12 |
| `2n` | 4 | 8 |
| `4n.` | 3 | 6 |
| `4n` | 2 | 4 |
| `8n.` | 1.5 | 3 |
| `8n` | 1 | 2 |
| `16n` | 0.5 | 1 |
| `32n` | 0.25 | 0.5 |
| `8t` | 2/3 | 4/3 |

In other meters the bar is `numerator * 8 / denominator` eighths:
`3/4` and `6/8` are 6, `7/8` is 7, `5/4` is 10, `2/2` is 8. Triplets
only add up in threes of their own value; keep them in complete
groups inside a beat. Syncopation is safer written as dotted values
and ties than as a chain of inherited durations: `C5 8n. E5 16n G5
4n` is 3 + 1 + 4 sixteenths, half a 4/4 bar, and reads as what it is.

Practical registers: bass `F1` to `C3`, pad and keys `F3` to `C5`,
arp `C4` to `G5`, lead `A4` to `A5`, blips above that. Chip waveforms
are bright and thin; a lead an octave too high and a bass an octave
too low are the two commonest unmusical choices, and neither is a
validation error.

## Drum notation

A drum clip is `{"bars": 1, "steps": {"kick": "x.....x...x....."}}`.
Twelve sounds, identical in both kits: `kick`, `snare`, `clap`,
`rim`, `hat`, `open-hat`, `tom-high`, `tom-mid`, `tom-low`, `crash`,
`ride`, `shaker`. An absent sound is silent; any other name is an
error (`hihat`, `bd`, and `open_hat` are not sounds).

Characters: `x` normal (100), `>` accent (127), `o` ghost (55), `.`
rest. Accent and ghost are velocities, not other sounds. A hit may
carry an exact velocity as a suffix, `x!118` (1-127); steps are
counted in tokens, so a suffixed hit is still one step.

**One step string is exactly one bar.** Its step count is the sixteenths
in a bar, `numerator * 16 / denominator`, or twice that for
thirty-seconds:

| Meter | Sixteenths | Thirty-seconds |
| --- | --- | --- |
| `4/4`, `2/2` | 16 | 32 |
| `3/4`, `6/8` | 12 | 24 |
| `7/8` | 14 | 28 |
| `5/4` | 20 | 40 |
| `13/8` | 26 | 52 |

Count strings in groups of four characters as you write them. In 4/4
sixteenths, positions 1, 5, 9, 13 are the beats; 5 and 13 are where a
pop snare lives:

```text
beat   1   2   3   4
       x...x...x...x...   four on the floor
kick   x.....x...x.....
snare  ....x.......x...
hat    x.x.x.x.x.x.x.x.
```

(Fragment: the spaces and labels are for reading. A step string holds
step characters only, no spaces, no bar lines.)

A lane given as one string repeats every bar of the clip. A lane given
as an array has one string per bar, and the array length must equal
the clip's `bars`. Lanes in one clip may mix resolutions, so a
thirty-second shaker can sit over sixteenth kick and snare. Fragment:

```json
"drums-2bar": {
  "bars": 2,
  "steps": {
    "kick": "x.....x...x.....",
    "snare": ["....x.......x...", "....x.......x..o"],
    "hat": "x.x.x.x.x.x.x.x."
  }
}
```

Write a small kit of patterns, not one pattern: a verse groove, a
fuller chorus groove, a 1-bar fill, a 1-bar crash version of the
groove for section starts, and an outro. Overrides (below) place the
last three without writing whole sections again. Ghost snares (`o`)
and one open hat at the end of a bar do more for a groove than more
kicks.

## Sections, chords, repetition, overrides

A section is a part defined once: `name` (unique), `bars` (1-64),
optional `chords`, optional base `clips`, optional `overrides`. The
`sequence` says how parts play; without it, once each in array order.
An entry is a name, or an object with exceptions: `{"section":
"chorus", "name": "chorus-2", "overrides": [{"bar": 8, "track":
"drums", "clip": "drums-fill"}]}`, or `"silencedTracks": ["drums"]`
for the dropped chorus. Never copy a section to bring it back:
sequence it again and state what differs. There is no per-instance
chord override, so a reharmonized final chorus is its own part. There
is no bar-level timeline, no placements, and no raw ticks in JSON;
import expands a part into its placements exactly, and the binary
stays canonical.

### Chords, per beat

`chords`, where present, has **exactly one string per bar**. A string
is either one slot for the whole bar, or one slot per beat, where a
beat is the denominator unit and the count is the numerator: 4 slots
in `4/4`, 3 in `3/4`, 6 eighth-note slots in `6/8`, 13 in `13/8`, 2
half-note slots in `2/2`. There is no other slot count. `"Am F"` in
4/4 is an error, not half a bar each; write `"Am . F ."`.

- `.` continues the previous chord through that slot. `"Am . F ."` is
  Am on beats 1-2, F on beats 3-4. A one-slot `"."` carries the
  previous chord through the whole bar.
- `N.C.` is no chord, and it is a state like any chord, so `.` after
  it continues having no chord.
- Continuation runs across bars inside a part, never across parts:
  a part is self-contained, so its first stated slot is a real chord
  or `N.C.`, never `.`.
- Qualities: `m`, `maj7`, `m7`, `7`, `m7b5`, `dim`, `dim7`, `aug`,
  `sus2`, `sus4`, `6`, `m6`, `9`, `m9`, `maj9`, `add9`, `5`, `mMaj7`,
  or none for a major triad; slash basses work (`C/E`, `Bbmaj7`,
  `F#m7b5`). `Cmaj`, `Cmin`, `C-7`, `C7sus4`, and `NC` are not chords
  here.

Per-beat chords are where pop turnarounds live, and your parts must
follow them: for `"C . F G"` the bass plays C for two beats, F for
one, G for one, and the pad is `2n`, `4n`, `4n`. Square Heart's
chorus lane is a real example, quoted from
[`demos/square-heart.json`](../demos/square-heart.json):

```json
"chords": ["G", "A . . E", "F#m", "Bm", "G", "A . . E", "D", "D . G A"]
```

Write the chord lane first and compose against it. It is also what a
person reads in the arrangement's chord lane, so a song with no chord
lane is harder to edit than one with it.

### Base clips

`clips` maps track id to clip name. An absent track is silent in that
section - that is your arrangement dynamics, and it costs nothing. A
base clip repeats from the section start; if its length does not
divide the section evenly, the last repetition is cut off at the
section end. That is defined behavior, not an error: a 2-bar bass
clip in a 7-bar section is three full plays and one bar. It is also a
trap. A 4-bar melody in an 8-bar section plays twice, note for note;
if the second half should answer the first, write an 8-bar clip, or
two 4-bar clips in two sections. Clip length is a compositional
decision: 1 bar for drums, 2 or 4 for bass and arp where the harmony
repeats, the whole section for a melody.

A note sounds if it starts inside the window that survives a cut, and
is truncated at the end of it; a note that started before the window
stays silent, so a base clip resumed mid-clip does not resurrect a
note that began under a fill.

### Overrides

Fragment:

```json
"overrides": [
  { "bar": 1, "track": "drums", "clip": "drums-crash" },
  { "bar": 8, "track": "drums", "clip": "drums-fill" },
  { "bar": 8, "track": "arp", "clip": null }
]
```

`bar` is 1-based within the section. The clip replaces whatever the
base clip would have played, starting at that bar, for its own
length; the base then resumes **at the position it would have reached
without the override**, not from its start. `"clip": null` silences
exactly one bar. An override must fit entirely inside the section -
a 2-bar fill at bar 8 of 8 is refused - and overrides on one track in
one section must not overlap. An override may target a track with no
base clip, which is how a riser sounds once: Square Heart puts
`fx-riser` on an otherwise silent `fx` track at bar 8 of the verse.

## Presets

A song is writable with factory names alone, and usually should be.
The 64, by category ([factory-presets.md](factory-presets.md) says
what each is for):

- Lead: `square-lead`, `singing-lead`, `bright-lead`, `soft-square`,
  `reed-lead`, `flute-lead`, `octave-blip-lead`, `echo-lead`,
  `staccato-lead`, `glide-lead`, `trembling-lead`, `raw-square`
- Arp: `pulse-arp`, `minor-arp`, `octave-arp`, `fifth-arp`, `sus-arp`,
  `major7-arp`, `minor7-arp`, `slow-arp`, `sparkle-arp`,
  `triangle-arp`
- Bass: `triangle-bass`, `round-bass`, `pulse-bass`, `driving-bass`,
  `octave-bass`, `pluck-bass`, `sub-bass`, `hollow-bass`,
  `rubber-bass`, `short-bass`
- Pad: `soft-pad`, `string-pad`, `triangle-pad`, `airy-pad`,
  `detuned-pad`, `vowel-pad`, `dark-pad`, `shimmer-pad`
- Pluck: `chip-pluck`, `square-pluck`, `triangle-pluck`, `chip-bell`,
  `music-box`, `harp-pluck`, `muted-pluck`, `electric-keys`
- FX: `riser`, `pitch-fall`, `siren`, `laser`, `chime-blip`,
  `noise-sweep`, `glitch-arp`, `duty-wobble`
- Percussion: `chip-kick`, `chip-snare`, `noise-hat`, `open-hat`,
  `chip-tom`, `chip-clap`, `shaker`, `crash-noise`

Note that `open-hat` and `shaker` are both drum sound names and preset
names, in different fields. A preset name that is neither factory nor
defined in `presets` is refused with the closest known names, so a
typo is a one-line fix.

Two things decide whether a preset fits a part:

- **An arpeggio preset decides chord quality.** `pulse-arp` over a
  minor chord is wrong notes, however valid the file. Either match
  the preset to the progression (`minor-arp`, `major7-arp`), use a
  quality-free shape (`octave-arp`, `fifth-arp`, `sus-arp`) under a
  whole progression, or - what both demos do - write the arpeggio out
  note by note through a pluck or bell (`chip-bell`), which follows
  the tempo and the chord lane exactly. Envelope frames and arpeggio
  steps do not follow the tempo; written sixteenths do.
- **Decay is a duration, not a note value.** One envelope frame is
  1/60 second at any tempo. `echo-lead` and `staccato-lead` are gone
  in a fraction of a second, so a held half note through one is a
  short note and silence; `riser` is 128 frames, about 2.1 seconds,
  so place it by where it should end. There is no release stage: a
  sustained preset ends where the note ends.

### Custom presets

Define one only where the factory set does not say it. `waveform` is
required (`pulse`, `triangle`, `noise`); the rest is optional.
Fragment, from the validated song below:

```json
"presets": {
  "my-lead": {
    "waveform": "pulse",
    "duty": 25,
    "volumeEnvelope": { "values": [15, 13, 12, 11, 11, 10] },
    "pitchEnvelope": { "values": [-40, -15, 0] },
    "vibrato": { "delayFrames": 18, "rateHz": 5.5, "depthCents": 38 }
  }
}
```

- `duty`: 12.5, 25, 50, or 75. Pulse only, default 50. A duty on a
  triangle is an error, not an ignored field.
- `volumeEnvelope`, `pitchEnvelope`, `dutyEnvelope` (pulse only): a
  `values` array, one value per 1/60-second frame, at most 128, plus
  optional `loopStart` (an index inside the values; playback returns
  there after the last value). Without it, the last value holds.
  Volume 0-15, pitch cents -2400 to 2400, duty the four cycles.
- `arpeggio`: `semitones` (2-16 offsets, -24 to 24) and
  `framesPerStep` (default 2).
- `vibrato`: `delayFrames` (default 12), `rateHz` (default 5.5),
  `depthCents` (default 35).

A custom name must not shadow a factory name. Slot numbers never
appear in JSON. Presets are data in the project, so a binary converted
today carries the preset data it was converted with, and the factory
numbers have been heard in use and may move during 0.x, stated in that
release's notes - the
names and slot order are the part meant to last.

## Effects and swing

Fragment, with the defaults stated beside it:

```json
"effects": {
  "delay": { "division": "8n.", "feedback": 30, "level": 40 },
  "reverb": { "size": 50, "level": 35 }
}
```

`division` is `4n`, `8n`, `8n.`, `16n`, or `8t` (default `8n.`, the
dotted eighth that makes a chip lead sound sequenced); `feedback`
default 35, `level` default 50; reverb `size` and `level` default 50.
The limiter is always on and has no field. Sends are per track, so
effects do nothing until a track states `delaySend` or `reverbSend`.

`swing` delays every odd sixteenth, identically in playback and
export, never baked into note positions, and touches nothing that
does not start exactly on an odd sixteenth - triplets and off-grid
notes stay where you put them. 0 is straight; 6-12 is a pop lean
(Soda Pop Heart states 8); 100 puts the odd sixteenth two thirds
through the eighth. A song of eighths alone does not swing at all,
because no event starts on an odd sixteenth.

## Scenes

Scenes are reserved data in v1: a name and at most one clip per
track, over the same clips, kept in the model and both formats for a
performance view deferred to v2 (ADR 0030). The v1 page has no
Loop mode and neither shows, edits, nor plays them; they never affect
the arrangement or the WAV export, and they round-trip unchanged.
Stating them is optional and buys nothing in v1 - and one cost is
real: a clip a scene uses cannot be deleted while the scene stands,
and the page has no scene editor - its escape is clearing the reserved
scenes, which loses them. Leave scenes out unless the song is
meant to carry them for later. The demo songs keep the five each they
were written with, as data.

## A fuller song, validated and rendered

Five tracks, verse and chorus, a custom lead, per-beat chords in the
chorus, fill overrides, effects, swing, and two scenes (reserved
in v1, above; they show the shape, not a v1 feature). Read the
chorus against its chord lane: `"G . . Em"` is why the pad is a dotted
half and a quarter and the bass turns to E on the last beat, and
`"C . F G"` is why the bass ends `C2 8n C2 C2 C2 F1 F1 G1 G1`. This
exact document passed `validate`, `render`, and `json-to-binary`.

```json
{
  "format": "kvadrat",
  "formatVersion": "0.2",
  "title": "Pop Sketch",
  "tempo": 140,
  "key": "C major",
  "swing": 6,
  "drumKit": "electronic",
  "effects": {
    "delay": { "division": "8n.", "feedback": 30, "level": 40 },
    "reverb": { "size": 50, "level": 35 }
  },
  "presets": {
    "my-lead": {
      "waveform": "pulse",
      "duty": 25,
      "volumeEnvelope": { "values": [15, 13, 12, 11, 11, 10] },
      "pitchEnvelope": { "values": [-40, -15, 0] },
      "vibrato": { "delayFrames": 18, "rateHz": 5.5, "depthCents": 38 }
    }
  },
  "tracks": [
    { "id": "lead", "role": "lead", "preset": "my-lead",
      "mixer": { "volume": 88, "delaySend": 24, "reverbSend": 18 } },
    { "id": "arp", "role": "arp", "preset": "chip-bell",
      "mixer": { "volume": 52, "pan": 24, "delaySend": 18 } },
    { "id": "pad", "role": "pad", "preset": "airy-pad",
      "mixer": { "volume": 42, "reverbSend": 40 } },
    { "id": "bass", "role": "bass", "preset": "round-bass",
      "mixer": { "volume": 90 } },
    { "id": "drums", "role": "drums", "mixer": { "volume": 92, "reverbSend": 8 } }
  ],
  "clips": {
    "lead-verse": { "bars": 4, "notes": "E5 4n D5 8n C5 D5 4n . | C5 4n . 8n A4 C5 2n | A4 4n C5 8n F5 E5 4n . | D5 2n B4 4n ." },
    "lead-chorus": { "bars": 4, "notes": "F5 8n E5 F5 4n A5!112 2n | G5 4n F5 8n E5 D5 2n | E5 2n - 4n C5 4n | D5 4n . E5 2n" },
    "arp-verse": { "bars": 4, "notes": "C5 8n E5 G5 E5 C5 E5 G5 E5 | A4 8n C5 E5 C5 A4 C5 E5 C5 | F4 8n A4 C5 A4 F4 A4 C5 A4 | G4 8n B4 D5 B4 G4 B4 D5 B4" },
    "arp-chorus": { "bars": 4, "notes": "F4 8n A4 C5 A4 F4 A4 C5 A4 | G4 8n B4 D5 B4 G4 B4 E4 G4 | C5 8n E5 G5 E5 C5 E5 G5 E5 | C5 8n E5 G5 E5 F4 A4 G4 B4" },
    "pad-verse": { "bars": 4, "notes": "C4+E4+G4 1n | A3+C4+E4 1n | F3+A3+C4 1n | G3+B3+D4 1n" },
    "pad-chorus": { "bars": 4, "notes": "F3+A3+C4 1n | G3+B3+D4 2n. E3+G3+B3 4n | C4+E4+G4 1n | C4+E4+G4 2n F3+A3+C4 4n G3+B3+D4 4n" },
    "bass-verse": { "bars": 4, "notes": "C2 8n . C2 . G1 . C2 . | A1 8n . A1 . E2 . A1 . | F1 8n . F1 . C2 . F1 . | G1 8n . G1 . D2 . G1 ." },
    "bass-chorus": { "bars": 4, "notes": "F1 8n F1 F1 F1 F1 F1 C2 F1 | G1 8n G1 G1 G1 G1 G1 E1 E1 | C2 8n C2 C2 C2 C2 C2 G1 C2 | C2 8n C2 C2 C2 F1 F1 G1 G1" },
    "drums-a": { "bars": 1, "steps": {
      "kick": "x.....x...x.....", "snare": "....x.......x...",
      "hat": "x.x.x.x.x.x.x.x.", "open-hat": "..............x." } },
    "drums-fill": { "bars": 1, "steps": {
      "kick": "x.....x.........", "snare": "....x.......xxxx",
      "tom-low": "............x...", "hat": "x.x.x.x........." } }
  },
  "sections": [
    { "name": "verse", "bars": 4, "chords": ["C", "Am", "F", "G"],
      "clips": { "lead": "lead-verse", "arp": "arp-verse", "pad": "pad-verse",
                 "bass": "bass-verse", "drums": "drums-a" },
      "overrides": [{ "bar": 4, "track": "drums", "clip": "drums-fill" }] },
    { "name": "chorus", "bars": 4, "chords": ["F", "G . . Em", "C", "C . F G"],
      "clips": { "lead": "lead-chorus", "arp": "arp-chorus", "pad": "pad-chorus",
                 "bass": "bass-chorus", "drums": "drums-a" },
      "overrides": [{ "bar": 4, "track": "drums", "clip": "drums-fill" }] }
  ],
  "scenes": [
    { "name": "verse", "clips": { "lead": "lead-verse", "arp": "arp-verse",
        "pad": "pad-verse", "bass": "bass-verse", "drums": "drums-a" } },
    { "name": "chorus", "clips": { "lead": "lead-chorus", "arp": "arp-chorus",
        "pad": "pad-chorus", "bass": "bass-chorus", "drums": "drums-a" } }
  ]
}
```

## The error-correction loop

Errors are user interface, and for an agent they are the whole loop.
Each one states the path in your own names, the layer, what was found,
what was expected, the size of the difference, and the fix where one
is obvious. Independent errors are collected and reported together,
so fix all of them in one edit instead of one run each. Real output,
from a deliberately broken copy of the minimal song above (a bar an
eighth short, two chord slots in 4/4, and a preset typo), exit code 1:

```text
song.json: invalid
clips.lead-a [semantic]: the bar line closing bar 1 is an eighth note too early in 4/4 (240 ticks before the bar boundary). Bar lines must fall exactly on a bar boundary.
clips.lead-a [semantic]: bars 1-2 are an eighth note too short: 2 bars in 4/4 is 3840 ticks, but the notation adds up to 3600 ticks. Add an eighth note, or change "bars" if the clip should be shorter.
sections[0] ("loop").chords[0] [semantic]: "C Am" has 2 slots; a bar in 4/4 has 1 slot (whole bar) or 4 slots (one per beat). Use "." for beats where the chord continues.
tracks[0] ("lead").preset [semantic]: unknown preset "squar-lead"; it is neither a factory preset nor defined in "presets". Closest known presets: "square-lead", "flute-lead", "echo-lead".
```

How to work a refusal:

1. **Read the layer.** Syntax (not one JSON object, duplicate keys,
   over 4 MiB) and structural errors (unknown field, wrong type, out
   of range, a name that is not an identifier) stop the run before
   musical arithmetic, because later errors would be meaningless. Fix
   those first and expect a second, musical list.
2. **Fix arithmetic at the bar the message names.** A bar line error
   localizes the slip; a clip total without one means you should add
   bar lines and run it again rather than recounting 8 bars by eye.
3. **Do not pad blindly.** "An eighth too short" is usually a duration
   you meant to state and inherited instead, not a rest missing at the
   end. Find the event whose duration is wrong; appending `. 8n`
   makes a valid clip with the phrase shifted.
4. **Take the suggested spelling.** Closest known names, the chord
   slot count, and the step-string length in the message are the fix,
   not a hint.
5. **Never work around a refusal by deleting music.** Validation never
   repairs, pads, truncates, or guesses, and neither should you.
   Clips and presets defined but never used are not an error, so
   material you are about to use can stay.

Then render and check what a parser cannot: `pnpm kvadrat render
song.json song.wav` writes stereo 16-bit PCM at 48000 hertz with a
two-second tail, no options, the same file everywhere. If you cannot
listen, at least confirm the render succeeded, state the song's
length and structure in your report, and say plainly that nobody has
heard it. Do not describe a song as sounding good on the evidence of
a validator.

## Musical tips that survive contact with a chip

- **Arrangement is the dynamics.** Seven chip tracks at once, all
  bright, is a wall. Soda Pop Heart's intro is arp, bass, drums, and
  lead; the chorus adds harmony, keys, pad, and blips. Absent tracks
  in a section are free and are most of what makes a chorus lift.
- **Write the melody as a line, not a scale.** Steps with one leap,
  rests where a singer would breathe, a repeated rhythm with a changed
  ending, and the highest note saved for the chorus. Chip leads have
  no breath and no consonants, so rests and note lengths are the
  phrasing. A melody of unbroken eighths reads as an arpeggio.
- **Chord tones on beats, color between them.** Thirds and sixths in
  the harmony track, a third below the lead, quieter and panned off
  center. Non-chord tones are fine as passing eighths and wrong as
  held half notes.
- **Bass states the harmony.** Roots on beat 1, the fifth or octave
  for motion, eighths in the chorus and space in the verse, and the
  per-beat chords followed exactly. A slash chord in the lane is a
  bass instruction.
- **Arp and pad divide the work.** Written arpeggios in eighths or
  sixteenths through a bell or pluck, chord tones only, one pattern
  shape per section; pads as whole-bar chords under them, low in the
  mix. Two busy tracks in one register is mud at 4-bit volume.
- **Drums mark the form.** Crash on section starts, a fill in the last
  bar, a dropped bar (`"clip": null`) before a chorus, hats denser in
  the chorus than the verse. Overrides exist so this costs three
  patterns, not thirty.
- **Repeat with one thing changed.** Verse 2 with keys added, a final
  chorus with the harmony an octave up or the blips busier, an outro
  that thins to the intro. Reusing clips is the format's strength;
  reusing a whole section unchanged three times is a loop, not a song.
- **Length.** The demos are 60 bars: intro 4, verse 8, pre-chorus or
  interlude 4, chorus 8, and that shape again with a bridge and an
  outro. At 140 BPM in 4/4 a bar is about 1.7 seconds, so 60 bars is
  under two minutes. State the length you intended.
- **Do not imitate.** Write original melodies and arrangements. Common
  pop progressions belong to nobody; a specific artist's song, hook,
  or sound is not yours to copy into a project file, and the repository
  rule is the same for demo content and naming.

## The demo songs as worked examples

Both are ordinary JSON, judged by the same parser as yours, MIT
licensed, in [`demos/`](../demos/README.md). Read one whole before
writing a long song; they are the best evidence of scale, naming, and
mix levels in this format.

**Soda Pop Heart** ([`demos/soda-pop-heart.json`](../demos/soda-pop-heart.json)):
C major, 148 BPM, acoustic kit, swing 8, 60 bars, 34 clips, five
scenes. Seven parts sequenced ten times - intro, verse, pre-chorus,
chorus, interlude, verse-2, chorus-2, bridge, final-chorus, outro -
over `C Am F G` and a chorus of `F G Em Am F G C C`. Factory presets
only. Its chorus part shows the vocabulary in one place: eight tracks
and a crash override at bar 1, with the first return's fill stated as
an instance override in the sequence. Its outro drops the arp for the
last bar with `"clip": null`. The verse arp leaves space where the
chorus arp does not, quoted exactly:

```text
arp-verse:  C5 8n . G5 . E5 . G5 . | A4 8n . E5 . C5 . E5 . | ...
arp-chorus: F4 8n A4 C5 A4 F4 A4 C5 A4 | G4 8n B4 D5 B4 G4 B4 D5 B4 | ...
```

**Square Heart** ([`demos/square-heart.json`](../demos/square-heart.json)):
D major, 138 BPM, electronic kit, swing 0, 60 bars, 27 clips, five
scenes, and two custom presets (`demo-lead`, a 25 percent pulse with a
small pitch scoop and delayed vibrato; `glassy-sequence`, a narrow
pulse decaying to silence in 10 frames, which is why its sixteenth
arpeggios stay clear). Per-beat chords in the chorus, a riser placed
by override on a silent track, and a bass that drives in the chorus
and breathes in the bridge, quoted exactly:

```text
bass-chorus: G1 8n G1 G1 G1 G1 G1 D2 G1 | A1 8n A1 A1 A1 A1 A1 E2 A1 | ...
bass-bridge: B1 4n . 8n B1 F#2 4n B1 8n . | G1 4n . 8n G1 D2 4n G1 8n . | ...
```

Note the bridge bar: `4n`, an eighth rest, an eighth, a quarter, an
eighth, an eighth rest - 2 + 1 + 1 + 2 + 1 + 1 eighths. That is the
counting habit this guide asks for, in a shipped song.

`Neon Commute`, in
`packages/project-format/fixtures/json/valid/neon-commute.json`, is a
format fixture rather than a demo, and
`packages/cli/fixtures/hand-written.json` is a small song with custom
presets only. Both validate through the shipped catalog.

## Common mistakes, in one list

1. A bar that does not add up, usually from an inherited duration
   after a rest or a dotted note. Restate durations at bar starts.
2. `"Am F"` in 4/4. One slot or one per beat: `"Am . F ."`.
3. A `chords` array whose length is not the section's `bars`, or a
   first slot of `"."`.
4. Step strings of 15 or 17 characters, spaces inside them, or a
   2-bar string where one string is one bar.
5. A lane array whose length is not the clip's `bars`.
6. `1n` chords in `3/4` or `6/8`, where a bar is `2n.`.
7. A tie after a rest, at a clip start, or meant to cross a clip
   boundary.
8. Velocity after the duration, or expected to inherit.
9. A note clip on the drum track, a drum clip on a chip track, a
   `preset` on the drum track, or two drum tracks.
10. An override running past the section end, or two overrides
    overlapping on one track. `bar` is 1-based.
11. Identifiers with capitals, underscores, spaces, or a leading
    digit; unknown fields invented from another DAW (`bpm`, `tracks`
    as an object, `notes` as an array, `velocity` as a field,
    `placements`, `ticks`, `automation`, `tempoChanges`).
12. A custom preset shadowing a factory name, `duty` on a triangle,
    an envelope `loopStart` past its values, volume values over 15.
13. Expecting JSON to hold what it cannot: raw placements, off-grid
    notes, per-note pan, automation, tempo or meter changes, lyrics,
    samples. Those are binary project data, later versions, or
    decisions, and json-format.md section 13 lists them.
14. A valid file that is not a song: every track in every section, a
    4-bar melody repeated under an 8-bar progression it does not fit,
    an arpeggio preset of the wrong quality, a pad louder than the
    lead, a solo left on, no chord lane.
15. Claiming more than you checked. Validated is not listened to,
    rendered is not heard, and a headless check is not a browser.

## Before you hand it over

- `pnpm kvadrat validate` passes, and you state the command and its
  result rather than asserting validity.
- `pnpm kvadrat render` writes a WAV, or you state why it could not
  (missing acoustic samples is exit 2 and not the song's fault).
- Title, tempo, meter, key, kit, bar count, and sections are
  stated, with the length they imply; scenes, if any, are named as
  reserved data.
- The chord lane and the parts agree, per-beat chords included.
- No solo left on, no silent track you meant to use, no clip you meant
  to place left unplaced.
- What nobody has heard is said plainly.
