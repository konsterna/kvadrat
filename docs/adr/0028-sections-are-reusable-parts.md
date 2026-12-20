# ADR 0028: Sections are reusable parts, and the song is a sequence

- Status: Accepted
- Date: 2026-12-20
- Supersedes: [ADR 0011](0011-free-clip-placement-canonical-arrangement.md)

## Context

ADR 0011 made free clip placement canonical: one flat list of
placements at absolute ticks, with sections as markers over it. That
served timeline gestures well, and it failed the way a pop song is
actually written and revised. A chorus that returns three times was
three real copies. Fixing the hook meant finding every copy, and the
model could not say "the same chorus, except the fill, except the
dropped one before the final" at all; it could only say where every
block stood. The JSON language already thought in sections, so the
canonical model was the odd one out, and the format is not yet frozen
(no v1.0.0), which makes this the cheap moment.

Four shapes were weighed:

- **A. Clips own their sound.** Rejected. A track owning the preset or
  kit is the DAW standard for a reason: one voice, one mixer channel,
  clips as pure notes or steps that can move between tracks. Sound in
  the clip makes "the same line on the square instead" a copy.
- **B. Closed clips, free timeline.** Rejected as the whole answer.
  Placements still copied per return, so the revision problem stays.
- **C. Section copies with a shared origin flag.** Rejected. Copies
  that promise to stay in sync are a synchronization bug with a user
  interface; every edit must decide whether it propagates, and files
  can hold states the editor swears cannot happen.
- **D. Section parts plus a sequence.** Reason Blocks and the Cubase
  Arranger track are the precedent: a part defined once, sequenced
  many times, per-appearance exceptions stated as exceptions. This is
  the decision.

## Decision

- Clips have no sound. Tracks own sound (preset or drum kit), and
  tracks belong to the song. Unchanged, now stated as decided.
- A `SectionDefinition` is a reusable part: identifier, name, bars,
  chords, and placements at ticks relative to the part. Placements
  are closed inside the part: a placement never crosses a section
  boundary. Notes and hits start inside their placement window and a
  written note ends at its window, exactly as before; drum ring-out,
  envelope release, and effect tails may sound past the boundary,
  exactly as before. Free any-tick placement, trimming, and offsets
  survive inside a part, which is where ADR 0011's gestures live.
- A part's chord lane is self-contained: its first stated slot is
  never a continuation. A part must mean the same music wherever it
  is sequenced, so it cannot borrow a chord from its predecessor.
  Continuations still chain inside the part.
- The song is a sequence of `SectionInstance`s: the part, an optional
  label ("chorus-2"), per-instance overrides, and silenced tracks.
  An override names one track and one 1-based bar and states a clip
  in full or silence for that bar; it must fit inside the part, must
  not overlap another override on the track, and must not name a
  silenced track. Silenced tracks are the dropped chorus: the whole
  part returns with voices missing, no copy. There are no real
  copies anywhere: editing a definition changes every instance.
- Limits: 64 definitions, 512 instances, 512 song bars, 4096
  definition placements in total. An unused definition is allowed; a
  sequenced definition cannot be removed.
- The absolute timeline is a derived reading, never stored.
  `expandSequence` is pure and tick-exact: instances in order,
  silenced tracks dropped, overrides cutting the part's material out
  of their bars (the rest resuming at the offset it would have
  reached) and putting their clip or silence in its place. A project
  carries the expanded placements and instance markers beside its
  stated data, and the renderer and loop engine consume that reading
  unchanged, so sample exactness is inherited, not re-argued.
  Expanded identifiers are deterministic (`x-<n>`) and derived: they
  renumber across edits, so anything durable addresses an instance
  plus a definition placement, which the expansion also states.
- Scenes stay scenes. A scene is a launchable clip-per-track
  performance state; a section is multi-placement, multi-bar
  arrangement material with exceptions. Making one the other would
  conflate arrangement with performance and lose the loop machine's
  bar-quantized launch semantics ([ADR 0022](0022-loop-machine-bar-quantized-performance.md)).
- JSON: `sections` defines each part once (names unique), and an
  optional `sequence` references them by name. An entry is a bare
  name or an object with `section`, optional `name`, `overrides`, and
  `silencedTracks`. Without a sequence, parts play once each in
  order, so simple songs stay as writable as before. Definition-level
  base clips and per-bar overrides remain the authoring shorthand
  inside a part.
- Binary: the format is unfrozen, so version 1 simply changes.
  `SECT` holds definitions with their relative placements, `SEQU`
  replaces `PLAC` with the instances, and the golden file is
  regenerated before any release froze it. No migration is owed to
  files nobody was promised.
- Export exactness ([ADR 0014](0014-json-export-exact-placement-equivalence.md))
  now means the parts and the sequence, not the expanded song: each
  definition folds once, the sequence states labels, overrides, and
  silences, and an identity sequence is omitted. Export never makes
  copies to say a return. Duplicate definition names are refused,
  because JSON names parts. The old placement-crosses-section refusal
  is deleted: the domain cannot state one.
- Commands cover definition CRUD, placement inside a part, instance
  insert, remove, and reorder, and override and silence set and
  clear. The old timeline commands remain as shims until the modes
  interface replaces them: an absolute edit lands in the part under
  it, so a repeated block edits every return, and a block shaped by
  an instance override is refused rather than silently rewriting the
  part. Inserting or removing a section shifts later instances whole.

## Consequences

- A chorus is fixed once. Exceptions are visible as exceptions, in
  the domain, in JSON, and in a diff.
- A placement cannot cross a section boundary, so a pad held over the
  join is two placements (its tail still rings). A chord cannot be
  borrowed across parts. Both are the price of a part meaning one
  thing, and both were representable states before.
- There is no per-instance chord override: a final chorus whose last
  bar reharmonizes is its own part. Adding one later is possible
  before the format freezes, and is not smuggled in now.
- The current timeline interface draws the expanded song. It compiles
  and edits honestly through the shims, but it does not yet explain
  propagation, edit overrides, or offer parts and sequence modes.
  That interface is the next pull request, deliberately not this one.
  It landed as the five modes of
  [ADR 0029](0029-five-modes-in-hierarchy-order.md); the paragraph
  above is this record's moment, not the standing screen.
- The demo songs were rewritten as parts plus sequences and render
  byte-identically (SHA-256 of the 48 kHz WAV, before and after), as
  does the Neon Commute example, which needed no rewrite.
