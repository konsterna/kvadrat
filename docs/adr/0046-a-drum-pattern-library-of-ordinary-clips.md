# ADR 0046: A drum pattern library of ordinary clips - grooves per beat, fills from their ending

- Status: Accepted
- Date: 2026-12-22
- Extends: [ADR 0043](0043-a-draft-band-from-the-chord-lane.md)
  (generation as a pure domain module behind one command, shells
  stating the command and nothing more)
- Direction it takes: [docs/future.md](../future.md) section 3

## Context

Fills are the per-bar override a sequenced part most often wants,
and the hardest thing for a beginner to write cold; grooves are the
other half of the same cold start, a drum part that exists before
it is good. The draft band (ADR 0043) already writes drums, but only
as one voice of a band drafted from a part's chords, in a style's
own pattern. A library is a different gesture: one named pattern,
chosen on its own, added to the clip library to be placed wherever
the person wants it - most of all as the fill an instance override
swaps in for one bar.

The temptations were the same as the draft's: a pattern format of
its own (a second model beside clips), generation in a component,
and patterns copied from famous songs. All three contradict the
model. Patterns imitating specific songs would also break the
repository's standing rule: no asset imitates a specific artist,
song, or commercial product.

## Decision

The library is a pure domain module
(`packages/domain/src/drum-patterns.ts`) behind one command,
`add-drum-pattern`, and every shell states that command and
nothing more: the Pattern library dialog in Clips, and
`kvadrat pattern` in the CLI. One gesture is one undo step; a
refusal changes nothing.

- Seven named patterns, stated as data in the domain: four on the
  floor, eight beat, sixteen beat, half time, and double time as
  one-bar grooves, and fills of one and two bars. They are composed
  for this library from the common vocabulary of pop drumming - a
  backbeat, hats on the offbeat, a descent down the toms - and
  imitate no specific song, artist, or product. Their provenance
  is this decision and the module's own statement.
- A pattern names sounds, never samples, over the twelve sounds of
  the shared kit layout, so it is kit-agnostic by construction: the
  same pattern over the acoustic and electronic kits is the same
  clip, and switching the project's kit afterward changes how it
  sounds, never what it states.
- What lands is one ordinary drum clip, unplaced, under an
  identifier the shell states, as every fresh identifier in this
  model is stated by its shell. No pattern object, no hidden state,
  no format change: binary and JSON see a drum clip, because that
  is all there is. Placing it is the person's next gesture, with
  the ordinary placement commands.
- Grooves are stated per beat, the draft's way: a hit stands on a
  beat chosen by role - every, first, odd, even, the middle, the
  last - at a sixteenth of that beat, so a groove reads the
  project's meter whole and no hit is dropped or moved to fit.
- Fills are stated from their ending: each fill hit counts
  sixteenths of a beat back from the pattern's end, so the landing
  is the invariant across meters - a shorter bar keeps the ending
  whole, a longer one grooves longer before it. Where the meter
  gives the pattern fewer steps than the fill states, the whole
  insertion refuses by name (`pattern-does-not-fit`) rather than
  truncating the fill into a different one. A fill ends on the
  kick; the crash it leads into is the next bar's first hit, the
  part's or the person's to state, never smuggled past the clip's
  end.
- Deterministic, like the draft: no seed, no randomness, no clock.
  A clip name already taken refuses with the project's own
  `duplicate` error, and the clip limit with its own `clip-count`,
  both from the revalidation every command passes through; the
  dialog offers the first free name of the pattern's own shape,
  and the CLI takes the name as an option with the pattern's own
  as its default.

## Consequences

A pattern is a starting point with the same status as a pattern
written by hand: editable in the drum sequencer, placeable,
deletable, and indistinguishable in the file from one typed in
step by step. The library is deliberately small - seven patterns,
no variations, no parameter panel - because its point is the cold
start, not coverage; more patterns are more data in the same
table, a later decision with its own audition. Velocities and the
fill's build are first guesses, unheard until auditioned, recorded
as owed in the verification propositions. Grooves in meters past
4/4 are the per-beat reading's honest consequence - six kicks in
6/8 - and fills refuse in bars too short to hold their ending,
which will occasionally read as strictness; both are stated
rather than smoothed over.

## Addendum, 2026-12-22: pattern velocities state exactly in JSON

Pattern velocities sit between the three step levels, which JSON 0.1
could not state; exact export refused every pattern clip.
[ADR 0048](0048-fraction-durations-and-velocity-suffixes.md) added
the velocity suffix (`x!118`), and all seven patterns now round-trip
through exact JSON, clips identical, held by the CLI tests.
