# ADR 0003: Custom chunked binary project format

- Status: Accepted
- Date: 2026-12-19

## Context

Projects need a native file: compact, fast to load, exact, and able to
embed user samples in v2 so a project stays portable as one file. JSON
alone is bulky with embedded audio, invites hand edits the loader must
then survive, and makes exact numeric round-trips a matter of text
formatting. An existing DAW or tracker format would import another
product's model, constraints, and history, none of which match clips,
scenes, presets, and two drum kits.

## Decision

A custom chunked binary format, extension `.kvadrat`.

- Magic number, format version, little-endian chunks, CRC. Unknown
  chunks are skipped by length, so additive features do not break older
  readers that can safely ignore them.
- A strict parser returning errors as data. Every length and offset is
  untrusted and checked against the remaining bytes; truncation,
  corruption, and CRC mismatch are clean, distinct errors, never
  exceptions or partial projects.
- Explicit limits on size, chunk count and length, and element counts,
  enforced before allocation.
- Deterministic writing: the same project serializes to the same bytes.
- Golden files for every released version, loaded in tests forever.
  Version increases come with a pure, tested migration; a newer file in
  older code fails with a clear message.
- Existing bytes are never reinterpreted with a new meaning.

## Consequences

- Kvadrat owns a format, its specification, and its compatibility
  burden. The binary format specification is a v1.0.0 deliverable.
- Chunking buys additive evolution, but only if chunk discipline is
  kept: new data in new chunks, lengths always honored.
- Two formats must carry the same song, so round-trip property tests
  across binary and JSON are part of the cost of every model change.
- Nobody else's tool reads `.kvadrat` files. JSON and WAV are the
  interchange paths, which is another reason JSON is first-class.
