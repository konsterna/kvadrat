# ADR 0002: JSON as the AI composition language

- Status: Accepted
- Date: 2026-12-19

## Context

A long-term purpose of Kvadrat is AI composition: an agent writes a
technopop or chiptune pop song, a person opens it, edits it, and hears
it. That needs a text format an agent can author from documentation
alone, validate without a browser, and correct from error messages. A
JSON dump of internal structures, with raw ticks, generated IDs, and
every field mandatory, is technically text and practically unauthorable.
MIDI is a performance format: it has no clips, sections, presets,
chord lanes, or drum kits, so it cannot carry a Kvadrat song.

## Decision

JSON is a designed, public composition language, equal in standing to
the binary format.

- A public JSON Schema with descriptions and examples, because agents
  read the schema as documentation.
- Musical units: bars and beats, named tracks, clips, and presets,
  readable note and drum notation as specified. Required fields are
  what a song must say; defaults are documented, not guessed.
- Import, export, and validation in the app and in a CLI
  (`validate`, `json-to-binary`, `binary-to-json`), so the loop of
  write, validate, fix runs headlessly.
- Strict parsing with actionable errors: path, what was found, what was
  expected, how to fix it. Independent errors are collected where that
  helps the author.
- Deterministic, diff-friendly export. JSON and binary carry the same
  song; anything JSON cannot represent is a recorded decision, never a
  silent loss.
- Examples in docs and schema are fixtures that CI validates.

## Consequences

- The JSON design is product design and takes real time in M1, before
  there is a UI to hide behind. That is intended: if an agent cannot
  write the format, the model is probably unclear for people too.
- Schema, parser, specification, and fixtures must move together in
  every change, which is a standing cost.
- The format is a public interface with compatibility obligations.
  Versioning and migrations apply to JSON exactly as to binary.
- MIDI import and export remain a v1.1 candidate for interchange, not a
  substitute for the composition language.
