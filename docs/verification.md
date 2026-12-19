# Kvadrat — verification

What this project claims is true, how each claim is checked, where the
check lives, and what none of it establishes. This is the proposition
list: a change that adds behavior, a format, or an invariant extends
this file in the same pull request, with the new propositions and
their method, or says plainly why there are none. A proposition
without a check is a hope, and a check nobody listed is one a refactor
can delete without anyone noticing what was lost.

## The stance: lightweight, and honest about it

Kvadrat is a TypeScript instrument, not a theorem. There is no proof
assistant here (no Lean, no Coq, no extracted model of the domain),
because the cost of keeping a second, formal copy of a model that is
still moving would be paid in the model not moving, and the proof
would still stop at the boundary where TypeScript, JSON, bytes, Web
Audio, and a browser begin. What is used instead, in order of strength
for the claim each one fits:

1. **Types**, where a state can be made unrepresentable. The cheapest
   proof there is, checked on every compile.
2. **Exhaustive enumeration**, where the domain is finite and small.
   96 meters, 16 durations, 19 chord qualities: sampling those is a
   weaker statement than the one available.
3. **Property tests** (fast-check), where the space is large but the
   sentence is clear: a generated project, acceptance judged against
   an oracle written from the specification.
4. **Fuzzing**, where the input is untrusted: arbitrary strings and
   bytes never throw, never hang, and return errors as data.
5. **Stateful sequence testing**, where the risk is not one edit but
   the fortieth: random command sequences interpreted against the
   project they actually meet.
6. **Example tests**, for the boundary tick, the exact error variant,
   and the message an agent must correct a file from. They live beside
   the code and are not relisted here one by one.

Model checking (TLA+) is a candidate at exactly one place, the M4 loop
scheduler, for reasons stated below. Mutation testing is a candidate
as a periodic audit of the tests themselves. Neither exists yet, and
this file never describes either as existing.

## What each method does not establish

- **Types prove only what they encode.** A `Tick` is a non-negative
  safe integer; it is not inside any song. A branded primitive cannot
  be written as a literal, but a value whose bound lives in a parser
  rather than its type can: `TimeSignature.numerator` is a bare number
  and envelope frames are bare numbers, which is how the two
  regressions below (R1, R2) were possible at all. Types also say
  nothing about values that arrive as JSON or bytes until a parser has
  judged them, and nothing about runtime behavior TypeScript erases.
- **Exhaustive checks are proofs over the domain they enumerate, and
  over nothing wider.** Every meter has whole bar ticks; that is not a
  claim about every song in one. Every integer around a bound parses
  correctly; `2 ** 60` and `NaN` needed their own sentences.
- **Property tests search for counterexamples. They are not proofs.**
  Passing is evidence over the generated space at the stated seed and
  run count. The generator is part of the proposition: a generator
  that never crosses a bar line, never states a continuation, or
  mostly produces rejections verifies correspondingly less, so the
  generators in the tests say what they can and cannot produce, and
  the stateful test judges its own generator (every command kind
  attempted, acceptance the common case) rather than assuming it.
- **An oracle can share the bug.** Oracles here are written from the
  specification in a different shape from the code (pairwise where the
  domain sorts and judges neighbors, counting where it resolves), which
  lowers that risk without removing it. Where the domain judges itself
  (revalidation through `createProject`), the test says so and states
  the independent check beside it.
- **Fuzzing finds crashes and hangs, not wrong answers.** "Never
  throws and returns `Either`" is compatible with accepting something
  it should refuse; the acceptance oracles and generated-valid-input
  properties are what speak to that, and only over their generators.
- **Stateful testing explores sequences, it does not cover them.** The
  command space is astronomically larger than any run count, the
  interpreter biases toward edits a screen makes, and a defect that
  needs one specific long sequence can survive it indefinitely.
- **Coverage is a floor, not evidence.** A line executed by a test that
  asserts nothing about it is covered and unverified.
- **Nothing here verifies sound, timing in a browser, latency,
  dropouts, accessibility, performance, or that the instrument is any
  good.** Those are measured and listened to, per
  [AGENTS.md](../AGENTS.md), and reported as what they are.

## Conventions

- Every property states a seed and a bounded run count
  (`propertyRuns(seed, numRuns)` in
  `packages/domain/tests/verification-support.ts`), so CI is
  reproducible and a failure replays exactly. Raising a count is a
  deliberate change with a runtime cost stated, not a default. The
  properties that predate this file still use fast-check defaults;
  bringing them under the same convention when they are next touched
  is welcome, and not worth a change of its own.
- A counterexample becomes a regression test with the value in it, in
  the same change as the fix. A proposition is never weakened to make
  it pass without stating, in the test and here, why the proposition
  was wrong rather than the code.
- Verification tests run in the ordinary suite, in CI, on every pull
  request. Anything too slow for that (mutation testing, a long fuzz
  campaign) is scheduled and named as such, never quietly dropped.
- Fuzz, property, and stateful tests carry an explicit 30-second
  timeout each, and no other test does. Run counts did not change when
  the timeouts landed: the headroom is for a small parallel runner, not
  for more runs, and a timeout is not timing evidence for any
  proposition. Two exhaustive binary examples (B4 maximum counts and B7
  single-byte corruption) already carried 30 seconds and keep it.
- No new dependency for verification without the usual justification.
  fast-check covers properties, fuzz-shaped generators, and sequences;
  ajv, development-only, executes the public schema (J8 to J10, with
  its justification there).

## Types

| Id | Proposition | Method | Where |
| --- | --- | --- | --- |
| T1 | Ticks, durations, tempo, swing, velocity, percent, pan, bar counts and numbers, preset slots, pitches, identifiers, and track indexes are brands, constructed only through parsers or predicates; a zero duration and a negative tick are unrepresentable | Types | `packages/domain/src/primitives.ts`, `track-index.ts` |
| T2 | Mutually exclusive states are unions: a clip is notes or drums, the drum track has no preset or chip role to get wrong, a duty envelope exists only on a pulse voice, a chord slot is a chord, a continuation, or no chord, a preset slot is empty or occupied, absence is `Option`, expected failure is an error union in `Either` | Types | `project.ts`, `preset.ts`, `music.ts`, `errors.ts` |
| T3 | Every union is matched exhaustively with no `default` to swallow a new variant; adding a command or error variant is a compile error at every unhandled site | Types, lint | `commands.ts`, `timeline.ts`, `eslint.config.mjs` |
| T4 | A `Project` is branded and constructible only through `createProject` or `createEmptyProject`, so code holding one never re-checks its invariants | Types | `project.ts` |
| T5 | The verification tests themselves cannot fall behind the model: a new chord quality or command kind breaks compilation in the exhaustive and stateful tests until they cover it | Types | `verification-exhaustive.test.ts`, `verification-stateful.test.ts` |

Known limit, stated rather than hidden: a meter's numerator and the
numbers inside envelopes, arpeggios, and vibrato are not brands, so
their bounds are enforced by their parsers and again at the project
boundary (R1, R2), not by the compiler. String lengths, counts, and
every cross-reference are runtime invariants of `createProject` for
the same reason: they are facts about a whole project, not a value.

## Exhaustive: the finite domain

All in `packages/domain/tests/verification-exhaustive.test.ts`. The
duration spellings and drum step counts are the JSON format's
vocabulary; their grammar is verified in `packages/project-format`,
and what is checked here is what the domain owns, that PPQ 480 and the
bar formula make every one of them whole ticks.

| Id | Proposition | Method |
| --- | --- | --- |
| E1 | A numerator and denominator parse exactly when the meter is legal (1 to 32 over 2, 4, or 8); all 96 meters have whole beat and bar ticks, bars add up to 512 with no tick lost, every bar divides into whole sixteenth and thirty-second drum steps within the schema's 512-step cap, and a chord bar is accepted at one slot or one per beat and at no other count from 0 to 34, in every meter | Exhaustive |
| E2 | All 16 durations (plain, dotted, triplet) are whole positive ticks derived from PPQ with no rounding, and every delay division is one of them | Exhaustive |
| E3 | Every chord quality on every root, with and without a slash bass, and every key (12 roots, both modes), is accepted | Exhaustive |
| E4 | The pitch class of every pitch from C0 to B8, octaves agreeing | Exhaustive |
| E5 | Swing 0 to 100 delays the odd sixteenth monotonically from straight to the last triplet position and never reorders an eighth; four duty cycles and nothing between them; all 12 drum sounds in one clip | Exhaustive |
| E6 | Every integer primitive accepts exactly its range, judged at every integer around every bound, never rounds a fraction, and refuses `NaN`, infinities, and integers past the safe range; ticks and durations are bounded by the safe integers; eight track indexes | Exhaustive |
| E7 | Envelope lengths 0 to 129: 1 to 128 frames accepted, a loop start inside accepted and at, past, below, or between frames refused | Exhaustive |
| E8 | The longest song, 512 bars, in the longest and shortest meters, and 513 refused by name | Exhaustive at the limit |

## Properties: projects, acceptance, arithmetic

In `packages/domain/tests/verification-properties.test.ts`, with the
propositions themselves stated once in `verification-support.ts` so
the property, exhaustive, and stateful tests judge a project by the
same sentences.

| Id | Proposition | Method |
| --- | --- | --- |
| P1 | A generated project in any of the 96 meters (sections stated and unstated, chord chains across boundaries, note and drum clips with arbitrary content, trimmed placements, a scene) has a timeline sorted by start, track, then clip; every note ends by the song end and inside a placement of its own clip on its own track; every hit starts inside one; exactly the events the placement windows state sound; placements are unique, inside their clip and the song, and pairwise non-overlapping per track; sections tile the song with no gap; one chord state per beat, on the beat, unstated exactly where no chords are stated; the project revalidates; resolution is deterministic. Limit: this generator places blocks in bar cells, so a block never crosses a bar here; P2 and S1 generate those | Property, 150 runs |
| P2 | Placements are accepted **exactly when** the specification allows them: unique ids, references resolving to the right clip kind, window inside the clip, span inside the song, no overlap on a track, judged against an oracle over duplicates, missing and wrong-kind clips, arbitrary ticks, offsets, and lengths in musical meters. The same data earns the same answer, error included | Property, 300 runs |
| P3 | A chord continuation is accepted exactly when a state is carried into it, over generated section chains in any meter, with `chord-chain-broken` as the only refusal | Property, 200 runs |
| P4 | A note is accepted exactly when it ends by its clip end, a drum hit exactly when it starts inside, with the exact error variant | Property, 200 runs |
| P5 | A scene is accepted exactly when it holds at most one clip per track, of the right kind, that exists | Property, 200 runs |
| P6 | Duration addition is exact, order-independent, and monotonic; it saturates at the last safe tick rather than losing whole ticks; bars add additively in every meter, and `barsToTicks` is total for any stated count, `NaN` and infinities included, always a whole number of bars or the saturation bound | Property, 500 runs |
| P7 | Primitive and meter parsers return data for any number at all, and a value only inside the bound; an identifier is accepted exactly when it matches the stated pattern, over arbitrary strings | Fuzz-shaped property, 600 runs |
| P8 | An envelope of in-range frames parses, is copied so caller mutation cannot reach into the domain, and one frame outside the bound refuses it | Property, 100 runs |

Properties that predate this file, kept beside the code they specify
and extended rather than duplicated above: two placements on one track
accepted exactly when they do not overlap (`project.test.ts`), trimmed
chip placements in 4/4 resolving inside their spans
(`timeline.test.ts`), bar and beat formulas over sampled meters
(`music.test.ts`, enumerated in E1), tick addition and sampled preset
slots and tempos (`primitives.test.ts`), sampled command non-mutation
(`commands.test.ts`, sequenced in S2), and track indexes
(`track-index.test.ts`). Example tests in the same files carry the
boundary ticks of the timeline rule (a note at the offset, at the end,
one tick before it), every error variant, and the count limits,
including 4096 placements.

## Stateful: command sequences

In `packages/domain/tests/verification-stateful.test.ts`. A generated
specification is an action and three numbers, resolved against the
project it meets: an existing clip or placement by position, a fresh
identifier from the step, a start on the current meter's grid with a
jitter, a window inside its clip, weighted toward arrangement edits,
with a stated minority wrong on purpose (unknown identifier, empty
title, a continuation with nothing before it, a meter that shrinks the
song under its placements). Overlap, shrinkage, and removal of
material in use arise from the sequence rather than being scripted.

| Id | Proposition | Method |
| --- | --- | --- |
| S1 | Every accepted state of a random sequence of 8 to 32 commands revalidates whole through `createProject` and satisfies the placement, timeline, and section propositions of P1, stated independently | Stateful, 80 sequences |
| S2 | No command, accepted or refused, mutates the project it was given, byte for byte | Stateful |
| S3 | A refused command is data and changes nothing: the sequence continues from the same project, never a repaired one | Stateful |

The generator is judged in the same test: at the stated seed every one
of the 28 command kinds is attempted, refusals are more than a tenth
of commands, acceptance is the common case, and at least 24 kinds are
accepted somewhere. The floors sit well under what the seed produces;
they exist to catch a generator gone degenerate, not to pin a count.
There is no history API yet, so undo and redo have no proposition
here; they acquire one in the slice that builds them, below.

## Regressions the propositions found

In `packages/domain/tests/verification-regressions.test.ts`, kept with
their counterexamples.

| Id | Counterexample | Fix |
| --- | --- | --- |
| R1 | Project data stating a meter no parser accepts. A numerator of 33 or 3.5 was accepted when nothing needed a bar length, and a numerator of 0 with a clip present **threw** out of `createProject`, an `Either` API, because the bar formula produced a duration of zero and the invariant list is evaluated whole | The meter is judged first and short-circuits the rest, returning `invalid-time-signature` as data |
| R2 | An occupied preset slot whose envelope frames, loop start, arpeggio, or vibrato no parser would accept (a volume frame of 16, a loop at the end, an empty duty envelope, a 40 hertz vibrato) was accepted into a `Project` | An occupied slot is judged through the same parsers a format layer uses, with the parser's own error |

Both were the same gap, a bound in a parser but not in a type, which
is why the limit is stated under Types above. Values that came through
the parsers are unaffected by either fix.

## Parser verification: notation, JSON import, and binary

The JSON import parser exists: notation, syntax, structural and semantic
layers, and expansion to placements, and so does the binary encoder and
decoder and JSON export. The CLI does not. The notation and JSON checks
below use seed `20261219` and the binary checks `20261220`; the run
counts are the ones in the tests. None of the fuzz checks asserts a
per-input time or allocation bound: completing inside the ordinary suite
is the only timing evidence, and "never throws" says nothing by itself
about accepting exactly the right documents.

### Notation

All in `packages/project-format/tests/notation-properties.test.ts`.

| Id | Proposition | Method | Where |
| --- | --- | --- | --- |
| F1 | All 16 notation durations are whole positive ticks. All 96 legal meters parse from their string, have whole bar ticks, divide exactly into sixteenth steps of 120 ticks and thirty-second steps of 60, accept a full sixteenth drum lane, and accept a per-beat chord bar of one chord and continuations | Exhaustive | `notation-properties.test.ts`, "exhaustive finite checks" |
| F2 | All 19 version 1 chord qualities parse on each of 11 stated root spellings (`A` to `G`, `F#`, `Bb`, `Cb`, `B#`), with the stated quality and a root class of 0 to 11. All 189 pitch spellings (7 letters, natural/sharp/flat, octaves 0 to 8) either sound inside C0 to B8 or earn exactly `pitch-out-of-range`. Limit: 11 root spellings are not every spelling, and slash basses are example-tested, not enumerated here | Exhaustive over the stated sets | `notation-properties.test.ts`, "exhaustive finite checks" |
| F3 | Note notation, drum lanes (string and array forms), chord bars, chord symbols, keys, pitches, and time signatures never throw and always return `Either`, over arbitrary strings and over strings built from the notation alphabet, which reach deeper than noise. Anything accepted is checked where the test states an invariant: notes inside the two-bar 4/4 clip, whole ticks, pitch and velocity in range; hits inside it, on a 60-tick grid, at a stated velocity; a chord bar of 1 or 4 slots; a legal meter. Refusals of notes and lanes carry at least one error. Limits: the fuzzed clip is 4/4 (other meters are F1 and F4), and for chord symbols, keys, and pitches this check asserts only that an answer comes back | Fuzz, 300 runs each of three properties | `notation-properties.test.ts`, "fuzzing: arbitrary input never throws and always returns Either" |
| F4 | Generated valid notation parses: any eight eighth-note events drawn from six stated tokens (pitches, a chord, a velocity, a rest) fill a 4/4 bar, every note 240 ticks on the eighth grid; and in any of the 96 meters a generated step string of either legal length parses, while one step more than the sixteenth count never does. Limits: one duration, one meter, and no ties, dots, triplets, or bar lines in the generated notes, and "one step off" is the one stated direction, not every illegal length | Property, 100 and 50 runs | `notation-properties.test.ts`, "generated valid notation" |

The notation example tests beside the parsers
(`note-notation.test.ts`, `drum-notation.test.ts`,
`chord-notation.test.ts`, `musical-names.test.ts`, `json-errors.test.ts`)
carry the exact error variants and messages, ties, durations carried
across events, and the boundary cases the generators above do not reach.

### JSON import

| Id | Proposition | Method | Where |
| --- | --- | --- | --- |
| J1 | Arbitrary JSON values, arbitrary strings, JSON-shaped strings, arbitrary bytes, song-shaped documents (a valid song with generated fields written over it), and the three valid fixtures under up to three mutations each (deletion, wrong type, huge count, repeated sections, broken reference, garbled notation, overrides, unknown field, tempo; the mutated songs as both value and text), never throw and always return `Either`. A refusal carries at least one renderable error and is never `domain-rejected`, the variant with which the parser would be reporting its own bug. The mutated generator is judged: some songs are accepted, so the accepted checks really ran | Fuzz, 300 + 300 + 200 + 300 + 120 runs | `packages/project-format/tests/json-fuzz.test.ts` |
| J2 | Anything J1 or J4 accepts revalidates whole through `createProject` and, independently of the parser, has eight tracks and 256 preset slots, unique placement ids, every placement positive, inside its clip and the song, and non-overlapping on its track, and a timeline whose event starts are sorted and inside the song. Limit: `createProject` is the domain judging itself, and the independent checks are placement and timeline checks, not the whole of P1: chord states, section tiling, and exactly which events sound are not re-derived for imported songs | Property, inside J1 and J4 | `json-fuzz.test.ts`, `judged` |
| J3 | The hand-written syntax scanner agrees with the engine: a generated JSON object, stringified, parses to exactly what `JSON.parse` reads. Limits, stated plainly: one direction only (valid documents the generator can stringify; no claim that the scanner refuses everything `JSON.parse` refuses), at most eight keys of at most twelve characters, values to depth four, and no duplicate keys, byte order marks, or hand-spelled escapes or numbers, which are example-tested instead | Property, 200 runs | `json-fuzz.test.ts`; `json-syntax.test.ts` for the examples |
| J4 | Generated arrangement expansion matches an oracle written bar by bar from the specification, in a different shape from the span arithmetic: every bar sounds the base clip at the clip position repetition alone would have reached (the resume rule), the one-bar fill, or nothing for a `null` override, with truncation where the clip does not divide the section. Limits: one section, one track with a base clip, at most one override of one bar, sections of 1 to 16 bars, clips of 1 to 5, and 4/4 only. Multi-section, multi-track, multi-override, and odd-meter expansion are example and fixture tests (7/8 included), not generated | Property, 200 runs | `json-fuzz.test.ts`, "generated valid arrangements"; `json-song.test.ts`, `json-song-fixtures.test.ts` |
| J5 | The shared fixtures run against the parser: three valid songs parse to projects with musical assertions, and nine invalid-schema and seven invalid-semantic fixtures, each breaking one rule, fail with their exact expected message. The same fixtures now run against the schema itself (J8), so this row is the messages, not the agreement | Examples | `json-song-fixtures.test.ts`, `packages/project-format/fixtures/json/` |
| J6 | Determinism, one case: a stated song and the same song with its top-level keys reversed import to the same project, clips sorted by name and placement ids `p-1`, `p-2` in expansion order; text and value entry points agree on one stated song. Not a property over generated songs, and nested key order is not permuted | Example | `json-song.test.ts` |
| J7 | Limits are judged before large data is built, as unit tests of the refusal: a file over 4 MiB refused before decoding, nesting deeper than 64 levels, and counts over the track, clip, notation-length, and override limits. Nothing is timed and no allocation is measured, so "fails fast" is the design and the error, not a measured bound; a value handed to the value entry point was already allocated by its caller | Examples | `json-syntax.test.ts`, `json-song.test.ts` |

| J8 | The schema itself is a valid draft 2020-12 schema, judged against the metaschema, and all 19 shared fixtures run through both judges, directory-driven with the counts asserted so a fixture cannot vanish quietly: valid fixtures are accepted by both, invalid-schema fixtures are refused by the schema and by the parser at some layer, and invalid-semantic fixtures are accepted by the schema and refused semantically. Layer placement is stated, not smoothed over: `unsupported-version` is the one invalid-schema fixture the parser refuses semantically, because the schema can only state a constant where the parser names both versions | Examples, executed schema | `json-schema.test.ts` |
| J9 | Single-rule boundary probes agree, layer included: an editor `$schema` hint accepted, ignored (the same project, not merely an accepted one), and judged at 512 code points; title, section name, and comment at and past their limits in astral-plane characters; tempo and swing ends; meter patterns; unknown fields at the root, on a track, and on a clip; and the two named layer differences, a newer version and a 33-slot chord bar (past the schema pattern, a semantic count to the parser), refused by both. The domain counts a title in code points at the same boundary. These probes are the regression tests for the drift J8 to J10 found on their first run: the parser refused `$schema` as an unknown field, and parser and domain both counted string lengths in UTF-16 code units where JSON Schema counts code points, under a comment claiming the schema did the same | Examples | `json-schema.test.ts`, "single-rule probes" |
| J10 | Over mutated valid songs, (a) everything the schema accepts, the parser either accepts or refuses with no structural error, and (b) everything the parser accepts, the schema accepts. A structural refusal is a refusal carrying at least one structural error. The converse of (a) is deliberately not claimed: the version gate and the chord-slot count are semantic in the parser and structural in the schema, so "schema refuses implies the parser refuses structurally" is false by design, while acceptance agrees. The generator is judged in the test: both judges accept and refuse, and the parser refuses at both layers, above stated floors. Limits: one mutation per document from stated pools around a minimal song, so combinations, large counts beyond a 33rd scene, deep nesting, and the syntax layer (documents are already values) are not generated here; J1 fuzzes those against the parser alone. ajv and the JavaScript regular-expression engine both judges share are trusted, not verified, and the factory catalog is the test catalog | Property, 300 runs, seed `20261219` | `json-schema.test.ts`, "mutated songs" |

The schema is executed by ajv, adopted 2026-12-20 as a root
development dependency only; no production code imports it, and the
parser's errors stay hand-written (ADR 0012). Justification, as
[AGENTS.md](../AGENTS.md) requires: ajv 8.20.0 is a draft 2020-12 JSON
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

### JSON export

Representability is exact placement equivalence (ADR 0014), and the
equality below is the one `docs/json-format.md` section 11 states:
exact but for placement ids, preset slot numbers, the injected factory
catalog, array order JSON does not state, enharmonic spelling, and chord
continuation spelling. The test states that canonical form itself,
resolving chords per beat independently of the exporter.

| Id | Proposition | Method | Where |
| --- | --- | --- | --- |
| J11 | A generated representable project exports to text the public schema accepts (ajv, as J8 to J10), imports back to the same song in the stated equality, and exports again to the same text. Songs are stated in JSON terms, because the representable projects are the image of import in that equality, then edited out of it where JSON carries no order: placement ids renamed, tracks, clips, and clip content reversed, a custom preset moved to another slot. The generator is judged in the test: at least six meters with odd meters in number, null, clip, and baseless overrides, truncated repetitions, custom presets, scenes, and per-beat and unstated chords, all above stated floors. Limits: three tracks, one- and two-bar clips from eighths, ties, and eighth triplets, sixteenth drum lanes, at most two overrides per track and section from stated shapes, eight meters rather than 96, and the test catalog rather than the M2 factory set. Thirty-seconds, dotted values, odd trims, and limits are J12 examples, not generated | Property, 120 runs, seed `20261220` | `json-export-properties.test.ts` |
| J12 | The three valid fixtures round-trip through the schema, the parser, and a second export with the same text; ties, rests, velocity, chords, triplets, bar lines, flat-key spelling, drum accents, ghosts, and thirty-second lanes, canonical chord continuations, empty clips, metadata, custom presets, scenes, mixer, and effects render exactly; a truncated repetition, a resume offset, a `null` gap, a baseless override, and a trimmed placement a base and nulls expand to all fold; and a same-sounding arrangement whose blocks differ is refused, which is ADR 0014 in one test. Every refusal kind is stated exactly: no clips, overlap, differing chord notes, duplicate pitch, nine pitches, an unspellable span, notation past the limit, drum grid, velocity, and duplicate, a section crossing, a non-bar placement, an unfoldable combination, override overflow, an empty slot, a shadowed factory name, custom presets past 192, and a document past 4 MiB, plus several kinds listed together in one refusal. Limits: one stated case per kind, messages asserted by kind and by the musical units in them rather than every sentence exact, and no generated refusal oracle, so a kind the examples do not reach in combination is not searched for | Examples | `json-export.test.ts` |
| J13 | Lossy export changes nothing in a representable project and reports an empty report; an off-grid note, an overlapping note, an off-grid drum hit between step velocities, and a nudged placement quantize or drop with the exact change kinds, and the re-imported song is asserted against the report, value by value, so the report is what actually changed in that case; an unfoldable pair drops and an empty preset is replaced by name; no clips is still refused. Limits: stated cases, not a generated lossy property over arbitrary projects, a shadowed and an excess preset definition drop reported; the override-cap and notation-prefix lossy paths are exercised only where J12's refusals state their exact twins, not asserted as reports | Examples | `json-export.test.ts` |

### Binary

The encoder and decoder of `docs/binary-format.md`. Randomized checks
use seed `20261220`; the run counts are the ones in the tests. The
generated project is valid by construction in any of the 96 meters, so
round-trip identity is judged against the project itself rather than an
oracle that could share a layout bug, and the layout is judged
separately: published CRC check values, stated header bytes and chunk
order scanned by a reader written from the specification in the test
fixtures, and a golden file. No check asserts a per-input time or
allocation bound.

| Id | Proposition | Method | Where |
| --- | --- | --- | --- |
| B1 | A generated project to bytes to a project is the same project, order included: any meter, a drum track anywhere or none, tracks rotated out of index order, any-tick notes, hits, and trimmed placements that may cross sections, unstated, one-slot, and per-beat chord lanes, scenes, every preset voice with envelopes, arpeggios, and arbitrary vibrato rates, and titles with astral characters and an unpaired surrogate. The generator is judged in its own test (meters, drumless projects, occupied slots, chords, scenes, off-bar and offset placements, vibrato all present above stated floors). Limits: no clip past four bars, at most four occupied slots, text from stated titles, and identity is deep equality, which does not distinguish a negative zero the format states it normalizes | Property, 150 runs | `packages/project-format/tests/binary-properties.test.ts` |
| B2 | The same project always serializes to the same bytes, and reading a written file and writing it again is the same bytes, so one project has one file | Property, 60 runs | `binary-properties.test.ts` |
| B3 | Every variant code round-trips, enumerated rather than sampled: all 19 chord qualities with and without a slash bass, every delay division, kit, key mode, mixer state, chip role, and duty cycle, with the twelve drum sounds in the rich fixture. The variant lists are stated in the test, so a format table that renumbered a code against its own decoder would still have to agree with a stated project | Exhaustive over the stated sets | `binary-properties.test.ts`; `binary-fixtures.ts` |
| B4 | Maximum counts round-trip inside the file limit, together: 256 clips, one clip of 8192 notes and one of 8192 hits, 64 sections of 512 bars, 4096 placements, 32 scenes, and 256 occupied preset slots. Limit: one project at the limits in 4/4, not every limit in every meter, and no chunk at its largest payload with every other chunk at its own | Example at the limit | `binary-properties.test.ts` |
| B5 | Arbitrary bytes, magic-prefixed bytes, and valid files whose payload bytes were changed with CRCs rebuilt (the way a hostile writer reaches the field parsers, since a plain flip dies at its CRC) never throw and always return `Either`. Anything accepted revalidates whole through `createProject`, holds eight tracks and 256 slots, and round-trips; the mutated generator is judged, some mutations being another valid song. An unknown optional chunk of any payload is skipped and the project is unchanged. Limits: at most five changed bytes in one chunk of one fixture, arbitrary bytes to 512, and `createProject` is the domain judging itself, with round-trip identity beside it | Fuzz, 300 + 300 + 50 runs | `binary-properties.test.ts` |
| B6 | Truncation at every point of a valid file is a clean error, never a project or a throw | Exhaustive over one file | `binary-properties.test.ts` |
| B7 | Single-byte corruption never loads, at every byte of a valid file, under two corruptions a byte (every bit flipped, and one bit): the magic, the header CRC, and a CRC over every chunk byte but the CRC itself. Limit, stated plainly: this is enumerated over one file and two masks, not a proof over all files; a changed length moves a CRC to bytes that could in principle give it, and a CRC is corruption detection, never evidence a file is valid or authentic | Exhaustive over one file | `binary-properties.test.ts` |

The example tests beside the code (`binary-project.test.ts`,
`binary-bytes.test.ts`) carry what generators do not state on purpose:
CRC-32 against published check values and WTF-8 against stated byte
sequences, overlong forms and a surrogate pair spelled twice included;
a fresh empty project, which JSON cannot state; a hand-written JSON
song through binary identically; known chunks in any order; a format
version 2 file requiring reader 1, its optional sample chunk skipped,
against an unknown critical chunk and a file requiring a newer reader,
both refused by name; every error variant and its exact sentence; file,
chunk, string, count, and chunk-count limits as unit tests of the
refusal, including a chunk claiming more than a whole file with no
payload behind it; and the version 1 golden file (stored as base64
text), loaded and re-encoded byte for byte. The golden file was generated by the encoder
it now judges, which is the honest limit of a first golden file: it
catches every later layout change, and the layout itself rests on the
stated tests above. There is no migration proposition yet, there being
no older version; a version increase owes one, with this golden file
still loading.


## CLI

The shell of [cli.md](cli.md), judged thinly on purpose: the formats it
wraps carry B1 to B7 and J1 to J13, so what is owed here is that the
shell agrees with them, states its codes and messages as data, and
never leaves a file behind a refusal. The whole CLI runs in process
against an injected in-memory file system; no test shells out, and no
property is claimed where examples over a small stated space are the
honest check.

| Id | Proposition | Method | Where |
| --- | --- | --- | --- |
| C1 | The hand-written song (`packages/cli/fixtures/hand-written.json`, custom presets only) validates, converts to binary, validates as binary, converts back to JSON that validates, and converts again to the same project, decoded and compared whole, with the second JSON text identical to the first. This is the M1 acceptance sentence executed at the shell, not only in the pure packages. Limits: one song, 4/4, two sections, a `null` override, drums, and custom presets; the generated space is J11 and B1, and a song naming factory presets is C4, not this | Examples | `packages/cli/tests/cli.test.ts` |
| C2 | Exit codes and streams are the documented ones in every stated case: 0 with help, version, a valid verdict, and a written line on stdout; 1 for invalid JSON at the syntax and semantic layers, a corrupt binary, the wrong format for a command, an unrepresentable project, and what loss cannot repair, with the formats' renderer lines verbatim on stderr and nothing on stdout; 2 for an unknown command, wrong file counts, an unknown or duplicated option, `--lossy` on a command that does not state it, a flag with other arguments, the input stated as the output, and a file that cannot be read or written. Argument parsing is also stated as data: `--` ends options and `--lossy` stands anywhere. Limits: messages asserted by their stated sentences and the musical content in them, not every usage line exact, and the argument space is enumerated by case rather than generated | Examples | `cli.test.ts` |
| C3 | No refusal writes a file, and no earlier output is touched by one: an invalid song, the wrong format, an unrepresentable project by default, an empty project even with `--lossy`, and a failed write each leave either no file or the earlier bytes themselves. `--lossy` on a nudged placement writes a song that validates and reports the one quantized placement on stderr, and on a representable project reports no changes. The input is refused as the output under another spelling, before it is read. Limits, stated plainly: the in-memory port judges identity by spelling and its write cannot fail partway, so atomicity (a whole file beside the destination, renamed) and inode identity (symlinks and hard links) live in `main.ts`, outside the suite; they were exercised by hand against a real file system when the CLI landed, and CI smoke-tests the runner and a successful round trip on a real file system, neither of which is a check of the failure cases | Examples | `cli.test.ts`; `packages/cli/src/main.ts` for the contract |
| C4 | The shipped factory catalog is the 64 factory presets in slot order, the four names the repository examples use (`square-lead`, `pulse-arp`, `soft-pad`, `triangle-bass`) are in it, every valid repository JSON example (`minimal.json`, `neon-commute.json`, `odd-meter.json`) validates through the shipped catalog with exit 0, a name that is neither factory nor custom is refused by name as an unknown preset, and an injected empty catalog still refuses `square-lead`, so the catalog stayed a port and M2 changed what the shell supplies and no command behavior. This replaces the M1 C4, which stated the empty catalog and the same example refused; the specification changed because the set now exists, and the injected-empty case keeps the old refusal checked. Limits: the examples are three songs, not every factory name named in a song; the set itself (exactly 64, no name twice, slots, categories, domain-valid) is judged in `packages/audio-core/tests/factory-presets.test.ts`, and nothing here judges how any preset sounds | Examples | `cli.test.ts` |

CI runs the repository runner (`bin/kvadrat.mjs`, Node type stripping
plus one import-specifier rewrite) over the hand-written song on a real
file system, validate and both conversions, which is a smoke test of the
runner and the shell and not the refusal and identity cases above.
Nothing here verifies a published or
installed CLI, Windows paths or rename behavior, a file system that
fills or dies mid-write, or permissions and ownership of a replaced
output, which the atomic rename does not preserve. Those are stated
limits of an M1 checkout tool, and packaging owes its own propositions.

## Audio core: DSP, drums, offline render, WAV

The pure sound engine of the M2 first slice (ADR 0015): chip voices, the
synthesized electronic kit, the mixer, send delay and reverb, the
master limiter, the offline render, the WAV encoder, and the 64
factory presets as data (`factory-presets.test.ts`: exactly 64, unique
names, slot order and categories, the four example names at their
slots, every preset built through the domain parsers; C4 states the
CLI shipping them). Randomized checks use seed
`20261220`. What none of this establishes, stated first: that playback
in a browser has no dropouts, that the tunings and the middle chip
character sound good, or anything about the sampled acoustic kit,
whose data a shell supplies and whose provenance is its own slice.
Those are listened to and measured separately; tests pin bounds,
timing, and identity, not taste or an audio thread.

| Id | Proposition | Method | Where |
| --- | --- | --- | --- |
| A1 | Every oscillator sample is finite and inside -1 to 1 at any phase, duty, and phase increment, band-limited or naive, stepped or smooth; the stepped triangle has exactly 16 levels; every duty is centered, so no DC rides the mix; a band-limited pulse passes through the midpoint at its edge where the naive one has already jumped. Limits: phases and increments sampled, not enumerated; no spectral measurement, so aliasing suppression is pinned at the edge sample, not proved across the spectrum | Property, 500 runs, plus examples | `packages/audio-core/tests/oscillator.test.ts` |
| A2 | Expression is the frame data the author wrote: envelopes hold or loop from the loop start, volume and velocity quantize to 4 bits together, pitch and duty envelopes, arpeggio cycling, and vibrato silent before its delay and jump-free at it, all at stated frames against stated frequencies. The seeded LFSR never reaches zero, short mode cycles far sooner than long, and the same seed is the same sequence. Limits: stated cases, not generated presets | Examples | `oscillator.test.ts` |
| A3 | Timing does not drift: an absolute tick converts to a sample within half a sample of the exact rational position (the oracle written from PPQ and tempo in the test), at any tempo, at four rates, out to bar 512. Swing delays an exact odd sixteenth by the domain rule and touches no other position, and a swung note in a render starts exactly the swung ticks later. Limits: one tempo per song, as the domain states; no claim about a scheduler that does not exist yet | Property, 300 runs, plus examples | `packages/audio-core/tests/render.test.ts` |
| A4 | A generated song - any voice and duty, pitches across the range, velocity, volume, pan, both sends, a drum hit - renders finite and inside -1 to 1 after the limiter at 22050, 44100, and 48000 hertz, and rendering it again is sample-identical, noise included. Limits, plainly: the generator states one chip track and one hit in one bar, not any valid project; bounds for denser songs rest on the limiter construction (its envelope is never below the sample it judges) and the stated dense examples, not on this generator reaching them | Property, 40 runs | `render.test.ts` |
| A5 | Silence in is silence out at the exact song-plus-tail length; mute, solo over all eight states, constant-power pan, and volume do what they state; a dry note leaves nothing behind it and delay and reverb sends plainly do; a sounding kit nobody supplied is refused by name, and decoded sample data slots into the same kit type, resampled to its stated length. Limits: effect tails asserted present and bounded, not measured for decay time or quality | Examples | `render.test.ts` |
| A6 | All twelve electronic sounds render bounded, finite, nonzero, and deterministic per sound; the kick is low and the hat bright by zero crossings, open hat outlasts closed, crash outlasts snare. A4 from the chip voice holds 220 periods in half a second and ends without a click step. Limits: crossings and lengths, not a listening test; the recipes are judged by ear from a showcase | Examples, exhaustive over the twelve sounds | `render.test.ts` |
| A7 | The WAV is the offline render: exact 44-byte 16-bit PCM header, rate, channels, and frame count, and stated frames equal the render samples quantized symmetrically; mismatched channels are refused as data. Limits: stated frames, not every frame of a generated song; no claim about players that want chunks beyond the canonical header | Examples | `render.test.ts` |

Performance, measured rather than claimed: on the development VM a
deliberately dense 130-second render (1533 chip notes three voices
deep, 512 drum hits, both sends at 40 percent, 48 kHz) took about
7 seconds, roughly nineteen times real time. That is an offline
number on one shared machine, not an audio-thread budget.

## Obligations of the slices that come next

Each of these lands with the behavior it verifies, in the same pull
request, and updates this file from obligation to proposition with
its method, seed, and limits. Shipping the behavior without the
proposition is an incomplete change, in the same way as shipping it
with a document made false.

| Slice | Propositions owed |
| --- | --- |
| M2 sound engine, remaining | The pure core's propositions are A1 to A7 above. Still owed by the slices that finish M2: the sampled acoustic kit's provenance and its sounds bounded and present (the kit does not exist; a render that sounds it is refused by name), the factory presets judged by ear through this DSP (they render, and the set is checked as data, but levels and decays are a draft for audition, not a listening result), a WAV surface a user can reach (the encoder is pure core only; no CLI command or UI exposes it), and browser playback listened to and measured for dropouts, latency, and CPU (no AudioWorklet exists, and pre-render versus live blocks is undecided). The original obligation, kept for the record: DSP bounds: no `NaN`, no infinity, no sample outside the documented range after the master limiter, for any valid project, at more than one sample rate. Determinism: the same project, sample rate, and seed give the same samples, noise included. Silence in, silence out where that should hold. Timing computed from absolute position does not drift over a long song at awkward tempos, swing included. The WAV samples equal the offline render samples, header and frame count exact. None of this establishes that playback in a browser has no dropouts; that is listened to and measured separately |
| M3 editing UI | Undo and redo over command sequences: undoing an accepted command returns the snapshot before it, redoing returns the one after, a new command after undo discards the redo branch, stated statefully over the same generator shape as S1. Geometry properties where they fit (pixel to tick to pixel, snapping never moving a tick the domain would refuse), autosave loading what it wrote or refusing it by name, and Playwright smoke tests for the paths that matter |
| M4 loop machine | The scheduler is the one place a model checker may earn its keep, and the decision is taken then, with an ADR either way. The claims are concurrency claims, which example and property tests sample badly: a launch requested at any moment applies at a bar boundary and never tears a bar, a scene switch is atomic across tracks, an edit during playback takes effect at a defined boundary with sounding notes accounted for, and no interleaving of transport, launch, and edit leaves the engine in a state with no next bar. **TLA+ is considered at M4 for exactly this**, against the cheaper alternative of a stateful model in fast-check with generated interleavings; the question is whether the scheduler's state space is small and subtle enough that exhaustive model checking finds what sampling would miss, and whether anyone will keep the model true afterward. A model nobody maintains verifies a scheduler that no longer exists |
| Periodic, not per pull request | Mutation testing over the pure packages, weekly or manual, never a per-pull-request gate: it is slow, its survivors need triage by a person, and a mutation score chased as a number produces tests written to kill mutants rather than to state behavior. Its use here is the honest one, finding assertions that execute code without constraining it, especially in the oracles above. A tool is chosen then, with the usual dependency justification, and survivors are reported as a list to judge, not a threshold to game. Longer fuzz campaigns over the binary and JSON parsers belong on the same schedule, with any counterexample reduced into the ordinary suite |

## Reading a failure

A fast-check failure prints its seed, its path, and a shrunk
counterexample; the checkers in `verification-support.ts` return the
sentences a project breaks, so the failure names the proposition
rather than only the value. Reproduce it, decide whether the code or
the proposition is wrong, and keep the value either way: as a
regression test if the code was wrong, and in this file, with the
reason, if the proposition was.
