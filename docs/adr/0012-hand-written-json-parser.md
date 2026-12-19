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
the same pull request. The fixtures are executed against the parser; no
schema validator runs in CI yet, and adopting one is a pending maintainer
decision (docs/verification.md, J5).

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
  page, and the supply-chain surface does not grow.
- The schema and the structural parser can drift, and only the fixtures
  and review catch it. A constraint added to one without the other is a
  bug the fixture for that rule exists to expose; rules with no fixture
  are the residual risk, stated plainly.
- The version rule is judged before the shape, so a newer file is refused
  naming both versions instead of field by field. The schema can only
  state a constant there; acceptance agrees, the layer and the message
  are the parser's.
- Hand-written grammar code is fuzzed against the engine: generated JSON
  objects must parse to what `JSON.parse` reads, and arbitrary strings,
  bytes, values, and mutated fixtures must return `Either`, never throw.
  Fuzzing establishes that the parser does not throw or hang, not that it
  accepts exactly the right documents; the fixtures and the generated
  arrangement oracle speak to that.
