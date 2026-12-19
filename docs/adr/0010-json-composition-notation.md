# ADR 0010: JSON notation: structure in JSON, content in strings

- Status: Accepted
- Date: 2026-12-19

## Context

ADR 0002 made JSON a designed composition language but left its shape to
M1. The forces are opposed. An agent needs a song it can write in one
pass and correct from error messages alone: few tokens, musical units,
no generated ids, no arithmetic it is bad at. A strict format needs
exact limits, no silent repair, and a schema that means something. One
object per note satisfies the second and fails the first: thousands of
lines, raw positions, and mistakes that are hard to localize. A free
text mini-language for the whole song satisfies the first and gives up
schema validation, editor support, and diff-friendly structure.

A second question is exactness. The project model is tick-based and the
UI will allow edits no notation spells. If JSON must carry everything,
it grows tick-level fallback objects and becomes a dump of internal
structures, which ADR 0002 forbids. If JSON quietly quantizes, export
loses music without saying so.

## Decision

Structure is JSON; content is compact strings. The full specification
is [docs/json-format.md](../json-format.md) and the structural contract
is the JSON Schema in `packages/project-format/schema/`.

- Sections, chords, tracks, clips, scenes, presets, mixer, and effects
  are plain JSON with strict schema validation: no unknown fields,
  enums, ranges, patterns.
- Notes are a string notation: pitch names, `+` chords, `.` rest, `-`
  tie, optional validated bar lines, `4n`-style durations with dots and
  triplets, inherited durations, optional `!` velocity. Drums are step
  strings, `x > o .`, one bar per string, sixteenth or thirty-second
  resolution by length.
- Arrangement in JSON is section-level clip assignment with
  repetition, plus per-bar overrides for fills and silence. There is
  no bar-by-bar timeline in JSON. That is the composition language
  only, not the internal model: the domain's canonical arrangement
  is free clip placement, import expands base clips and overrides
  into placements, and export folds them back only when
  representable. See
  [ADR 0011](0011-free-clip-placement-canonical-arrangement.md).
- Chords and key are semantic guidance only. Musical lint is not part
  of version 1. Amended 2026-12-19, the same day and before any parser
  existed, on the project owner's decision: a chord can change on any
  beat, not only at bar lines. A bar is one slot for the whole bar or
  one slot per beat (the time signature numerator, so eighth-note
  slots in `6/8`), `.` continues the previous chord across bar and
  section boundaries, and `N.C.` states no chord. Half-bar changes are
  ordinary technopop writing, and a chord lane that cannot say them
  would be wrong in the genre the format exists for. The rejected
  alternative was equal division by slot count (`"Am F"` as half a bar
  each): shorter, but the same rhythm gains several spellings and a
  change on beat 4 becomes unsayable.
- Also amended 2026-12-19 on the owner's decision: there is no fixed
  list of time signatures. The denominator is 2, 4, or 8 and the
  numerator is free from 1 to 32. Bar length, chord slots, and drum
  steps are formulas of the meter, never table lookups, and every legal
  meter is exact at PPQ 480. A fixed list would have made `13/8` a
  format change; the cost is that absurd bars are legal and the UI must
  survive them rather than the format forbidding them. Tempo stays an
  integer number of quarter-note BPM, confirmed as-is.
- Validation is three layers: JSON syntax, JSON Schema, and an
  enumerated semantic rule list. The schema enforces token syntax and
  says plainly that bar arithmetic is semantic. Errors name the clip,
  bar, and size of the difference in musical units.
- Exact data belongs to the binary project and to MIDI and data export.
  JSON export refuses an unrepresentable project by default and lists
  why; loss happens only through an explicit lossy option that reports
  every change.

## Consequences

- A song an agent writes is short enough to review as a diff, and the
  correction loop runs on error messages rather than on a browser.
- The notation is a small language that must be parsed, tested, and
  kept in agreement with the schema pattern and the specification.
  Three artifacts describing one grammar is a standing cost, paid with
  shared fixtures.
- Some projects cannot be exported to JSON by default. That is a real
  limitation a user will meet after micro-editing in the piano roll, and
  the refusal message and the lossy report have to be good enough to
  make it understandable rather than infuriating.
- Section-level arrangement cannot say everything the timeline can.
  Overrides cover fills and drops; genuinely irregular arrangements
  stay binary-only or go through lossy export.
- The fixed chord-quality list, twelve drum sounds, and duration set
  will eventually want additions. Section 12 of the specification makes
  that a version decision, not a quiet widening.
