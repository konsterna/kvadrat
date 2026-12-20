---
name: project-formats
description: Work on Kvadrat project formats - the chunked binary file, the JSON AI composition language and its JSON Schema, parsers, validation errors, versioning, and migrations. Use before touching packages/project-format or the CLI format commands.
---

# Project formats

Read [AGENTS.md](../../../AGENTS.md) first; it is canonical. Background:
[ADR 0002](../../../docs/adr/0002-json-as-ai-composition-language.md),
[ADR 0003](../../../docs/adr/0003-custom-chunked-binary-format.md),
[ADR 0011](../../../docs/adr/0011-free-clip-placement-canonical-arrangement.md),
and [docs/json-format.md](../../../docs/json-format.md), whose section
11 defines import expansion and export folding.

Formats are public interfaces with a long memory. A project file written
today must load in later versions or be rejected explicitly with a
reason. Never break one silently, and never let a format become a dump
of internal structures.

## Shared rules

- `packages/project-format` is pure: bytes or text in, `Either` out. No
  file system, no DOM, no clock. The web app and CLI own I/O.
- Parse, don't validate: a successful parse returns strict domain types.
  Nothing downstream re-checks ranges or references.
- Strict parsers. Unknown fields, out-of-range values, dangling
  references, duplicate IDs, and wrong types are errors as data, not
  coercions, defaults, or silent repairs. Leniency is a decision that
  needs a written reason.
- Errors are actionable: where (path, chunk, offset), what was found,
  what was expected, and where possible how to fix it. An AI agent
  composing JSON must be able to correct its own file from the message
  alone. Error variants and messages are tested exactly.
- Collect independent errors where that helps the author, rather than
  stopping at the first, but never continue past a structural failure
  that makes later errors meaningless.
- Limits are explicit and enforced before allocation: file size, chunk
  count and length, note and clip counts, string lengths, nesting. A
  hostile or truncated file must fail fast, not hang or exhaust memory.
- Regular expressions are a last resort (AGENTS.md): scanners, split
  and trim operations, and explicit character checks first. A pattern
  stays only for a genuinely regular, bounded spelling of the format's
  own grammar, never quantified over uncontrolled input.

## Binary format

- The format exists and is specified in
  [docs/binary-format.md](../../../docs/binary-format.md), with the
  decisions in ADR 0013: magic, a format version and a required reader
  version, little-endian chunks in any order before TAIL, CRC-32 over
  the header and every chunk, WTF-8 strings, and a criticality flag.
  An unknown optional chunk is skipped by length and an unknown
  critical one refused by name. Optional means ignoring and dropping
  it leaves the same song; data that changes the song is critical and
  raises the required version, a known chunk's fields change only with
  a new payload version, and a raised limit raises the required
  version of any file that needs it. Section 8 of the specification is
  the rule set, with v2 samples as the worked example; follow it
  rather than inventing a compatibility story per change.
- Every length and offset from the file is untrusted. Check it against
  the remaining bytes before reading. Truncation at any point is a clean
  error, never an exception or a partial project.
- CRC mismatch is its own error variant, distinct from a parse error.
- Deterministic writing: the same project serializes to the same bytes.
  No timestamps, map iteration order, or random IDs in the output unless
  the specification says so.
- Keep golden files for each released format version. Loading them is a
  test that never gets deleted. Binary fixtures are stored as base64
  text (`.b64`, wrapped at 64 columns), never as raw binary files;
  tests decode the text before use.

## JSON composition language

- Designed for authors, human and AI: bars and beats rather than raw
  ticks, named tracks and presets, readable note and drum notation as
  specified, sensible required versus optional fields. Internal
  convenience is not a design argument.
- The public JSON Schema, the parser, and the specification move
  together in one pull request. A schema that accepts what the parser
  rejects, or the reverse, is a bug; the schema is executed in CI by
  ajv, development-only, against the shared fixtures, boundary probes,
  and mutated songs (`tests/json-schema.test.ts`, verification J8 to
  J10). A new constraint owes a fixture, probe, or mutation there, and
  string lengths are Unicode code points in schema, parser, and domain
  alike.
- Schema carries descriptions and examples, because agents read it as
  documentation. Examples in docs and schema are real fixtures that CI
  validates, never hand-waved snippets.
- Export is stable and diff-friendly: deterministic key and array order,
  consistent formatting, no incidental churn.
- The arrangement is translated, not copied. The domain and the binary
  hold free clip placements (unique id, track, clip, absolute tick
  start, offset, length); JSON holds section base clips and per-bar
  overrides, and neither side gains the other's vocabulary. Import
  expands exactly: one placement per repetition, a truncated last
  repetition through `length`, a base clip resuming mid-clip after an
  override through `offset`, a `null` override as a gap. Export folds
  placements back only when representable in those terms. Placement
  ids are assigned on import and never appear in JSON.
- The binary is canonical and exact; JSON is composition-level, so
  some projects cannot be said in it. Default export refuses those and
  lists why, writing no file; loss happens only through an explicit
  lossy option that reports every change. Never a silent loss, and
  never a quiet rewrite into a similar song presented as exact.

## Versioning and migrations

1. Decide first: additive and compatible, or a version increase? Write
   the decision down; an ADR if it is hard to reverse.
2. New readers read old versions through a tested migration into the
   current domain model. Old readers meeting a newer version fail with a
   clear "made by a newer version" error, not garbage.
3. Migrations are pure functions with their own tests and golden files,
   including the awkward cases: empty project, maximum sizes, features
   the old version allowed and the new one constrains.
4. Never reinterpret existing bytes or fields with a new meaning.

## Tests required

- Round-trip properties with fast-check: project to binary to project,
  representable project to JSON to project, and JSON to binary to JSON
  stability. Expansion followed by folding needs its own cases:
  truncated last repetitions, resume offsets, `null` gaps, overrides
  with no base clip, odd meters, and arrangements that must be refused
  rather than folded.
- Malformed-input properties: arbitrary bytes and arbitrary JSON never
  throw, never hang, and return `Either`.
- Truncation and single-byte corruption of a valid file.
- Golden files for every released version, plus a hand-written JSON song
  that validates, converts, and loads back identically.
- CLI behavior thinly: exit codes, stderr messages, no partial output
  file left behind on failure. The CLI exists
  ([docs/cli.md](../../../docs/cli.md), propositions C1 to C5): files are
  the output, refusal writes nothing, the input is never the output,
  `--lossy` is explicit and reported on stderr, and the shipped factory
  catalog is the 64 factory presets since the M2 first slice. A format
  change that moves a message or a
  refusal moves the CLI tests and that document in the same pull request.
- The proposition list, in the same pull request.
  [docs/verification/](../../../docs/verification/README.md) names what
  each format slice owes, and it lands with the behavior: notation
  fuzzing over arbitrary and notation-shaped strings (F1 to F3, whose
  status whoever integrates that slice updates), import expansion
  landing inside the domain propositions and schema/parser agreement
  executed against the schema itself, JSON round-trip for
  representable projects with refusal and lossy reporting checked against what actually changed,
  and binary round-trip identity with byte fuzzing, landed as B1 to B7
  (generated projects, exhaustive codes, maximum counts, arbitrary
  and CRC-rebuilt mutated bytes, truncation at every point,
  single-byte corruption at every byte, unknown chunks, limits before
  allocation, and the version 1 golden file). A format change extends
  those propositions and keeps every golden file loading.
  Fuzzing establishes that a parser does not throw or hang, not that
  it accepts exactly the right documents; the acceptance oracles and
  generated-valid-input properties speak to that, so a slice needs
  both. Stated seeds, bounded run counts, counterexamples kept as
  regression tests. Longer fuzz campaigns are periodic, and anything
  they find is reduced into the ordinary suite.

## Done means

`pnpm verify` passes, schema, specification, fixtures, and examples
agree, the version decision is recorded, and the pull request states
compatibility in both directions: old files in new code, new files in
old code.
