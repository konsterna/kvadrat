# Kvadrat binary project format, version 0.1

Status: specified and implemented 2026-12-20 for M1, as the pure
encoder and decoder in `packages/project-format` (`binary-encode.ts`,
`binary-decode.ts`, `binary-format.ts`, `binary-bytes.ts`,
`binary-errors.ts`), with a golden file in
`packages/project-format/fixtures/binary/`, stored as base64 text
like every binary fixture. The golden file states the retired integer
version 1 header; since ADR 0049 it is kept as the legacy evidence,
and the test suite asserts the reader refuses it by name. The CLI saves and opens one
([cli.md](cli.md)); the editing UI is the M3 slice, and
the format is not frozen by a release until v1.0.0 ships it. Decisions
and reasoning: [ADR 0003](adr/0003-custom-chunked-binary-format.md) for
a custom chunked format at all,
[ADR 0013](adr/0013-binary-layout-versioning-and-strings.md) for the
layout, versioning, and strings below, and
[ADR 0028](adr/0028-sections-are-reusable-parts.md) for
what the arrangement is.

## 1. What this format is, and is not

The `.kvadrat` file is the canonical, exact project: everything the
domain holds, in the order it holds it, with part placements at relative
ticks. JSON is the composition language and may be unable to say a
project; this format has no such case inside its limits, and no
section base clips or overrides anywhere, because those are JSON's
authoring shorthand (ADR 0028); instance overrides are domain data and are stored. It is not an interchange format anyone
else's tool reads, not a container for arbitrary attachments, and not
compressed in 0.1: a large project is mostly ten-byte notes, and
compression would put a decompressor and its limits between a hostile
file and every check below for a saving no one has measured a need for.

Exact means exact, with two statements of its edge:

- The domain bounds every count in a project except the notes and hits
  inside a clip. The format bounds those at 8192 (section 7), so
  encoding a denser clip is an error as data naming the clip, rather
  than a file its own reader would refuse.
- Integer fields are mathematical integers. A negative zero a caller
  managed to state in a pan or a swing is written as zero. Array
  order, unpaired surrogates in text (section 3), and the vibrato
  rate's bits all read back as written.

Writing is deterministic: the same project is the same bytes, and
reading a file and writing it again is the same bytes where the file
stated only known chunks in registry order. There is no timestamp, no
random identifier, no map iteration, and no sorting, because sorting
would be a change to a project whose order the file keeps. An unknown
optional chunk a reader skipped is not written back: this build cannot
state data it does not know, and a shell that edits such a file is
dropping that chunk, which is why optional means safely ignorable
(section 8), not merely unrecognized.

## 2. The file at a glance

A 20-byte header, then chunks, the last of them an empty `TAIL`. All
integers are little-endian. There is no alignment or padding anywhere.

| Offset | Size | Field |
| --- | --- | --- |
| 0 | 8 | Magic: `89 4b 56 44 0d 0a 1a 0a` |
| 8 | 2 | Format version major, u16 (section 8) |
| 10 | 2 | Format version minor, u16 |
| 12 | 4 | Header flags, u32: bit 0 states the version fields are a semver pair; this build writes exactly 1 and refuses any other value |
| 16 | 4 | CRC-32 of the 16 bytes before it |

The magic is PNG's shape for PNG's reasons: `0x89` catches a channel
that strips the high bit, `KVD` names the format in a hex editor, CR LF
and LF catch text-mode newline translation in both directions, and
`0x1a` stops a DOS-era text reader.

Every chunk:

| Offset in chunk | Size | Field |
| --- | --- | --- |
| 0 | 4 | Type: four uppercase ASCII letters or digits |
| 4 | 1 | Flags: bit 0 is critical; every other bit is undefined and refused |
| 5 | 3 | Reserved: zero |
| 8 | 4 | Payload length, u32, the payload alone |
| 12 | length | Payload |
| 12 + length | 4 | CRC-32 of every chunk byte before it: type, flags, reserved, length, and payload |

The CRC is CRC-32/ISO-HDLC, the PNG and zlib CRC: reflected polynomial
`0xedb88320`, initial value and final xor both all ones, check value
`0xcbf43926` for the ASCII string `123456789`. It is implemented in
the package, from the polynomial, with no dependency. Coverage is
whole: the magic is checked first and is inside the header CRC besides, and a chunk CRC covers its header as well as its
payload, so no byte of a file is outside a check except a CRC itself,
whose change is a mismatch. A CRC detects corruption. It is not a
signature, and a correct one is never evidence about who wrote a file
or whether its music is valid.

A writer states the known chunks critical, in registry order
(section 5), `TAIL` last. A reader accepts known chunks in any order
before `TAIL`, exactly once each, all critical, with unknown optional
chunks interleaved anywhere before `TAIL`. Nothing follows `TAIL`.
Chunk order carries no meaning, which is what lets a future writer
interleave a new chunk without an old reader needing to know where.
Unknown chunks may repeat; whether a future type may is its own
registry entry to state.

## 3. Primitives

| Spelling | Meaning |
| --- | --- |
| `u8`, `u16`, `u32` | Unsigned, little-endian |
| `i8`, `i16` | Signed two's complement, little-endian |
| `f64` | IEEE 754 binary64, little-endian, bit-exact |
| `string` | A u32 byte length, then that many WTF-8 bytes; no terminator |
| `option(T)` | `u8` 0 for absent, or 1 and a `T`; any other tag is an error |
| `count` | A u32 list count, always, whatever the list's limit |

Counts, lengths, and ticks are u32 without exception. The longest song
the domain allows, 512 bars of 32/2 at PPQ 480, ends at tick 15728640,
so a tick in a valid project is never near the bound, and one width for
every count is one rule for a reader and for this document. Widths
elsewhere follow the field: a preset slot is a `u8` because 256 slots
are structure, tempo and the vibrato fields are `u16` although their
version 1 bounds fit a byte, because those bounds are musical
decisions that may move, and a duty cycle is a code, never a percent.

Strings are WTF-8: UTF-8, plus a three-byte spelling for an unpaired
surrogate. Well-formed Unicode is ordinary UTF-8 byte for byte, so
ordinary tools read ordinary titles. The extension exists because a
JSON title can state an unpaired surrogate escape, the domain can
therefore hold one, and the canonical file must carry it exactly rather
than as a replacement character. Decoding is strict: overlong forms,
stray or missing continuations, lead bytes UTF-8 never uses, values
past U+10FFFF, and a surrogate pair spelled as two three-byte
sequences are all refused, so one string has exactly one byte spelling.
A NUL in a name is a character like any other. Text limits are the
domain's, counted in Unicode code points, and are judged when the
project is judged, not by the byte length.

A code is a `u8` naming a domain variant from the tables in section 6.
A code no table holds is an error naming the code and the vocabulary,
never a default variant.

## 4. How a reader judges a file

The order is part of the format, because it decides which error a bad
file earns:

1. **Size and magic.** Past the file limit, or not the magic, on the
   length and the first bytes alone.
2. **Header CRC**, before the header is believed, so a flipped version
   byte is corruption and not a file from the future. Then flags and
   the version judgment (section 8): a legacy, incompatible, or
   not-guaranteed file is refused by name before its chunks are
   scanned.
3. **Chunk structure and every CRC**, whole file, before any payload is
   interpreted. A length is judged against the file limit and the bytes
   that remain before it is used for anything, including finding the
   CRC. Unknown optional chunks are skipped by length, CRC checked
   first; an unknown critical chunk, a duplicate, a missing known
   chunk, a nonempty `TAIL`, and bytes after `TAIL` are refusals here.
4. **Fields**, chunk by chunk in registry order whatever order the file
   stated. A known chunk's first payload byte is its payload version;
   a version this build does not know is refused by name, because a
   known chunk's fields are never guessed at. Every count is judged
   against its limit and against the bytes left in its chunk at the
   smallest a stated element can be, before anything is built for it.
   Reads are bounded by the chunk, so a field can never run into the
   next chunk and spell a value out of its header. Each field goes
   through the domain parser that owns its bound. A chunk states its
   fields and nothing else: bytes past the last field are an error.
5. **The project, whole**, through the domain's `createProject`.
   References, overlap, the chord chain, counts the domain owns, and
   text limits are judged there, by the same construction as every
   other project in the program.

One error, not a collected list, unlike JSON. A JSON author corrects
independent fields from independent messages; a binary file past a bad
length, a bad CRC, or a field that does not parse has no trustworthy
offset for a second error to stand on. Errors are data, one variant per
rule, with the chunk, the absolute offset, what was found, and what was
expected; the sentences a shell renders are tested exactly. Nothing is
repaired, padded, trimmed, defaulted, or guessed, and no input throws
or yields a partial project.

## 5. The chunk registry

Version 0.1 knows eight chunks. Every chunk but `TAIL` states a `u8`
payload version, 1, before its fields. A list chunk states a count and
that many elements in project order.

| Type | Contents |
| --- | --- |
| `SONG` | Metadata, tempo, meter, key, swing, drum kit, effects |
| `TRKS` | The eight tracks, in project order |
| `CLPS` | Clips and their notes or hits |
| `SECT` | Section definitions, chord lanes, relative placements |
| `SEQU` | The sequence of section instances |
| `SCEN` | Scenes (reserved in v1: stored and round-tripped, no v1 interface; ADR 0030) |
| `PRST` | The 256 preset slots |
| `TAIL` | Nothing. Empty, critical, last |

New types are registered here in the change that writes them, with
their criticality rule (section 8). A type, once released, is never
reused for other data, and existing bytes are never reinterpreted.

### SONG

`string` title, `option(string)` author, `option(string)` comment,
`u16` tempo in quarter-note BPM, `u8` meter numerator, `u8` meter
denominator, `option(key)`, `u8` swing, `u8` drum kit code, then the
effects: `u8` delay division code, `u8` delay feedback, `u8` delay
level, `u8` reverb size, `u8` reverb level, percents throughout. A key
is a `u8` root pitch class (0 for C) and a `u8` mode code. The master
limiter is always on and has no field.

### TRKS

Each track: `u8` kind (0 chip, 1 drums), `u8` track index, `string` id,
`option(string)` name, then for a chip track a `u8` role code and a
`u8` preset slot, then the mixer: `u8` volume, `i16` pan, `u8` state
code, `u8` delay send, `u8` reverb send. The drum track states no role
and no preset, so a file cannot put one on it. Array order is project
order, which need not be index order; both are kept.

### CLPS

Each clip: `u8` kind (0 note, 1 drum), `string` id, `u8` bars, a count,
then its events in clip order. A note is ten bytes: `u32` start and
`u32` duration in clip-relative ticks, `u8` pitch as a MIDI note number
(C0 is 12), `u8` velocity. A hit is six: `u32` start, `u8` drum sound
code, `u8` velocity. Spelling is a JSON concern; the file keeps the
sounding pitch.

### SECT

Each definition: `string` id, `string` name, `u8` bars,
`option(chord lane)`, then a count and its placements. A lane is
a count of bars, each a count of slots and that many slots. A slot is a
`u8` kind: 0 a chord, 1 a continuation, 2 no chord. A chord is a `u8`
root pitch class, a `u8` quality code, and `option(u8)` slash bass
pitch class. Whether a bar holds one slot or one per beat, and whether
a continuation has anything to continue, are the project's rules.

A placement, inside its definition: `string` id, `u8` track index,
`string` clip id, `u32` tick start relative to the part, `u32` offset
into the clip, `u32` played length. Any tick, trimmed at either end, no
looping inside a placement, closed inside the part (ADR 0028).

### SEQU

Each instance: `string` id, `string` section id, `option(string)`
label, a count of overrides, a count of silenced tracks. An override is
a `u8` track index, a `u8` 1-based bar, and `option(string)` clip id,
absent meaning silence for that bar. A silenced track is a `u8` index.
The format was unfrozen when ADR 0028 replaced `PLAC` with this chunk,
before v1.0.0, so no released file states the old layout.

### SCEN

Each scene: `string` name, a count, then assignments of `u8` track
index and `string` clip id.

### PRST

A count, 256 in a valid project, then each slot: `u8` kind, 0 empty or
1 occupied. A preset is a `string` name, a voice, `option` volume
envelope, `option` pitch envelope, `option` arpeggio, and `option`
vibrato. A voice is a `u8` kind (0 pulse, 1 triangle, 2 noise); a pulse
adds a `u8` duty code and an `option` duty envelope, and there is
nowhere in the file to put a duty on triangle or noise. An envelope is
a count of frames, its frames, and `option(u32)` loop start index:
volume frames are `u8` 4-bit values, pitch frames `i16` cents, duty
frames `u8` duty codes. An arpeggio is a count, `i8` semitone offsets,
and a `u8` frames per step. A vibrato is a `u16` delay in frames, an
`f64` rate in hertz, and a `u16` depth in cents; a NaN or an infinity
rate is refused by the domain parser for the field.

## 6. Codes

Codes are format, not domain. A code, once released, is never reused or
renumbered, and the tables are stated in full in the code rather than
derived from a domain list's order, so reordering a list in the domain
cannot silently rewrite every file.

| Field | Codes |
| --- | --- |
| Chip role | 0 lead, 1 harmony, 2 arp, 3 bass, 4 pad, 5 noise, 6 other |
| Drum kit | 0 acoustic, 1 electronic |
| Key mode | 0 major, 1 minor |
| Chord quality | 0 major, 1 m, 2 maj7, 3 m7, 4 `7`, 5 m7b5, 6 dim, 7 dim7, 8 aug, 9 sus2, 10 sus4, 11 `6`, 12 m6, 13 `9`, 14 m9, 15 maj9, 16 add9, 17 `5`, 18 mMaj7 |
| Drum sound | 0 kick, 1 snare, 2 clap, 3 rim, 4 hat, 5 open-hat, 6 tom-high, 7 tom-mid, 8 tom-low, 9 crash, 10 ride, 11 shaker |
| Duty cycle | 0 = 12.5, 1 = 25, 2 = 50, 3 = 75 percent |
| Delay division | 0 `4n`, 1 `8n`, 2 `8n.`, 3 `16n`, 4 `8t` |
| Mixer state | 0 on, 1 muted, 2 solo |

## 7. Limits

Every limit is judged before allocation: a file on its length, a chunk
length before it locates anything, a string length before its bytes, a
count against its limit and the bytes left in its chunk before a list
is built. A hostile file fails on a number it stated, not after work
proportional to that number.

| Limit | Value | Why |
| --- | --- | --- |
| File | 32 MiB | Coherent with the counts: 256 clips of 8192 ten-byte notes is 20 MiB, and every other chunk at its limit together is well under another MiB, so no project inside the count limits encodes past it |
| Chunk payload | 32 MiB, and the bytes that remain | A length past the file is a limit or truncation, never a read |
| Chunks | 1024, known, unknown, and `TAIL` | A writer states eight; the room is for additive chunks |
| String | 8192 bytes | The longest domain text is a 2000-code-point comment, at most 8000 WTF-8 bytes |
| Notes or hits in a clip | 8192 | 256 notes a bar in a 32-bar clip, far past a chip track's polyphony; the domain sets no count, so the format must |
| Tracks, clips, sections, placements, scenes, preset slots | 8, 256, 64, 4096, 32, 256 | The domain's counts, judged at the count rather than after the list |
| Scene clips, chord bars, chord slots | 8, 64, 32 | One clip per track; a section's bars; the widest meter's beats |
| Envelope frames, arpeggio semitones | 128, 16 | The domain's bounds |

Counts inside a limit can still state an invalid project (255 preset
slots, no sections, a chord bar of three slots in 4/4). Those are the
domain's refusals, by name, in step 5 of section 4. Nothing here is a
measured time or allocation bound: the design judges numbers before
using them, and the tests judge the refusals; see
[verification/binary.md](verification/binary.md) for what that does and does not
establish.

## 8. Versioning and compatibility

The format version is a Semantic Versioning pair, major and minor as
two u16 fields in the header, with header flag bit 0 set to say so.
This build writes and reads **0.1**. The JSON format carries its own
version under the same rules; the two are independent and their
numbers need not match (JSON is 0.2 while this format is 0.1), because
each evolves on its own timeline
([ADR 0049](adr/0049-format-versions-are-semver-pairs.md)).

Compatibility, judged from the header before any chunk is scanned:

- Same major, and the major is 1 or more: **compatible**, whatever the
  minor.
- Different major: **incompatible** — the `version-incompatible`
  error, naming both versions.
- Major 0, different minor: **not guaranteed**. Until 1.0,
  compatibility between minors is not guaranteed, so a 0.x reader
  refuses a different 0.y with the distinct `version-not-guaranteed`
  error, naming both versions. In 0.x the release notes are where a
  change is made knowable; the version number alone does not tell
  compatibility, and that is accepted and intentional
  ([releasing.md](releasing.md)).
- A header whose semver flag is unset states the retired integer
  layout (a format version and a required reader version). That shape
  is retrospectively format 0.0-era and is refused with the
  `version-legacy` error, which names the migration: re-export the
  project from a build that writes 0.1. A flag word with any other bit
  set is `invalid-header-flags`, and an integer pair that is not a
  version at all (zero, or required newer than format) is
  `invalid-version`.

The separate required-reader field is retired: from 1.0 on, the
same-major rule is what lets a newer minor file reach an older reader,
and within a compatible file the mechanisms below — chunk criticality
and per-chunk payload versions — are how a reader judges what it
meets. Criticality: a chunk is critical when the project cannot be
read correctly without it, and optional only when ignoring it, and
dropping it on the next save, leaves the same song. A reader skips an
unknown optional chunk by length and refuses an unknown critical one
by name. The rules for a change:

1. **New data an old reader may safely ignore** goes in a new optional
   chunk type.
2. **New data that changes what the song is** goes in a new critical
   chunk, so a reader that does not know it refuses by name instead of
   playing a different song.
3. **Changed fields in a known chunk** are a new payload version for
   that chunk. Fields are never appended to a payload version a reader
   already knows, because a reader refuses bytes past the last field,
   and that refusal is a feature: it is how a truncated or padded chunk
   is caught.
4. **A new code** in a table of section 6 is refused by a reader that
   does not hold it. A code is never reused.
5. **A raised limit** is a version decision stated in the release
   notes; a file past 32 MiB is refused by the limit before any of
   this.
6. **Existing bytes are never reinterpreted**, a type or code is never
   reused, and a chunk is never removed from what a reader accepts
   without a version decision and a tested migration or an explicit,
   documented rejection.
7. **Golden files for every released version are kept.** Where a
   version is refused rather than migrated, its golden file stays as
   the evidence and its test asserts the refusal by name.

User samples in v2.0.0 are the worked example, and the reason
criticality exists now rather than then. Samples go in new chunks at
format 2.0, so the 0.1 chunks keep their meaning. A project whose kit
references those samples does not sound correctly without them, so
such a file states its sample chunks critical, and any reader that
does not know them — a 2.x reader included — refuses by name instead
of playing a different song with the built-in kit; a 0.1 or 1.x reader
refuses the file earlier, as incompatible, naming both versions.
Optional is for sample data a project genuinely does not need, such as
an unreferenced pool, if v2 chooses to have one. The 32 MiB limit will
not hold embedded audio, so v2 raises it with its version, per rule 5.

## 9. Errors

The variants, in the order a reader meets them: `file-too-large`,
`bad-magic`, `truncated`, `header-crc-mismatch`, `invalid-version`,
`version-legacy`, `version-incompatible`, `version-not-guaranteed`,
`invalid-header-flags`, `limit-exceeded`,
`chunk-crc-mismatch`, `invalid-chunk-type`, `invalid-chunk-flags`,
`too-many-chunks`, `duplicate-chunk`, `unknown-critical-chunk`,
`missing-chunk`, `trailing-bytes`, `unsupported-chunk-version`,
`invalid-string`, `invalid-code`, `invalid-field`,
`chunk-trailing-bytes`, and `invalid-project`. Encoding has one:
`too-many-events`, naming the clip.

Examples of the required standard:

```text
chunk SONG at offset 20 is corrupt: its CRC is 0x00000001, and its bytes give 0x00000002.
this file states format version 1.0, which is not compatible with this build (binary format 0.1): a different major version is a different format. Update Kvadrat, or re-export the project from a build that writes 0.1.
chunk SMPL at offset 90 is critical and this build does not know it, so the project cannot be read without losing music. Update Kvadrat to open it.
the project in the file is not a valid project: placements "p-1" and "p-2" overlap on track 0.
```

A corrupt file is not a file to correct field by field, so the fix a
message offers is the honest one: update Kvadrat, or the file is
truncated or corrupt and another copy is needed. What a shell does with
that (a dialog, an exit code, never a blank page or a lost autosave) is
the shell's slice.

## 10. Deliberately not in 0.1

Compression, embedded samples, attachments, a thumbnail or preview
render, edit history or undo state, timestamps, the writing
application's name or version beyond the format version, checksums
stronger than a CRC, encryption, and streaming or partial reads. The
project is small, the reader is pure bytes in and a project out, and
anything above is a new chunk under section 8 or a recorded decision
against it. Undo history in particular is a session, not a song.
