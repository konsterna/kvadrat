# ADR 0048: Fraction durations and velocity suffixes - JSON states every length and velocity exactly

- Status: Accepted
- Date: 2026-12-22
- Extends: [ADR 0010](0010-json-composition-notation.md) (the notation),
  [ADR 0014](0014-json-export-exact-placement-equivalence.md) (exact
  export or refusal), [ADR 0043](0043-a-draft-band-from-the-chord-lane.md)
  and [ADR 0046](0046-a-drum-pattern-library-of-ordinary-clips.md)
  (the generators whose output exposed the gap)

## Context

Generated music did not round-trip. The draft band (ADR 0043) writes
bass notes of 210 ticks and arpeggio notes of 100 ticks - lengths that
stop short of the grid on purpose, so a line breathes instead of
sitting on it - and the draft and the pattern library (ADR 0046)
state drum velocities between the three step levels (118, 104, 78,
52). JSON 0.1 could state neither: durations were the named values,
dots, and triplets, and a drum hit was one of three characters. Exact
export therefore refused generated songs, and only `--lossy` wrote
them, snapping lengths and velocities to values the author never
chose. A generator whose output its own composition language cannot
say exactly is a defect in the language, not in the generator.

The first fix considered was to quantize generation to the JSON grid.
That was rejected: the short-of-the-grid lengths are a musical choice
the generators make deliberately, and rounding them changes the music
to suit the notation. The notation grows instead.

## Decision

JSON format 0.2 states every length and every velocity exactly, in
musical units, with two additions to the notation of
[docs/json-format.md](../json-format.md) sections 4 and 5:

- **Fraction durations.** A duration token `<a>/<b>n` is that fraction
  of a whole note: `7/64n` is 210 ticks at PPQ 480, `5/96n` is 100.
  The fraction need not be reduced; each part is at most four digits
  with no leading zero; the result must be a whole number of ticks
  within the domain duration bounds, or the token is invalid. A raw
  tick suffix was considered and rejected: the format states no raw
  ticks anywhere (AGENTS.md), and a fraction of a whole note is a
  musical unit an author can read, where `210t` is an internal unit
  leaked into the language.
- **Drum velocity suffixes.** A hit character may carry `!<1-127>`,
  the spelling note events already use: `x!118`. Steps are counted in
  tokens, not characters, so a suffixed hit is still one step. Note
  velocities needed no change; `!` was already exact there.

Exporter spelling is canonical, so export stays deterministic: a span
takes a named decomposition when one covers it whole, and otherwise
one reduced fraction - never a named head tied to a fraction tail,
which would give one length two spellings. A drum velocity at exactly
55, 100, or 127 is the plain character; any other velocity is the
nearest level's character with the exact suffix. Lossy export no
longer snaps velocities at all: there is nothing left for it to lose
there, and its quantization is positions only.

## Consequences

- The refusal kinds `unspellable-span` and `drum-hit-velocity` are
  gone. Exact export of a draft in any style and of every library
  pattern succeeds, and the CLI tests round-trip all of them through
  binary, exact JSON, and back with clips identical.
- The schema's notation patterns grow with the parser, in the same
  change, as the project-formats skill requires; the step-string
  pattern counts tokens.
- Hand-written songs are unaffected unless they want the new
  spellings; the change is carried by the format version decision in
  [ADR 0049](0049-format-versions-are-semver-pairs.md), under which
  0.1 documents are refused as legacy rather than silently reread.
- Sound is unchanged: nothing in the domain, the generators, or the
  renderer moved. Only what JSON can say grew.
