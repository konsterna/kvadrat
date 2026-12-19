# Verification — notation and JSON

Overview and methods: [verification README](README.md).

The JSON import parser exists: notation, syntax, structural and semantic
layers, and expansion to placements, and so does the binary encoder and
decoder and JSON export. The notation and JSON checks
below use seed `20261219` and the binary checks `20261220`; the run
counts are the ones in the tests. None of the fuzz checks asserts a
per-input time or allocation bound: completing inside the ordinary suite
is the only timing evidence, and "never throws" says nothing by itself
about accepting exactly the right documents.

## Notation

All in `packages/project-format/tests/notation-properties.test.ts`.

### F1

All 16 notation durations are whole positive ticks. All 96 legal meters
parse from their string, have whole bar ticks, divide exactly into sixteenth
steps of 120 ticks and thirty-second steps of 60, accept a full sixteenth
drum lane, and accept a per-beat chord bar of one chord and continuations

**Method:** Exhaustive

**Where:** `notation-properties.test.ts`, "exhaustive finite checks"

### F2

All 19 version 1 chord qualities parse on each of 11 stated root spellings
(`A` to `G`, `F#`, `Bb`, `Cb`, `B#`), with the stated quality and a root
class of 0 to 11. All 189 pitch spellings (7 letters, natural/sharp/flat,
octaves 0 to 8) either sound inside C0 to B8 or earn exactly
`pitch-out-of-range`. Limit: 11 root spellings are not every spelling, and
slash basses are example-tested, not enumerated here

**Method:** Exhaustive over the stated sets

**Where:** `notation-properties.test.ts`, "exhaustive finite checks"

### F3

Note notation, drum lanes (string and array forms), chord bars, chord
symbols, keys, pitches, and time signatures never throw and always return
`Either`, over arbitrary strings and over strings built from the notation
alphabet, which reach deeper than noise. Anything accepted is checked where
the test states an invariant: notes inside the two-bar 4/4 clip, whole
ticks, pitch and velocity in range; hits inside it, on a 60-tick grid, at a
stated velocity; a chord bar of 1 or 4 slots; a legal meter. Refusals of
notes and lanes carry at least one error. Limits: the fuzzed clip is 4/4
(other meters are F1 and F4), and for chord symbols, keys, and pitches this
check asserts only that an answer comes back

**Method:** Fuzz, 300 runs each of three properties

**Where:** `notation-properties.test.ts`, "fuzzing: arbitrary input never
throws and always returns Either"

### F4

Generated valid notation parses: any eight eighth-note events drawn from six
stated tokens (pitches, a chord, a velocity, a rest) fill a 4/4 bar, every
note 240 ticks on the eighth grid; and in any of the 96 meters a generated
step string of either legal length parses, while one step more than the
sixteenth count never does. Limits: one duration, one meter, and no ties,
dots, triplets, or bar lines in the generated notes, and "one step off" is
the one stated direction, not every illegal length

**Method:** Property, 100 and 50 runs

**Where:** `notation-properties.test.ts`, "generated valid notation"


The notation example tests beside the parsers
(`note-notation.test.ts`, `drum-notation.test.ts`,
`chord-notation.test.ts`, `musical-names.test.ts`, `json-errors.test.ts`)
carry the exact error variants and messages, ties, durations carried
across events, and the boundary cases the generators above do not reach.

## JSON import

### J1

Arbitrary JSON values, arbitrary strings, JSON-shaped strings, arbitrary
bytes, song-shaped documents (a valid song with generated fields written
over it), and the three valid fixtures under up to three mutations each
(deletion, wrong type, huge count, repeated sections, broken reference,
garbled notation, overrides, unknown field, tempo; the mutated songs as both
value and text), never throw and always return `Either`. A refusal carries
at least one renderable error and is never `domain-rejected`, the variant
with which the parser would be reporting its own bug. The mutated generator
is judged: some songs are accepted, so the accepted checks really ran

**Method:** Fuzz, 300 + 300 + 200 + 300 + 120 runs

**Where:** `packages/project-format/tests/json-fuzz.test.ts`

### J2

Anything J1 or J4 accepts revalidates whole through `createProject` and,
independently of the parser, has eight tracks and 256 preset slots, unique
placement ids, every placement positive, inside its clip and the song, and
non-overlapping on its track, and a timeline whose event starts are sorted
and inside the song. Limit: `createProject` is the domain judging itself,
and the independent checks are placement and timeline checks, not the whole
of P1: chord states, section tiling, and exactly which events sound are not
re-derived for imported songs

**Method:** Property, inside J1 and J4

**Where:** `json-fuzz.test.ts`, `judged`

### J3

The hand-written syntax scanner agrees with the engine: a generated JSON
object, stringified, parses to exactly what `JSON.parse` reads. Limits,
stated plainly: one direction only (valid documents the generator can
stringify; no claim that the scanner refuses everything `JSON.parse`
refuses), at most eight keys of at most twelve characters, values to depth
four, and no duplicate keys, byte order marks, or hand-spelled escapes or
numbers, which are example-tested instead

**Method:** Property, 200 runs

**Where:** `json-fuzz.test.ts`; `json-syntax.test.ts` for the examples

### J4

Generated arrangement expansion matches an oracle written bar by bar from
the specification, in a different shape from the span arithmetic: every bar
sounds the base clip at the clip position repetition alone would have
reached (the resume rule), the one-bar fill, or nothing for a `null`
override, with truncation where the clip does not divide the section.
Limits: one section, one track with a base clip, at most one override of one
bar, sections of 1 to 16 bars, clips of 1 to 5, and 4/4 only. Multi-section,
multi-track, multi-override, and odd-meter expansion are example and fixture
tests (7/8 included), not generated

**Method:** Property, 200 runs

**Where:** `json-fuzz.test.ts`, "generated valid arrangements";
`json-song.test.ts`, `json-song-fixtures.test.ts`

### J5

The shared fixtures run against the parser: three valid songs parse to
projects with musical assertions, and nine invalid-schema and seven
invalid-semantic fixtures, each breaking one rule, fail with their exact
expected message. The same fixtures now run against the schema itself (J8),
so this row is the messages, not the agreement

**Method:** Examples

**Where:** `json-song-fixtures.test.ts`,
`packages/project-format/fixtures/json/`

### J6

Determinism, one case: a stated song and the same song with its top-level
keys reversed import to the same project, clips sorted by name and placement
ids `p-1`, `p-2` in expansion order; text and value entry points agree on
one stated song. Not a property over generated songs, and nested key order
is not permuted

**Method:** Example

**Where:** `json-song.test.ts`

### J7

Limits are judged before large data is built, as unit tests of the refusal:
a file over 4 MiB refused before decoding, nesting deeper than 64 levels,
and counts over the track, clip, notation-length, and override limits.
Nothing is timed and no allocation is measured, so "fails fast" is the
design and the error, not a measured bound; a value handed to the value
entry point was already allocated by its caller

**Method:** Examples

**Where:** `json-syntax.test.ts`, `json-song.test.ts`


### J8

The schema itself is a valid draft 2020-12 schema, judged against the
metaschema, and all 19 shared fixtures run through both judges,
directory-driven with the counts asserted so a fixture cannot vanish
quietly: valid fixtures are accepted by both, invalid-schema fixtures are
refused by the schema and by the parser at some layer, and invalid-semantic
fixtures are accepted by the schema and refused semantically. Layer
placement is stated, not smoothed over: `unsupported-version` is the one
invalid-schema fixture the parser refuses semantically, because the schema
can only state a constant where the parser names both versions

**Method:** Examples, executed schema

**Where:** `json-schema.test.ts`

### J9

Single-rule boundary probes agree, layer included: an editor `$schema` hint
accepted, ignored (the same project, not merely an accepted one), and judged
at 512 code points; title, section name, and comment at and past their
limits in astral-plane characters; tempo and swing ends; meter patterns;
unknown fields at the root, on a track, and on a clip; and the two named
layer differences, a newer version and a 33-slot chord bar (past the schema
pattern, a semantic count to the parser), refused by both. The domain counts
a title in code points at the same boundary. These probes are the regression
tests for the drift J8 to J10 found on their first run: the parser refused
`$schema` as an unknown field, and parser and domain both counted string
lengths in UTF-16 code units where JSON Schema counts code points, under a
comment claiming the schema did the same

**Method:** Examples

**Where:** `json-schema.test.ts`, "single-rule probes"

### J10

Over mutated valid songs, (a) everything the schema accepts, the parser
either accepts or refuses with no structural error, and (b) everything the
parser accepts, the schema accepts. A structural refusal is a refusal
carrying at least one structural error. The converse of (a) is deliberately
not claimed: the version gate and the chord-slot count are semantic in the
parser and structural in the schema, so "schema refuses implies the parser
refuses structurally" is false by design, while acceptance agrees. The
generator is judged in the test: both judges accept and refuse, and the
parser refuses at both layers, above stated floors. Limits: one mutation per
document from stated pools around a minimal song, so combinations, large
counts beyond a 33rd scene, deep nesting, and the syntax layer (documents
are already values) are not generated here; J1 fuzzes those against the
parser alone. ajv and the JavaScript regular-expression engine both judges
share are trusted, not verified, and the factory catalog is the test catalog

**Method:** Property, 300 runs, seed `20261219`

**Where:** `json-schema.test.ts`, "mutated songs"

The schema is executed by ajv, adopted 2026-12-20 as a root
development dependency only; no production code imports it, and the
parser's errors stay hand-written (ADR 0012). Justification, as
[AGENTS.md](../../AGENTS.md) requires: ajv 8.20.0 is a draft 2020-12 JSON
Schema validator, which neither the standard library nor fast-check
provides, and hand-writing a second validator to check the first
statement of the contract would share its author's misreading. It is
MIT licensed, the long-established validator in this ecosystem, about
1.0 MB unpacked with four dependencies, pinned exactly like everything
else, and it reaches no static page. It runs strict, with two of ajv's
schema-style checks off for reasons stated in the test: `strictRequired`
and `strictTypes` demand properties and types repeated inside
conditionals and `allOf` refinements that state them once, which is
valid draft 2020-12 and the clearer schema. Nothing is coerced,
defaulted, or removed.

## JSON export

Representability is exact placement equivalence (ADR 0014), and the
equality below is the one `docs/json-format.md` section 11 states:
exact but for placement ids, preset slot numbers, the injected factory
catalog, array order JSON does not state, enharmonic spelling, and chord
continuation spelling. The test states that canonical form itself,
resolving chords per beat independently of the exporter.

### J11

A generated representable project exports to text the public schema accepts
(ajv, as J8 to J10), imports back to the same song in the stated equality,
and exports again to the same text. Songs are stated in JSON terms, because
the representable projects are the image of import in that equality, then
edited out of it where JSON carries no order: placement ids renamed, tracks,
clips, and clip content reversed, a custom preset moved to another slot. The
generator is judged in the test: at least six meters with odd meters in
number, null, clip, and baseless overrides, truncated repetitions, custom
presets, scenes, and per-beat and unstated chords, all above stated floors.
Limits: three tracks, one- and two-bar clips from eighths, ties, and eighth
triplets, sixteenth drum lanes, at most two overrides per track and section
from stated shapes, eight meters rather than 96, and the test catalog rather
than the M2 factory set. Thirty-seconds, dotted values, odd trims, and
limits are J12 examples, not generated

**Method:** Property, 120 runs, seed `20261220`

**Where:** `json-export-properties.test.ts`

### J12

The three valid fixtures round-trip through the schema, the parser, and a
second export with the same text; ties, rests, velocity, chords, triplets,
bar lines, flat-key spelling, drum accents, ghosts, and thirty-second lanes,
canonical chord continuations, empty clips, metadata, custom presets,
scenes, mixer, and effects render exactly; a truncated repetition, a resume
offset, a `null` gap, a baseless override, and a trimmed placement a base
and nulls expand to all fold; and a same-sounding arrangement whose blocks
differ is refused, which is ADR 0014 in one test. Every refusal kind is
stated exactly: no clips, overlap, differing chord notes, duplicate pitch,
nine pitches, an unspellable span, notation past the limit, drum grid,
velocity, and duplicate, a section crossing, a non-bar placement, an
unfoldable combination, override overflow, an empty slot, a shadowed factory
name, custom presets past 192, and a document past 4 MiB, plus several kinds
listed together in one refusal. Limits: one stated case per kind, messages
asserted by kind and by the musical units in them rather than every sentence
exact, and no generated refusal oracle, so a kind the examples do not reach
in combination is not searched for

**Method:** Examples

**Where:** `json-export.test.ts`

### J13

Lossy export changes nothing in a representable project and reports an empty
report; an off-grid note, an overlapping note, an off-grid drum hit between
step velocities, and a nudged placement quantize or drop with the exact
change kinds, and the re-imported song is asserted against the report, value
by value, so the report is what actually changed in that case; an unfoldable
pair drops and an empty preset is replaced by name; no clips is still
refused. Limits: stated cases, not a generated lossy property over arbitrary
projects, a shadowed and an excess preset definition drop reported; the
override-cap and notation-prefix lossy paths are exercised only where J12's
refusals state their exact twins, not asserted as reports

**Method:** Examples

**Where:** `json-export.test.ts`
