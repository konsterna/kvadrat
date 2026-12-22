# Kvadrat JSON composition format, version 0.2

Status: specified 2026-12-19 for M1. The whole-song JSON import parser
exists in `packages/project-format`: the syntax, structural, and semantic
layers of sections 8 and 9, the notation of sections 2, 4, 5, and 6, the
error model of section 10, and the import expansion of section 11, tested
against the shared fixtures and fuzzed ([ADR 0012](adr/0012-hand-written-json-parser.md)).
JSON export exists beside it (folding, refusal, and explicit lossy
export, section 11 and [ADR 0014](adr/0014-json-export-exact-placement-equivalence.md));
the CLI that runs both headlessly exists beside them ([cli.md](cli.md)), shipping the 64 factory presets as its catalog since the M2 first slice. The binary format does ([binary-format.md](binary-format.md)). Import still takes the factory catalog as an
injected argument rather than knowing their names; the shell supplies
the real set. This document and the
[JSON Schema](../packages/project-format/schema/kvadrat-song.schema.json)
define what they must accept and reject. Examples and shared fixtures live in
[packages/project-format/fixtures/json](../packages/project-format/fixtures/json/).
Decision records: [ADR 0010](adr/0010-json-composition-notation.md)
for the notation, and
[ADR 0028](adr/0028-sections-are-reusable-parts.md) for
how this format's arrangement relates to the domain model.

## 1. What this format is, and is not

JSON is the composition language: the format a person or an AI agent
writes a song in, validates headlessly, and corrects from error
messages. Structure is JSON; notes and drums are compact strings,
because one object per note makes a song thousands of lines and costs an
agent accuracy as well as tokens.

JSON is **not** the exact representation of a project, and it is not
the internal model. In the domain, clips have no sound, tracks own
sound, sections are reusable parts holding placements at relative
ticks, and the song is a sequence of instances with exceptions
([ADR 0028](adr/0028-sections-are-reusable-parts.md)). This format
states the same parts and sequence by name; section base clips and
per-bar overrides, section 6 below, are its authoring shorthand for a
part's placements, and they exist nowhere else. The binary `.kvadrat` project is canonical and exact,
and MIDI and data export (v1.1 candidate) are where tick-exact
performance data belongs. JSON therefore has no raw ticks, no
placements, no tick-level fallback objects for micro-edited notes,
and no bar-by-bar timeline dump. A length JSON cannot name, it states
as a fraction of a whole note (section 4): still a musical unit, never
a tick count. Section 11 defines exactly how
import expands the shorthand into placements and what export does
when a project contains something JSON cannot say. Nothing is ever
lost silently.

Musical lint, such as warning that a melody leaves the chord, is
deliberately not part of 0.2 validation.

## 2. Document shape

Required: `format` (`"kvadrat"`), `formatVersion` (`"0.2"`), `title`,
`tempo`, `tracks`, `clips`, `sections`. Everything else has a
documented default. Unknown fields are errors everywhere.

| Field | Type and range | Default |
| --- | --- | --- |
| `formatVersion` | string, `"x.y"` (section 12) | required |
| `title` | string, 1-120 characters | required |
| `author`, `comment` | string, 120 / 2000 characters | absent |
| `tempo` | integer BPM, 40-240, one per song | required |
| `timeSignature` | `"n/d"`, n 1-32, d 2, 4, or 8 | `4/4` |
| `key` | for example `"A minor"`, `"F# major"` | absent |
| `swing` | integer 0-100 | `0` |
| `drumKit` | `acoustic` or `electronic` | `acoustic` |
| `tracks` | 1-8 tracks, drums included | required |
| `presets` | custom presets by name | absent |
| `clips` | 1-256 clips by name | required |
| `sections` | 1-64 sections, at most 512 bars total | required |
| `scenes` | up to 32 scenes, reserved in v1 (kept and round-tripped, no v1 interface; ADR 0030) | absent |
| `effects` | send delay and reverb settings | section 7 |

An optional `$schema` string, at most 512 characters, may point an
editor at the schema. The parser judges its type and length and then
ignores it: which schema an editor fetched is not part of the song.

Every string length in this format counts Unicode code points, as JSON
Schema `minLength` and `maxLength` do: a 120-character title is 120
characters whatever script or symbol they are, and an astral-plane
character is one, not the two UTF-16 code units JavaScript's `.length`
reports. Code points are not grapheme clusters, so a letter and its
combining mark are two. The domain counts its text limits the same way.

Identifiers (track ids, clip names, preset names) match
`[a-z][a-z0-9-]{0,31}`: lowercase, hyphenated, at most 32 characters.

`key` and section `chords` are semantic guidance for people and agents.
They never transpose, generate, or rewrite notes.

### Time signature

There is no fixed list of meters. `timeSignature` is `"<numerator>/<denominator>"` where the denominator is 2, 4, or 8 and the numerator
is free from 1 to 32: `4/4`, `7/8`, `13/8`, `5/4`, `2/2`, `1/4`, and
`32/8` are all legal. The denominator stops at 8 because a beat finer
than an eighth is a subdivision, not a meter, and notation already
says it; 32 is a sanity bound, not a musical one, and a longer bar is
written as several bars. One time signature per song in 0.2.

Everything bar-shaped derives from the meter by formula, never from a
table of known meters. At PPQ 480 (480 ticks per quarter note):

- bar length = `numerator * 1920 / denominator` ticks. Denominators 2,
  4, and 8 all divide 1920, so every legal bar, beat, and legal note
  duration is a whole number of ticks, with no rounding anywhere.
- one beat = the denominator unit = `1920 / denominator` ticks: a half
  note in `2/2`, a quarter in `5/4`, an eighth in `13/8`.
- chord slots per bar = the numerator (section 6).
- drum steps per bar = `numerator * 16 / denominator` sixteenths, or
  twice that in thirty-seconds (section 5).

`tempo` is quarter-note BPM whatever the meter, so `6/8` at 132 does
not silently mean 132 dotted quarters.

### Swing

Swing delays every odd sixteenth note (the second sixteenth of each
eighth). At `swing: 0` it sits straight, halfway through the eighth. At
`swing: 100` it sits on the last eighth-note triplet position, two
thirds through the eighth. Values in between interpolate linearly. In
ticks at PPQ 480, an eighth is 240 ticks and the delay is
`swing / 100 * 40` ticks. Swing applies identically in playback, WAV
export, and every other render; it is never baked into note positions.

## 3. Tracks

A track has `id`, `role`, optional `name`, optional `mixer`, and, on
chip tracks, a required `preset` name. Roles are `lead`, `harmony`,
`arp`, `bass`, `pad`, `noise`, `drums`, and `other`. Only `drums`
changes behavior; the rest are guidance for colors, defaults, and
agents. At most one track is the drum track, and a song may have none.
A preset on the drum track is an error.

The project always has eight tracks; unlisted positions become empty
chip tracks on import. Export omits only trailing tracks import would
recreate exactly as that padding (an unreferenced chip track of role
`other`, no name, preset slot 0, default mixer, the padded id). An empty
interior track is listed, because omitting it would move every later
track's index, and a trailing track with a name, a mixer setting, a
role, or a reference is not padding and is listed.

Mixer fields: `volume` 0-100 (default 80), `pan` -100 to 100 (default
0), `state` `on` / `muted` / `solo` (default `on`), `delaySend` and
`reverbSend` 0-100 (default 0). If any track is `solo`, only solo
tracks sound.

## 4. Note notation

A note clip is `{"bars": 2, "notes": "..."}`. The notation must add up
to exactly `bars` bars. There is no implicit padding and no truncation
inside a clip.

```ebnf
notes      = item , { whitespace , item } ;
item       = barline | event , [ whitespace , duration ] ;
barline    = "|" ;
event      = chord , [ velocity ] | rest | tie ;
chord      = pitch , { "+" , pitch } ;        (* at most 8 pitches *)
pitch      = ("A"|"B"|"C"|"D"|"E"|"F"|"G") , [ "#" | "b" ] , octave ;
octave     = "0"|"1"|"2"|"3"|"4"|"5"|"6"|"7"|"8" ;
velocity   = "!" , integer ;                  (* 1 to 127 *)
rest       = "." ;
tie        = "-" ;
duration   = ("1"|"2"|"4"|"8"|"16"|"32") , "n" , [ "." ]
           | ("2"|"4"|"8"|"16") , "t"
           | integer , "/" , integer , "n" ;  (* fraction of a whole note *)
```

Semantics:

- Pitches are scientific pitch notation, `C4` is middle C. `F#4` and
  `Gb4` are both legal and mean the same pitch; export writes sharps
  except for `Bb`, `Eb`, and `Ab` in flat keys, and sharps when no key
  is stated. `C#` and `F#` stay sharps in a flat key: the rule names
  three flats, not a flat for every black key. A key is a flat key when
  its canonical signature has flats, and export names keys canonically
  (`Db major`, not `C# major`; `F# major` over `Gb major`; `Eb minor`
  over `D# minor`), because the domain keeps only the sounding root.
  Chord roots and slash basses follow the note spelling. There are no
  MIDI numbers in JSON.
- `C4+E4+G4` is a chord: all pitches start together and share one
  duration and velocity. Duplicate pitches in one chord are an error.
  A chip track is not promised unlimited polyphony; the sound engine
  voice limit is an M2 decision, and validation must not reject a chord
  the format allows. The format allows at most 8 pitches.
- Durations: `1n` whole, `2n` half, `4n` quarter, `8n` eighth, `16n`,
  `32n`; a trailing dot is a dotted note (`8n.`); `2t`, `4t`, `8t`,
  `16t` are triplets of that value, so three `8t` events fill one
  quarter. At PPQ 480 every legal duration is a whole number of ticks.
- A length no name covers is a fraction: `7/64n` is seven sixty-fourths
  of a whole note (210 ticks at PPQ 480). The fraction need not be
  reduced (`10/192n` is legal and means the same as `5/96n`), each part
  is at most four digits with no leading zero, and the result must be
  a whole number of ticks within the duration bounds, or the token is
  invalid. Export writes the named spelling when one covers the whole
  length, and otherwise the reduced fraction, so every positive length
  is statable exactly. Fractions exist because generated and
  micro-edited lengths stop short of the grid on purpose (ADR 0048);
  they are musical units, not raw ticks.
- An event without a duration inherits the previous event's duration.
  The first event of a clip defaults to `4n`. Bar lines do not reset
  inheritance.
- `.` is a rest. `-` is a tie: it extends the previous pitched event by
  the tie's own duration, which is inherited like any other duration
  unless written. A tie with no previous pitched event in the clip, or
  directly after a rest, is an error. Ties never cross a clip boundary.
- `|` bar lines are optional. When present, each one must fall exactly
  on a bar boundary, and a final bar line is allowed. A misplaced bar
  line is an error naming the bar and the amount, because a bar line is
  the author stating where a bar ends.
- `!80` sets velocity, 1-127, for that event only. The default velocity
  is 100. Velocity does not inherit.
- `1n` always means a whole note, four quarters, not "one bar". In
  `3/4`, a full bar is `2n.`; in `6/8` it is also `2n.`.

Example, two bars of `4/4`:

```text
A1 8n . A1 8n . C2 8n . E2 8n . | F1 8n . F1 8n . G1 4n -
```

## 5. Drum notation

A drum clip is `{"bars": 1, "steps": {"kick": "x.....x...x....."}}`.
The twelve sounds, identical in both kits, are `kick`, `snare`, `clap`,
`rim`, `hat`, `open-hat`, `tom-high`, `tom-mid`, `tom-low`, `crash`,
`ride`, and `shaker`. An absent sound is silent. Any other sound name
is an error.

Step characters: `x` normal hit, `>` accent, `o` ghost, `.` rest. A
hit character may carry an exact velocity as a suffix, `x!118`: the
suffix is `!` and an integer from 1 to 127, the same spelling a note
event uses. Steps are counted in tokens, not characters, so a suffixed
hit is still one step.

One step string is exactly one bar. Its step count must equal the sixteenth
notes in one bar, `numerator * 16 / denominator`, or twice that for
thirty-second notes. Examples, not a list of allowed meters:

| Time signature | Sixteenths | Thirty-seconds |
| --- | --- | --- |
| `1/8` | 2 | 4 |
| `1/4` | 4 | 8 |
| `3/4`, `6/8` | 12 | 24 |
| `4/4`, `2/2` | 16 | 32 |
| `7/8` | 14 | 28 |
| `13/8` | 26 | 52 |
| `32/8` | 64 | 128 |

The extremes are legal and defined, not promised to be pleasant to
read: `1/8` is a two-step bar, and a very large numerator makes a very
long string. The schema caps a step string at 512 steps, the
thirty-second count of the largest legal bar, `32/2`.

Lanes in one clip may mix the two resolutions. A lane given as one
string repeats every bar of the clip. A lane given as an array has one
string per bar, and the array length must equal the clip's `bars`.
Accent and ghost are velocities, not separate sounds: accent 127,
normal 100, ghost 55. A suffix states any other velocity exactly, and
export writes the plain character at exactly 55, 100, or 127 and the
nearest level's character with a suffix at any other velocity, so no
drum velocity is ever rounded (ADR 0048).

## 6. Sections, repetition, and overrides

A section has `name`, `bars` (1-64), optional `chords`, optional base
`clips`, and optional `overrides`. Each section is a part defined once;
names are unique. The optional `sequence` below says how the parts
play; without it they play once each, in array order, with no gaps.
There is no bar-level timeline in JSON.

Base clips and overrides are how an author states a part without
enumerating bars; they are not what a project stores. In the domain a
section holds placements at ticks relative to itself, closed inside
it. Import expands everything this section defines into those
placements exactly, as section 11 states, so the rules below are also
the definition of that expansion: what repeats, what is cut off, what
resumes where, and what is silent.

- `chords`, when present, has exactly one string per bar, and a chord
  can change on any beat. Each string is space-separated slots:

  ```ebnf
  chord-bar = slot , { whitespace , slot } ;
  slot      = chord-symbol | continuation | no-chord ;
  chord-symbol = root , [ quality ] , [ "/" , root ] ;
  root      = ("A"|"B"|"C"|"D"|"E"|"F"|"G") , [ "#" | "b" ] ;
  quality   = "m" | "maj7" | "m7" | "7" | "m7b5" | "dim" | "dim7"
            | "aug" | "sus2" | "sus4" | "6" | "m6" | "9" | "m9"
            | "maj9" | "add9" | "5" | "mMaj7" ;
  continuation = "." ;
  no-chord  = "N.C." ;
  ```

  One slot covers the whole bar: `"Am7"`, `"Bbmaj7"`, `"F#m7b5"`,
  `"C/E"`. Otherwise the number of slots must equal the number of beats
  in the bar, where a beat is the denominator unit of the time
  signature and the count is its numerator. Examples: 4 quarter-note
  slots in `4/4`, 3 in `3/4`, 5 in `5/4`, 6 eighth-note slots in `6/8`,
  13 in `13/8`, 2 half-note slots in `2/2`, and 1 in `1/4`, where the
  one-slot and per-beat spellings are the same string.

  Compound and odd meters deliberately use the denominator unit, not
  the felt beat, so in `6/8` a change can be placed on any eighth, not
  only on the two dotted-quarter beats. There is no other slot count:
  `"Am F"` in `4/4` is an error, not half a bar each, because one
  spelling per rhythm is what makes the strings unambiguous to read
  and to diff. Write `"Am . F ."`.

  `.` means the previous chord continues through that slot, so
  `"Am . F ."` in `4/4` is Am on beats 1-2 and F on beats 3-4. A
  one-slot `"."` carries the previous chord through the whole bar.
  `N.C.` means no chord (a drum break, an unaccompanied riff); it is a
  state like any chord, so `.` after it continues having no chord.

  Continuation runs across bars inside a part, never across parts: a
  part is self-contained, so its first stated slot must be a real
  chord or `N.C.`, never `.`. A reusable part must mean the same music
  wherever it is sequenced, so it cannot borrow its predecessor's
  chord.
- `clips` maps track id to clip name. A track that is absent is silent
  in that section. A base clip repeats from the section start. If the
  clip length does not divide the section evenly, the last repetition
  is cut off at the section end. That is defined behavior, not an
  error, so a 2-bar bass clip in a 7-bar section means what it sounds
  like.
- An override is `{"bar": 8, "track": "drums", "clip": "drums-fill"}`.
  `bar` is 1-based within the section. The named clip replaces whatever
  the base clip would have played, starting at that bar, for the clip's
  own length; the base clip then resumes at the position it would have
  reached without the override, not from its start. `"clip": null`
  silences exactly one bar. An override must fit entirely inside the
  section, and overrides on one track in one section must not overlap.
  An override may target a track with no base clip.

The `sequence` is the song: 1 to 512 instances, at most 512 bars in
total. An entry is a section name, or an object stating exceptions:

```json
"sequence": [
  "intro",
  "chorus",
  { "section": "chorus", "name": "chorus-2",
    "overrides": [{ "bar": 8, "track": "drums", "clip": "drums-fill" }] },
  { "section": "chorus", "name": "dropped",
    "silencedTracks": ["drums", "arp"] }
]
```

`name` labels that appearance. An instance override follows the
override rules above against the part: a clip in full or `null` for one
silent bar, fitting inside the part, never overlapping another
override on the track, and never naming a silenced track. The part's
material is cut out of the override's bars and resumes at the position
it would have reached. `silencedTracks` drops whole voices for that
appearance, the dropped chorus. There are no copies: editing a section
changes every instance, and there is no per-instance chord override, so
a final chorus that reharmonizes its last bar is its own part. An
unused section is allowed.

Scenes are `{"name": "chorus", "clips": {...}}` over the same clips and
tracks, at most one clip per track. Scenes are the same in JSON and
in the domain, and they never affect the arrangement.

## 7. Presets and effects

A song is writable with factory preset names alone. The factory name
list is the 64 factory presets of the M2 first slice
([factory-presets.md](factory-presets.md): slots 0 to 63, a draft for
audition whose names and slot order are meant to last and whose numbers
may move before v1.0.0). The names used by the examples in this
repository (`square-lead`, `pulse-arp`, `soft-pad`, `triangle-bass`)
exist in that list, at slots 0, 12, 32, and 22, so the examples did
not change and every one of them now validates through the CLI.
Referencing a name that is neither factory nor defined in `presets` is
a semantic error that lists the closest known names. The catalog
remains an injected argument to import: this format does not know the
names, and a shell that supplies another catalog gets that catalog's
names.

A custom preset defines `waveform` (`pulse`, `triangle`, `noise`) and,
optionally:

- `duty`: 12.5, 25, 50, or 75. Pulse only, default 50.
- `volumeEnvelope`, `pitchEnvelope`, `dutyEnvelope` (pulse only): a
  `values` array plus optional `loopStart`. One value per frame, a
  frame being 1/60 second independent of tempo, at most 128 frames.
  Volume values are 4-bit, 0-15. Pitch values are cents, -2400 to 2400.
  Duty values are the four duty cycles. Without `loopStart` the last
  value holds while the note is held; with it, playback returns to that
  index after the last value.
- `arpeggio`: `semitones` (2-16 offsets, -24 to 24, cycled while held)
  and `framesPerStep` (default 2).
- `vibrato`: `delayFrames` (default 12), `rateHz` (default 5.5),
  `depthCents` (default 35).

A custom name must not shadow a factory name. Custom presets occupy
project preset slots beyond the factory set; slot numbers are a project
detail and never appear in JSON. How the DSP interpolates between
envelope frames, the voice limit, and noise pitch behavior are
sound-engine decisions, not file format, and must not change what a
valid 0.2 document is. The M2 first slice decided them in the
core (no invented envelope interpolation, no offline voice limit,
noise clocked from the note; [specification.md](specification.md)
section 4 and ADR 0015); a per-preset noise mode is not in 0.2
and would be a format version decision.

Effects: `delay` takes `division` (`4n`, `8n`, `8n.`, `16n`, `8t`;
default `8n.`), `feedback` (default 35), `level` (default 50).
`reverb` takes `size` and `level` (default 50). The master limiter is
always on and has no field in 0.2.

## 8. Validation layers

Validation has three layers, and error messages say which layer failed.

1. **JSON syntax.** The file must be one JSON object, UTF-8, at most
   4 MiB. Duplicate object keys are an error, not last-one-wins. Nesting
   is bounded at 64 levels, far above anything the schema can say, so a
   hostile file of brackets fails fast; a UTF-8 byte order mark is
   accepted and dropped.
2. **JSON Schema** (structural). Types, required fields, unknown
   fields, enums, numeric ranges, identifier and chord patterns, and
   notation token syntax. The note-string regular expression enforces
   token syntax only. It cannot do bar arithmetic and does not pretend
   to: a string can match the pattern and still be a bar too long.
3. **Semantic rules** (the parser). Enumerated in section 9. This is
   the layer that knows the time signature, the track list, and what a
   bar adds up to.

A schema that accepts what the parser rejects structurally, or the
reverse, is a bug. The schema is executed in CI (ajv, development-only)
against every shared fixture, single-rule boundary probes, and mutated
songs: everything the schema accepts, the parser accepts or refuses
for a whole-song reason, and everything the parser accepts, the schema
accepts. Two layer placements differ by design and acceptance still
agrees: the formatVersion pattern against the parser's semantic gate, and a
chord bar past the pattern's 32 slots against its semantic slot count.
See [verification/json.md](verification/json.md), J8 to J10.

## 9. Semantic rules

The parser rejects, with a specific error for each:

1. A `formatVersion` that is not an `x.y` string (invalid), that
   states a different major version (incompatible), or that states a
   different minor under major 0 (not guaranteed — section 12), as
   three distinct errors; and a document carrying the retired integer
   `version` field instead, refused as the legacy 0.1 shape with the
   migration named.
2. Duplicate track ids; more than one drum track.
3. A preset reference that is neither factory nor custom; a custom
   preset shadowing a factory name; an envelope `loopStart` at or past
   the end of its values.
4. Note notation whose total is not exactly the clip's bars; a bar line
   off a bar boundary; a tie with no previous pitched event or after a
   rest; duplicate pitches in one chord; a pitch outside `C0` to `B8`
   after accidentals are applied.
5. A drum step string whose length is neither the sixteenth nor the
   thirty-second count for the time signature; a lane array whose
   length is not the clip's bars.
6. A `chords` array whose length is not the section's bars; a chord
   bar whose slot count is neither 1 nor the time signature numerator;
   a `.` slot with no previous chord, meaning the first chord slot of
   the song or the first stated chords after a section that omitted
   `chords` (section 6).
7. A clip assignment or override naming an unknown track or clip; a
   note clip on the drum track; a drum clip on a chip track.
8. An override starting outside its section, running past the section
   end, or overlapping another override on the same track.
9. Total song length over 512 bars; counts over the limits in the
   schema; a scene naming an unknown track or clip, or the wrong clip
   kind for a track.
10. Clips and presets that are defined but never used are **not** an
    error. They are material an agent may be about to use, and export
    keeps them.

Independent errors are collected and reported together where that helps
the author. Validation never continues past a structural failure that
makes later errors meaningless, and never repairs, pads, truncates, or
guesses.

## 10. Error messages

Error messages are user interface, and for an agent they are the whole
correction loop. Every error states:

- the path, in the author's own names: `clips.bass-a`, `sections[2]
  ("chorus").overrides[0]`, `tracks[3] ("drums")`;
- what was found and what was expected, in musical units first;
- the size of the difference where there is one;
- how to fix it, where one fix is obvious.

Examples of the required standard:

```text
clips.bass-a: bar 2 is an eighth note too long (9 eighth notes in 4/4).
  Remove an eighth note, or change "bars" if the clip should be longer.
clips.drums-a.steps.hat: 15 steps, expected 16 (sixteenths) or 32
  (thirty-seconds) in 4/4.
sections[2] ("chorus").clips.lead: unknown clip "lead-chours".
  Closest known clip: "lead-chorus".
sections[1] ("verse").overrides[0]: bar 8 plus the 2 bars of
  "drums-fill" runs past the end of the 8-bar section.
tracks[4] ("drums"): "melody" is a note clip; the drum track takes
  drum clips (clips with "steps").
sections[0] ("intro").chords[1]: "Am F" has 2 slots; a bar in 4/4 has
  1 slot (whole bar) or 4 slots (one per beat). For Am then F halfway,
  write "Am . F .".
sections[0] ("intro").chords[0]: "." continues the previous chord, but
  this is the first chord of the song. State a chord, or "N.C." for
  no chord.
```

Raw ticks may appear in parentheses as a secondary detail, never as the
only explanation. Error variants and messages are tested exactly.

## 11. Import expansion, export, and unrepresentable data

The arrangement crosses this format's boundary by translation, in
both directions. In the domain a part holds placements: each one names
a track and a clip, starts at a tick relative to the part, begins
`offset` ticks into the clip, and plays `length` ticks, with
`offset + length` at most the clip length. There is no looping inside
a placement, placements on one track never overlap (touching is
allowed), and every placement is closed inside its part. The sequence
of instances is stated in both models. See
[ADR 0028](adr/0028-sections-are-reusable-parts.md).
Import and export both exist and implement this section.

### Import expands, exactly

Import turns section 6 into placements and loses nothing JSON said.
For each section and track:

- A base clip becomes one placement per repetition, starting at the
  section start. Repetition is never one looping placement.
- A last repetition cut off at the section end becomes a placement
  whose `length` is the part that fits. A 2-bar bass clip in a 7-bar
  section is three full placements and one 1-bar placement.
- An override clip becomes a placement of that clip, in full, at the
  override's bar. The base clip's placements are split around it:
  what would have sounded before the override keeps its start and
  is trimmed through `length`, and what resumes after it starts at
  the override's end with the `offset` of the position the base clip
  would have reached without the override. A resumed placement runs
  only to the end of that repetition; the next repetition is its own
  placement, as above.
- A `null` override becomes a gap: no placement for that bar, with
  the base clip split and resumed around it exactly as for an
  override clip.
- A track with no base clip gets placements only from its overrides.
  A silent track gets none.

Placement, definition, and instance ids are assigned on import. They
are a project detail, like preset slot numbers, and never appear in
JSON. Parts, the sequence, and the chord lanes carry over as stated,
stated chords resolved to one slot per beat; scenes carry over
unchanged.

The timeline rules that make expansion mean what section 6 says are
the domain's, in playback and in every export: a note or drum hit
sounds if and only if its clip-relative start lies in the half-open
window `[offset, offset + length)`; a sounding note is truncated at
the placement end; a drum hit inside the window rings out past it; a
note starting before `offset` is silent, even if it would have
sustained into the window. So a base clip resumed mid-clip does not
resurrect a note that began under the fill.

### Export folds, or refuses

The binary project can hold things JSON cannot say: a note nudged off
the grid in the piano roll, notes overlapping where notation states one
event at a time, a drum hit off the thirty-second grid, a placement starting off a bar line (crossing a section boundary is
unstatable in the domain now), duplicate section names JSON cannot
reference, a trim that no base clip and override spelling expands to,
more overrides, custom presets, or notation than the schema states, an
empty or factory-shadowed preset, no clips at all, and a document past
the file limit. Three things an earlier draft feared cannot arise in
0.2: the domain chord lane is already one slot per beat, its
mixer and preset values are already JSON's steps (integer percents, the
four duty cycles), and since ADR 0048 every note length and drum
velocity is statable exactly (fraction durations, velocity suffixes),
so none of those is a refusal either.

**Representability is exact placement equivalence, not same sound**
([ADR 0014](adr/0014-json-export-exact-placement-equivalence.md)). An
arrangement is representable when every part can be stated in section 6
terms, a base clip or none plus non-overlapping overrides per part and
track, with the sequence stated as labels, overrides, and silences
(an identity sequence omitted), so export never makes a copy to say a
return,
so that importing the exported song gives the same blocks back: clip,
track, start, offset, and length, truncated repetitions and resume
offsets included. A silent clip trimmed to half a bar sounds like
nothing placed and is still refused, because it is not the arrangement
JSON would expand to. Export searches that spelling (fewest overrides,
then the most bars carried by the base, then name order); it does not
rewrite the project into a similar one and call that exact.

The round-trip proposition, precisely: for a representable project,
importing its default export gives the same song in this sense and no
stronger. Exact: metadata, tempo, meter, key, swing, kit, track indexes,
ids, names, roles, and mixer, every clip including unused ones and its
content, parts with the chord resolved on every beat, their placements, the
sequence with labels, overrides, and silences,
scenes, custom preset definitions including unused ones, and effects.
Not carried, because JSON has no words for them: placement, definition, and instance ids (import
assigns them in order), preset slot numbers (a track names a
preset, and custom presets return in sorted slots beyond the factory
set), the injected factory catalog itself (the environment, not project
content; a track naming a factory preset is exact), array order JSON
does not state (clips by name, tracks by index, clip content sorted),
enharmonic spelling (the sounding pitch is exact; section 4 states the
canonical name), and chord continuation spelling (a restated chord may
return as `.`). A second export of the re-imported song is the same
text.

Note notation is representable exactly where the notation can say it:
events one at a time, a chord of at most eight distinct pitches sharing
one duration and velocity, and every note and gap a sum of legal
durations, ties and repeated rests included, within the schema's
notation limit. A single span is always spellable: a named
decomposition where one exists whole, and otherwise one fraction
duration (section 4), never a named head tied to a fraction tail. Bar lines are written where an event falls on a bar
boundary, and a segment splits at bar lines only where every piece is
still spellable. Drum lanes are sixteenths unless a hit needs
thirty-seconds, one string where every bar repeats, and an empty drum
clip is one silent lane.

The rule is **refuse by default, lose only on request**:

- Default JSON export succeeds only if the project is exactly
  representable, arrangement included. Otherwise it fails, writes
  no file, and lists every unrepresentable item in the same message
  standard as section 10, so the user knows what the binary holds
  that JSON does not.
- An explicit lossy export (a named option in the app and CLI, never
  the default and never implied by a file extension) reports every
  change it made, as part of the result, not a log line that can be
  missed. A spellable clip is untouched, triplets included. Otherwise
  notes and hits quantize to the thirty-second grid (nearest, ties up;
  a chord takes its longest length and its lowest pitch's velocity;
  velocities themselves are never lossy, because 0.2 states any of
  them exactly), duplicates, pitches past eight, and
  overlapping groups drop, and notation past the limit drops groups
  from the end. Placements quantize to whole bars inside the section
  their start is in, a placement overlapping a kept one drops, a section
  and track that still does not fold keeps its full-clip placements as
  overrides and drops the trimmed rest, and a section past the override
  limit drops its highest tracks' placements until it fits. A shadowed
  preset definition gives way to the factory preset of its name, custom
  presets past the limit drop unused first, and a listed track with an
  empty slot names a preset that exists; no name is invented. What loss
  cannot repair is still refused: no clips, no preset anywhere to name,
  and a document past the file limit.
- Import is the reverse promise: a valid JSON song imports to a project
  that default export writes back as an equivalent song, and
  JSON to binary to JSON is stable. Expansion followed by folding is
  where that promise is kept or broken, so property tests own it,
  truncated repetitions, resume offsets, and `null` gaps included.

Export is deterministic and diff-friendly: fixed field order, clips and
presets sorted by name, two-space indentation, one clip's notation on
one line, no timestamps or generated ids. A bar under one chord exports
as one slot, and as `"."` when that chord already continues from the
previous bar; any other bar exports with every beat slot spelled out,
using `.` for beats where the chord does not change.

## 12. Versioning

The format version is a Semantic Versioning pair stated as the string
`formatVersion`: `"x.y"`, major and minor, no leading zeros. This
build writes and reads **0.2**. The binary format carries its own
version under the same rules; the two are independent and their
numbers need not match (the binary format is 0.1 while this format is
0.2), because each evolves on its own timeline ([ADR 0049](adr/0049-format-versions-are-semver-pairs.md)).

Compatibility, judged by the reader before anything else in the
document:

- Same major, and the major is 1 or more: **compatible**, whatever the
  minor. A 1.x reader reads any 1.y document.
- Different major: **incompatible**. The reader refuses with the
  `json-format-version-incompatible` error, naming both versions.
- Major 0, different minor: **not guaranteed**. Until 1.0,
  compatibility between minors is not guaranteed — a 0.x reader
  refuses a different 0.y with the distinct
  `json-format-version-not-guaranteed` error, naming both versions.
  That is a statement about the guarantee, not a claim that the other
  minor is known to break: in 0.x the release notes are where a change
  is made knowable, and the version number alone does not tell
  compatibility. That situation is accepted and intentional
  ([releasing.md](releasing.md)).
- A `formatVersion` that is not an `x.y` string is **invalid**, its
  own error.

Existing fields and notation are never reinterpreted. Golden fixtures
for every released version are kept and never deleted.

### Migration from the integer version (format 0.1)

Documents written before this section existed carry an integer
`version` field; retrospectively that shape is format **0.1**. This
build refuses such a document with the `json-format-version-legacy`
error, which names the migration: open the song in a build that writes
0.2 (any current build) and save or export it again. There is no
automatic migration, because 0.1 predates the guarantee above and a
silent rewrite would pretend otherwise.

## 13. Deliberately not in 0.2

Tempo and time-signature changes, automation, per-note pan or preset,
strum and humanization, lyrics, vocal or audio tracks, user samples
(v2.0.0, by a recorded migration), plug-in state, and musical lint.
Absence here is a decision, not an oversight; adding any of it follows
section 12.
