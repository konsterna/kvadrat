# ADR 0014: JSON export representability is exact placement equivalence

- Status: Accepted
- Date: 2026-12-20
- Note: [ADR 0028](0028-sections-are-reusable-parts.md) makes exactness mean the parts and the sequence, never copies of a return; the exact-or-refused rule here stands.

## Context

ADR 0011 made free clip placement canonical and left export a matching
problem: fold placements back into section base clips and per-bar
overrides only when representable, refuse by default, lose only on
request. Implementing it forced the question that document did not
answer. Representable against what?

Two criteria are available. Exact placement equivalence: a spelling
counts only where importing it gives the same blocks back, clip, track,
start, offset, and length. Same-sounding arrangement: a spelling counts
where the resolved timeline is the same, whatever blocks produced it.
They differ on ordinary data. A silent clip trimmed to half a bar
sounds like nothing placed. A clip whose first bar is rests, placed
from its second bar, sounds like the whole clip. Two touching blocks of
one clip can sound like one longer block, and a note truncated by a
placement end can sound like a shorter note in another clip. Under the
second criterion all of those export cleanly and come back as different
projects.

The forces: JSON is a composition language, and a user who exports,
edits a bar, and re-imports expects the blocks they arranged, not a
re-blocking of the same sound. Default export is the exact promise in a
format that is otherwise honest about not being exact; the binary is
canonical, and loss already has an explicit mode with a report. A
same-sounding check is also the harder one to state and test: it needs
timeline equality over truncation, resume windows, swing, and drum
ring-out, and every future playback rule would silently change what
export accepts. Placement equivalence is a finite matching problem over
bars, independent of how the music sounds.

## Decision

Representability is exact placement equivalence, and the round-trip
proposition is stated in `docs/json-format.md` section 11 with its
exceptions named rather than smoothed over.

- Folding searches, per section and track, a base clip or none plus
  non-overlapping per-bar overrides whose expansion is exactly the
  placements stated: one block per repetition, truncated last
  repetitions, resume offsets, and `null` gaps included. Fewest
  overrides wins, then the most bars carried by the base, then name
  order, so the spelling is deterministic and the override limit is
  judged against the fewest.
- What equality does not carry, because JSON has no words for it:
  placement ids (import assigns its own), preset slot numbers (a track
  names a preset; custom definitions compare by name), the injected
  factory catalog itself, array order JSON does not state (clips by
  name, tracks by index, content sorted), and chord continuation
  spelling (the chord on every beat is preserved, the original
  continuations are not). Everything else is exact: metadata, meter,
  key, swing, kit, track indexes and mixer, clip content including
  unused clips, sections and resolved chords, placements, scenes,
  custom presets including unused ones, and effects.
- Tracks are omitted only where import recreates them: trailing padding
  exactly as import states it. An empty interior track is listed,
  because omitting it would move every later track's index, and a
  trailing track with a name, a mixer, a role, or a reference is not
  padding.
- Note notation is exact where the notation can say it: events one at a
  time, chords of at most eight distinct pitches sharing a duration and
  velocity, and every note and gap a sum of legal durations, ties
  included. Drums are the thirty-second grid at ghost, normal, or accent
  velocity. Refusal lists every unrepresentable item as typed data.
- Lossy export is a separate explicit transform, never a flag on the
  exact one in spirit: notes and hits quantize to the thirty-second
  grid, placements to whole bars inside their section, what cannot fold
  drops, and every change is in the result. What loss cannot repair (no
  clips, no preset anywhere to name, a document past the file limit) is
  still refused as data. No preset name is invented.

## Consequences

- Some arrangements that sound identical to a JSON song are refused by
  default, and the refusal has to explain blocks, not sound. That is the
  accepted cost of an exact promise; the lossy report is where a user
  who only cares about the sound goes, and it says what moved.
- Export never rewrites a project into a similar one and calls it exact,
  and the property test can state its equality in one canonical form
  instead of a playback model. A future playback rule cannot change
  what export accepts.
- Folding is a search, bounded by sections, tracks, and bars, and a
  project with many clips per section pays for candidates. The bounds
  are the domain's (64 sections, 8 tracks, 64 bars), and the search is
  dynamic programming over bars, not backtracking over placements.
- The exceptions are real and visible: a re-imported song has new
  placement ids, custom presets in sorted slots, and canonical chord
  continuations. Anything that needs those preserved uses the binary
  project, which is what it is for.
