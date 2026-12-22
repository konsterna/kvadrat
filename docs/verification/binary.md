# Verification — binary

Overview and methods: [verification README](README.md).

## Binary

The encoder and decoder of `docs/binary-format.md`. Randomized checks
use seed `20261220`; the run counts are the ones in the tests. The
generated project is valid by construction in any of the 96 meters, so
round-trip identity is judged against the project itself rather than an
oracle that could share a layout bug, and the layout is judged
separately: published CRC check values, stated header bytes and chunk
order scanned by a reader written from the specification in the test
fixtures, and a golden file. No check asserts a per-input time or
allocation bound.

### B1

A generated project to bytes to a project is the same project, order
included: any meter, a drum track anywhere or none, tracks rotated out of
index order, any-tick notes, hits, and trimmed placements that may cross
sections, unstated, one-slot, and per-beat chord lanes, scenes, every preset
voice with envelopes, arpeggios, and arbitrary vibrato rates, and titles
with astral characters and an unpaired surrogate. The generator is judged in
its own test (meters, drumless projects, occupied slots, chords, scenes,
off-bar and offset placements, vibrato all present above stated floors).
Limits: no clip past four bars, at most four occupied slots, text from
stated titles, and identity is deep equality, which does not distinguish a
negative zero the format states it normalizes

**Method:** Property, 150 runs

**Where:** `packages/project-format/tests/binary-properties.test.ts`

### B2

The same project always serializes to the same bytes, and reading a written
file and writing it again is the same bytes, so one project has one file

**Method:** Property, 60 runs

**Where:** `binary-properties.test.ts`

### B3

Every variant code round-trips, enumerated rather than sampled: all 19 chord
qualities with and without a slash bass, every delay division, kit, key
mode, mixer state, chip role, and duty cycle, with the twelve drum sounds in
the rich fixture. The variant lists are stated in the test, so a format
table that renumbered a code against its own decoder would still have to
agree with a stated project

**Method:** Exhaustive over the stated sets

**Where:** `binary-properties.test.ts`; `binary-fixtures.ts`

### B4

Maximum counts round-trip inside the file limit, together: 256 clips, one
clip of 8192 notes and one of 8192 hits, 64 sections of 512 bars, 4096
placements, 32 scenes, and 256 occupied preset slots. Limit: one project at
the limits in 4/4, not every limit in every meter, and no chunk at its
largest payload with every other chunk at its own

**Method:** Example at the limit

**Where:** `binary-properties.test.ts`

### B5

Arbitrary bytes, magic-prefixed bytes, and valid files whose payload bytes
were changed with CRCs rebuilt (the way a hostile writer reaches the field
parsers, since a plain flip dies at its CRC) never throw and always return
`Either`. Anything accepted revalidates whole through `createProject`, holds
eight tracks and 256 slots, and round-trips; the mutated generator is
judged, some mutations being another valid song. An unknown optional chunk
of any payload is skipped and the project is unchanged. Limits: at most five
changed bytes in one chunk of one fixture, arbitrary bytes to 512, and
`createProject` is the domain judging itself, with round-trip identity
beside it

**Method:** Fuzz, 300 + 300 + 50 runs

**Where:** `binary-properties.test.ts`

### B6

Truncation at every point of a valid file is a clean error, never a project
or a throw

**Method:** Exhaustive over one file

**Where:** `binary-properties.test.ts`

### B7

Single-byte corruption never loads, at every byte of a valid file, under two
corruptions a byte (every bit flipped, and one bit): the magic, the header
CRC, and a CRC over every chunk byte but the CRC itself. Limit, stated
plainly: this is enumerated over one file and two masks, not a proof over
all files; a changed length moves a CRC to bytes that could in principle
give it, and a CRC is corruption detection, never evidence a file is valid
or authentic

**Method:** Exhaustive over one file

**Where:** `binary-properties.test.ts`


The example tests beside the code (`binary-project.test.ts`,
`binary-bytes.test.ts`) carry what generators do not state on purpose:
CRC-32 against published check values and WTF-8 against stated byte
sequences, overlong forms and a surrogate pair spelled twice included;
a fresh empty project, which JSON cannot state; a hand-written JSON
song through binary identically; known chunks in any order; an unknown
optional chunk skipped by length against an unknown critical chunk
refused by name; the semver header judgments of ADR 0049 (0.1 read,
1.0 incompatible, 0.2 not guaranteed, each refused or read by name);
every error variant and its exact sentence; file,
chunk, string, count, and chunk-count limits as unit tests of the
refusal, including a chunk claiming more than a whole file with no
payload behind it; and the integer version 1 golden file (stored as
base64 text), refused as legacy since ADR 0049 and kept as the
evidence of that refusal. The golden file was generated by the encoder
it once judged, which is the honest limit of a first golden file: it
caught every layout change while its version was read, and the layout
itself rests on the stated tests above. There is no migration
proposition: the one older version is refused by documented decision
(ADR 0049), not migrated, and its golden file asserts the refusal.
