# Verification — domain

Types, the finite domain, project properties, stateful command
sequences, and regressions. Overview and methods:
[verification README](README.md).

## Types

### T1

Ticks, durations, tempo, swing, velocity, percent, pan, bar counts and
numbers, preset slots, pitches, identifiers, and track indexes are brands,
constructed only through parsers or predicates; a zero duration and a
negative tick are unrepresentable

**Method:** Types

**Where:** `packages/domain/src/primitives.ts`, `track-index.ts`

### T2

Mutually exclusive states are unions: a clip is notes or drums, the drum
track has no preset or chip role to get wrong, a duty envelope exists only
on a pulse voice, a chord slot is a chord, a continuation, or no chord, a
preset slot is empty or occupied, absence is `Option`, expected failure is
an error union in `Either`

**Method:** Types

**Where:** `project.ts`, `preset.ts`, `music.ts`, `errors.ts`

### T3

Every union is matched exhaustively with no `default` to swallow a new
variant; adding a command or error variant is a compile error at every
unhandled site

**Method:** Types, lint

**Where:** `commands.ts`, `timeline.ts`, `eslint.config.mts`

### T4

A `Project` is branded and constructible only through `createProject` or
`createEmptyProject`, so code holding one never re-checks its invariants

**Method:** Types

**Where:** `project.ts`

### T5

The verification tests themselves cannot fall behind the model: a new chord
quality or command kind breaks compilation in the exhaustive and stateful
tests until they cover it

**Method:** Types

**Where:** `verification-exhaustive.test.ts`,
`verification-stateful.test.ts`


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

### E1

A numerator and denominator parse exactly when the meter is legal (1 to 32
over 2, 4, or 8); all 96 meters have whole beat and bar ticks, bars add up
to 512 with no tick lost, every bar divides into whole sixteenth and
thirty-second drum steps within the schema's 512-step cap, and a chord bar
is accepted at one slot or one per beat and at no other count from 0 to 34,
in every meter

**Method:** Exhaustive

### E2

All 16 durations (plain, dotted, triplet) are whole positive ticks derived
from PPQ with no rounding, and every delay division is one of them

**Method:** Exhaustive

### E3

Every chord quality on every root, with and without a slash bass, and every
key (12 roots, both modes), is accepted

**Method:** Exhaustive

### E4

The pitch class of every pitch from C0 to B8, octaves agreeing

**Method:** Exhaustive

### E5

Swing 0 to 100 delays the odd sixteenth monotonically from straight to the
last triplet position and never reorders an eighth; four duty cycles and
nothing between them; all 12 drum sounds in one clip

**Method:** Exhaustive

### E6

Every integer primitive accepts exactly its range, judged at every integer
around every bound, never rounds a fraction, and refuses `NaN`, infinities,
and integers past the safe range; ticks and durations are bounded by the
safe integers; eight track indexes

**Method:** Exhaustive

### E7

Envelope lengths 0 to 129: 1 to 128 frames accepted, a loop start inside
accepted and at, past, below, or between frames refused

**Method:** Exhaustive

### E8

The longest song, 512 bars, in the longest and shortest meters, and 513
refused by name

**Method:** Exhaustive at the limit

## Properties: projects, acceptance, arithmetic

In `packages/domain/tests/verification-properties.test.ts`, with the
propositions themselves stated once in `verification-support.ts` so
the property, exhaustive, and stateful tests judge a project by the
same sentences.

### P1

A generated project in any of the 96 meters (sections stated and unstated,
chord chains across boundaries, note and drum clips with arbitrary content,
trimmed placements, a scene) has a timeline sorted by start, track, then
clip; every note ends by the song end and inside a placement of its own clip
on its own track; every hit starts inside one; exactly the events the
placement windows state sound; placements are unique, inside their clip and
the song, and pairwise non-overlapping per track; sections tile the song
with no gap; one chord state per beat, on the beat, unstated exactly where
no chords are stated; the project revalidates; resolution is deterministic.
Limit: this generator places blocks in bar cells, so a block never crosses a
bar here; P2 and S1 generate those

**Method:** Property, 150 runs

### P2

Placements are accepted **exactly when** the specification allows them:
unique ids, references resolving to the right clip kind, window inside the
clip, span inside the song, no overlap on a track, judged against an oracle
over duplicates, missing and wrong-kind clips, arbitrary ticks, offsets, and
lengths in musical meters. The same data earns the same answer, error
included

**Method:** Property, 300 runs

### P3

A chord continuation is accepted exactly when a state is carried into it,
over generated section chains in any meter, with `chord-chain-broken` as the
only refusal

**Method:** Property, 200 runs

### P4

A note is accepted exactly when it ends by its clip end, a drum hit exactly
when it starts inside, with the exact error variant

**Method:** Property, 200 runs

### P5

A scene is accepted exactly when it holds at most one clip per track, of the
right kind, that exists

**Method:** Property, 200 runs

### P6

Duration addition is exact, order-independent, and monotonic; it saturates
at the last safe tick rather than losing whole ticks; bars add additively in
every meter, and `barsToTicks` is total for any stated count, `NaN` and
infinities included, always a whole number of bars or the saturation bound

**Method:** Property, 500 runs

### P7

Primitive and meter parsers return data for any number at all, and a value
only inside the bound; an identifier is accepted exactly when it matches the
stated pattern, over arbitrary strings

**Method:** Fuzz-shaped property, 600 runs

### P8

An envelope of in-range frames parses, is copied so caller mutation cannot
reach into the domain, and one frame outside the bound refuses it

**Method:** Property, 100 runs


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

### S1

Every accepted state of a random sequence of 8 to 32 commands revalidates
whole through `createProject` and satisfies the placement, timeline, and
section propositions of P1, stated independently

**Method:** Stateful, 80 sequences

### S2

No command, accepted or refused, mutates the project it was given, byte for
byte

**Method:** Stateful

### S3

A refused command is data and changes nothing: the sequence continues from
the same project, never a repaired one

**Method:** Stateful


The generator is judged in the same test: at the stated seed every one
of the 45 command kinds is attempted, refusals are more than a tenth
of commands, acceptance is the common case, and at least 24 kinds are
accepted somewhere. The floors sit well under what the seed produces;
they exist to catch a generator gone degenerate, not to pin a count.
There is no history API yet, so undo and redo have no proposition
here; they acquire one in the slice that builds them, below.

## Regressions the propositions found

In `packages/domain/tests/verification-regressions.test.ts`, kept with
their counterexamples.

### R1

**Counterexample:** Project data stating a meter no parser accepts. A
numerator of 33 or 3.5 was accepted when nothing needed a bar length, and a
numerator of 0 with a clip present **threw** out of `createProject`, an
`Either` API, because the bar formula produced a duration of zero and the
invariant list is evaluated whole

**Fix:** The meter is judged first and short-circuits the rest, returning
`invalid-time-signature` as data

### R2

**Counterexample:** An occupied preset slot whose envelope frames, loop
start, arpeggio, or vibrato no parser would accept (a volume frame of 16, a
loop at the end, an empty duty envelope, a 40 hertz vibrato) was accepted
into a `Project`

**Fix:** An occupied slot is judged through the same parsers a format layer
uses, with the parser's own error


Both were the same gap, a bound in a parser but not in a type, which
is why the limit is stated under Types above. Values that came through
the parsers are unaffected by either fix.

## The draft band (ADR 0043)

### D1

**Proposition:** A draft is chord-true and ordinary. Every chord
quality states its intervals exhaustively (a new quality is a compile
error in `draft.ts`); over a stated progression the bass plays roots
or the slash bass, arpeggio and pad play only chord tones, N.C. beats
are pitched silence, continuations carry their state, and what lands
is clips and placements on the role tracks that revalidate whole
through `createProject`, in 4/4, 3/4, and 6/8 alike. The same project
and request draft byte-identical projects; the three styles differ.
`generate-draft` also stands in the stateful command generator, so
random sequences judge it against every invariant.

**Method:** Examples, types, stateful

**Where:** `packages/domain/tests/draft.test.ts`,
`verification-stateful.test.ts`

### D2

**Proposition:** A draft never overwrites quietly and refuses by
name: no chords, no parts, a missing section, a voice with no track
of its role, a part past 32 bars, and, under fill-empty, an occupied
track - the whole draft refused, nothing changed. Replace removes
only the stated tracks' placements in that part and keeps the clips.

**Method:** Examples

**Where:** `packages/domain/tests/draft.test.ts`

Limits, plainly: no test hears music. Registers, velocities, pattern
choices, and whether technopop, chiptune, and lullaby are good
starting points are unheard; the audition - each style over a real
progression, through the factory presets, in a browser - is owed
before any claim of musical quality. Odd meters past 3/4 and 6/8,
32-bar parts, and chord lanes changing every beat are covered by
construction and the stateful sequences, not by named examples.

## Structure templates and the resolved lane (ADR 0044)

### D3

**Proposition:** A template is structure and only structure. Each
named shape lands as its stated parts and sequence - the pop form's
one chorus definition sequenced four times, its dropped chorus the
chorus instance with the drum track and the bass and arpeggio roles
silenced - with no clips and no placements written, clips, tracks,
scenes, and the stated key untouched, and the whole skeleton
revalidating through `createProject`. Suggested chords are the
shape's degrees read in the stated key, major and minor, one
whole-bar slot per bar; the same project and request build
byte-identical skeletons. `apply-structure-template` also stands
in the stateful command generator.

**Method:** Examples, stateful

**Where:** `packages/domain/tests/template.test.ts`,
`verification-stateful.test.ts`, `packages/cli/tests/template.test.ts`

### D4

**Proposition:** A template never discards placed music. Where any
part holds a placement, the whole application is refused as
`template-would-discard` naming the first such part, in the domain,
the CLI (exit 1, no file written), and the Song dialog alike.

**Method:** Examples

**Where:** `packages/domain/tests/template.test.ts`,
`packages/cli/tests/template.test.ts`

### D5

**Proposition:** The resolved chord lane is one reading. Per beat,
a stated chord stands, a continuation carries the state before it,
and a no-chord beat resolves to none; a chord's pitch classes are
its root's intervals from the draft's one table, the slash bass
included where it is not already a tone.

**Method:** Examples

**Where:** `packages/domain/tests/template.test.ts`

Limits, plainly: no test hears music, and none judges taste. Bar
counts, progressions, and the dropped chorus's choice of tracks are
conventions stated for replacement; whether the pop form as stated
is the fastest road to a song is a person's audition, owed before
any claim of musical quality.

## The drum pattern library (ADR 0046)

### D6

**Proposition:** A library pattern is one ordinary drum clip, and
the same in either kit. Each of the seven named patterns adds, in
one command, exactly one drum clip of its stated bars and nothing
else - no placement, no track, no kit change - whose hits are
sorted, inside its bars, within velocity range, and never doubled
at one sound and start; the same project and request add
byte-identical projects over the acoustic and electronic kits
alike, because a pattern names sounds over the shared layout and
never samples. Grooves read the meter per beat: four on the floor
states its kick on every beat in 4/4 and in 6/8 alike, at that
meter's own ticks. `add-drum-pattern` also stands in the stateful
command generator, so random sequences judge it against every
invariant.

**Method:** Examples, stateful

**Where:** `packages/domain/tests/drum-patterns.test.ts`,
`verification-stateful.test.ts`

### D7

**Proposition:** A fill is stated from its ending, and a library
insertion refuses by name rather than truncating or overwriting.
The one-bar fill's last sixteen steps are its build - snare,
tom-high, tom-mid, tom-low, the kick on the final step - in 4/4,
and in 6/8 the same ending stands, its first hit the step the
longer bar leaves for it; in 3/4, which gives the pattern fewer
steps than the fill states, the whole insertion is refused as
`pattern-does-not-fit` naming the pattern, and nothing is added.
A clip name already taken refuses as the project's own
`duplicate`, and the added clip is ordinary thereafter: it places
on the drum track through the ordinary placement command.

**Method:** Examples

**Where:** `packages/domain/tests/drum-patterns.test.ts`

Limits, plainly: no test hears music. The patterns are original to
this library, composed from the common vocabulary of pop drumming,
and no test can prove a negative about resemblance; provenance is
stated in ADR 0046 and the module, not proven here. Velocities,
the fill's build, and whether seven patterns are the right seven
are unheard; the audition - each pattern over both kits, in a
browser - is owed before any claim of musical quality. Meters past
4/4, 3/4, and 6/8 are covered by construction and the stateful
sequences, not by named examples.
