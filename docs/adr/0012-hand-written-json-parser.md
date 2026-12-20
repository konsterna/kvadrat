# ADR 0012: A hand-written JSON parser mirroring the schema

- Status: Accepted
- Date: 2026-12-20

## Context

The JSON composition format has a public JSON Schema, and M1 needs a
parser that accepts exactly what the schema accepts structurally, then
judges notation and whole-song semantics and expands the arrangement into
placements. The obvious route is a schema-validator dependency: run the
schema, translate its errors, and narrow the validated `unknown` into
domain types.

Three forces work against it. First, errors are the product here. Section
10 of the format specification makes the message the whole correction
loop for an agent: the author's own names, musical units, the closest
known clip. A validator reports schema paths and keyword failures
(`must NOT have additional properties`, a `oneOf` with no matching branch
for a clip that is both kinds), so every message worth showing would be
re-derived from the document anyway, and the conditional rules — a preset
on the drum track, duty on a triangle — are exactly the ones validators
state worst. Second, validation is not parsing. A validated value is
still `unknown`, and this repository bans type assertions, so the
narrowing code a validator was supposed to save still has to be written,
now as a second statement of the shape that can drift from the first.
Third, the syntax layer needs what neither `JSON.parse` nor a validator
gives: duplicate keys refused instead of last-one-wins, a size bound
before decoding, bounded nesting, and error offsets that do not differ by
engine.

Against hand-writing: the schema and the parser are two statements of one
structural contract, and they can drift. That cost already exists for the
notation, whose token syntax lives in a schema pattern and a parser, and
it is paid the same way.

## Decision

The JSON parser is hand-written in `packages/project-format`, with no new
dependency, in the specification's three layers.

- Syntax: a token scanner judges the grammar, duplicate keys, and nesting
  depth, and names offsets itself; the engine's `JSON.parse` builds the
  value of a document already proven, so bulk reading stays fast and exact
  and a hostile file stays linear. Size is judged before decoding, UTF-8
  is fatal, and the file is one object.
- Structural: a parser mirroring the schema constraint by constraint —
  types, required and unknown fields, enums, ranges, identifier patterns,
  string lengths, count limits judged before anything large is built —
  returning strict intermediate types with defaults applied, never a
  validated `unknown`. Notation token syntax is the notation parsers',
  which already mirror the schema patterns.
- Semantic and expansion: the enumerated whole-song rules, collected
  together, then section 11's expansion to free placements, then
  `createProject` as the final gate, whose refusal is data naming itself a
  bug rather than a throw.

Errors are one located shape across the layers, a discriminated union per
layer, rendered to the section 10 standard and tested exactly. The schema
stays the public structural contract for editors and agents; shared valid
and invalid fixtures, each breaking one rule, state what schema, parser,
and specification must agree on, and a change to one moves all three in
the same pull request. The drift insurance is executed, not promised:
ajv runs the schema in CI as a development dependency only, against
every fixture, single-rule boundary probes, and a mutated-song
property (docs/verification.md, J8 to J10). Its first run found real
drift, which is the argument for it in one sentence: the parser refused
the schema's optional `$schema` editor hint as an unknown field, and
the parser and the domain both counted string lengths in UTF-16 code
units where JSON Schema counts Unicode code points, under a comment
claiming the schema counted as they did. Both are fixed, with the
probes kept as regression tests, and text limits are code points
everywhere now.

Two boundaries are decided with it. The factory preset catalog is
injected, in slot order, because the 64 factory presets are M2 and the
parser must not invent their names; custom presets take sorted slots
beyond the factory set whatever catalog a shell supplies. Placement ids
are assigned deterministically in expansion order, so the same song always
imports to the same project.

## Consequences

- Every error message is written for the author of a song, in bars and
  beats, with the vocabulary or the closest name where one helps. No
  message is a translated schema keyword.
- No dependency enters the pure packages for this, so no validator's
  size, code generation, or `eval`-shaped compilation reaches a static
  page. ajv is a development dependency of the tests alone (MIT, about
  1.0 MB unpacked, four dependencies, pinned exactly), so the
  supply-chain surface grows by one test-only validator, stated rather
  than hidden.
- The schema and the structural parser can drift, and the executed
  schema catches what its fixtures, probes, and mutation pools reach,
  which on the first run was already two real disagreements. A
  constraint added to one without the other is a bug; a constraint no
  fixture, probe, or mutation states is the residual risk, and J10
  states what its generator cannot produce.
- The version rule is judged before the shape, so a newer file is refused
  naming both versions instead of field by field. The schema can only
  state a constant there; acceptance agrees, the layer and the message
  are the parser's. A chord bar past 32 slots is the same shape: past
  the schema pattern, a semantic count against the meter to the parser.
  The agreement property is worded around both, never as
  layer-for-layer identity.
- Hand-written grammar code is fuzzed against the engine: generated JSON
  objects must parse to what `JSON.parse` reads, and arbitrary strings,
  bytes, values, and mutated fixtures must return `Either`, never throw.
  Fuzzing establishes that the parser does not throw or hang, not that it
  accepts exactly the right documents; the fixtures and the generated
  arrangement oracle speak to that.

## Note, 2026-12-20: the scanner is hand-written now

The syntax layer as first written did not live up to this ADR or to
the repository's regular expression rule. Its tokens came from one
pattern, `TOKEN_PATTERN`, quantified over the whole uncontrolled
document, which AGENTS.md refuses as a parsing strategy, and the
claim above that a hostile file stays linear was false for it: on
unterminated escaped quotes it rescanned from every quote and was
quadratic, measured outside the suite at 2.7 seconds for 64 KiB.

The tokenizer is now a hand-written scanner in the same module. It
reads whitespace, strings, numbers, literals, and punctuation by
explicit character checks, hands the grammar each token as it proves
it rather than listing tokens first, and stops lexing and judging at
the first error. Stated exactly, the fold still traverses the code
units the document was split into, returning the scanner unchanged
for each one behind the error, so an early error in a large file is
cheap per character rather than free. The decision above otherwise
stands unchanged: the scanner judges the grammar, duplicate keys,
and nesting depth and names offsets itself, and the engine's
`JSON.parse` still builds the value of a document already proven.
The linear claim holds from this change for the scan itself, not
before it: one pass over the document, no input rescanned, and a
container stack bounded at 64. Two honest edges beside it: duplicate
keys are judged by sorting a closed object's keys, linearithmic in
that object's key count rather than linear, and the chunked list
those keys accumulate in copies its list of chunks each time a chunk
fills, which is quadratic in the chunk count with a small constant
(one chunk per 64 keys), not in the document the way the pattern
was. Inside the 4 MiB bound neither is the denial-of-service shape
the pattern was, and neither is claimed away here. Measured outside the
suite on a shared virtual machine, the escaped-quote file is about
190 milliseconds at 4 MiB; a single long string or run of whitespace
is slower than one native match was (about 130 to 260 milliseconds
at 4 MiB), and realistic and token-dense documents are faster. No
timing is asserted in the suite.

Behavior did not change with the mechanism. Characterization tables
read off the old tokenizer before it was replaced keep its exact
offsets, expectations, and found text, and properties judge the
scanner against the engine in both directions the contract allows
(docs/verification/json.md, J3 and J7). One preserved behavior is
named there rather than smoothed over: a literal control character
in a string is refused over the whole Unicode control category, DEL
and the C1 range included, stricter than JSON, and whether to relax
that to JSON is a decision still pending, not one this replacement
made quietly.
