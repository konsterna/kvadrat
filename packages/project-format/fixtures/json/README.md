# JSON composition format fixtures

Shared fixtures for the [JSON Schema](../../schema/kvadrat-song.schema.json),
the parser, and [the specification](../../../../docs/json-format.md).
Schema, parser, specification, and fixtures move together; a fixture
that stops agreeing with any of them is a bug in one of them.

- `valid/` — must pass the schema and every semantic rule.
  `minimal.json` is the smallest useful song. `neon-commute.json` is an
  original complete example: multiple sections, chords including mid-bar
  beat-level changes, overrides, a
  drum fill, accents and ghosts, scenes, mixer, and effects. It is an
  example, not the built-in demo song. `odd-meter.json` is 7/8:
  seven eighth-note chord slots, a continuation across the bar line,
  and fourteen-step drum lanes, because meters are a formula and not
  a fixed list.
- `invalid-schema/` — must be rejected by the JSON Schema alone:
  out-of-range tempo, unknown field, bad note name, a preset on the
  drum track, an unknown chord quality, a garbage chord slot, a clip that is
  both kinds, and
  an unsupported version, and a time signature whose
  denominator is not 2, 4, or 8.
- `invalid-semantic/` — pass the schema and must be rejected by the
  parser's semantic rules (specification section 9): a bar an eighth
  note too long, an unknown clip reference, a wrong drum step count, a
  chords array that does not match the section, a chord bar with the
  wrong number of beat slots, a song opening on a chord continuation
  with nothing to continue, and a note clip on the
  drum track. The M1 import parser executes all of these: the valid
  fixtures parse to projects with musical assertions, and each invalid
  fixture fails with its exact expected message, in
  `tests/json-song-fixtures.test.ts`. The schema itself executes them
  too, in `tests/json-schema.test.ts`: valid accepted by both,
  invalid-schema refused by the schema and by the parser at some layer
  (the unsupported version is the parser's semantic gate), and
  invalid-semantic accepted by the schema and refused semantically.

Each invalid fixture breaks exactly one rule, so a test failure names
the rule that moved.
