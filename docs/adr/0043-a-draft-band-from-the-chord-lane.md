# ADR 0043: A draft band from the chord lane - pure, deterministic, ordinary clips

- Status: Accepted
- Date: 2026-12-22
- Extends: [ADR 0028](0028-sections-are-reusable-parts.md) (the part
  and its self-contained chord lane) and
  [ADR 0031](0031-two-hierarchies-and-entering-a-loop.md) (clips hold
  no sound; tracks own it)
- Direction it takes the first slice of: [docs/future.md](../future.md)
  section 1

## Context

The largest gap in the product is the empty part: chords chosen,
nothing sounding. Kvadrat's essence is not only a web DAW - it is a
data structure and a CLI an agent can compose through - so generation
that lived in a component, or needed a server, or wrote a special
layer the editor cannot touch, would contradict the model it claims
to serve. Random generation was the obvious temptation and the wrong
one for a first slice: a seed is a parameter nobody can reason about,
unrepeatable drafts cannot be tested for chord truth, and the point
is a starting point to react to, not a slot machine. Overwriting was
the real danger: a generator that quietly replaces a person's bass
line teaches the person never to press the button again.

## Decision

Generation is a pure domain module (`packages/domain/src/draft.ts`)
behind one command, `generate-draft`, and every shell states that
command and nothing more: the Sections dialog in the web app, and
`kvadrat draft` in the CLI. One gesture is one undo step; a refusal
changes nothing.

- From one section definition's per-beat chord lane and the project
  meter, the draft writes the voices asked for - bass, arpeggio, pad,
  drums - as ordinary clips placed whole inside that part. No
  generated objects, no hidden state, no format change: binary and
  JSON see clips and placements, because that is all there is.
- Three named styles, a typed union handled exhaustively: technopop
  (octave eighths, sixteenth arpeggio, four on the floor), chiptune
  (tracker bounce, up-and-down arpeggio, noise pop band), and lullaby
  (roots held per chord, walking eighths, rim and shaker). No
  parameter panel, no seed, no randomness: the same project and
  request always write the same notes and the same identifiers, the
  identifiers derived as the first free `draft-<n>-<part>` names in
  the project as it stands.
- Harmony is read, never guessed. Every chord quality in the model
  has its intervals, exhaustively, extensions included; a slash chord
  puts its stated bass under the chord; a continuation carries its
  state; a no-chord beat is pitched silence over drums that keep
  playing. A part with no chords, a voice with no track of its role,
  no parts, and a part past the 32-bar clip limit are named refusals.
- Tracks are found by role - the first bass, arp, and pad chip tracks
  and the drum track - never by position, and never a fallback onto a
  track meant for something else. Clips carry no sound, so a draft
  sounds through the presets already chosen.
- Nothing written by a person is overwritten quietly. `fill-empty`,
  the default everywhere, refuses the whole draft where any asked-for
  track holds a placement in the part. `replace` is the explicit
  choice, and even then only those tracks' placements in that one
  part go; the clips stay in the project.
- The meter is the project's whole, patterns stated per beat, so 3/4
  and 6/8 draft as honestly as 4/4. Tempo changes no tick, as
  everywhere in the model.
- The CLI judges its input by content, JSON or binary, and writes the
  canonical binary project always, so a JSON representability
  question can never lose a draft; `binary-to-json` asks it after.
- Structure templates (`docs/future.md` section 2) are deliberately
  the second slice, not this one: a template gives the shape, and it
  should land knowing what a draft inside a part already does.

## Consequences

A draft is chord-true by construction and tested so, but musical
quality is unheard until someone listens: plain conventional patterns
may be dull, velocities and registers are first guesses, and the
audition is owed, recorded in the verification propositions, never
asserted by a test. Determinism means the same chords always draft
the same band; variation is the person's editing, or a later decision
with a stated seed, not hidden randomness. One clip per voice refuses
parts past 32 bars in this slice. A part whose bass track was given
another role refuses by name instead of drafting somewhere surprising,
which will occasionally read as strictness. The draft writes no melody
and no lead: the top line stays the person's, which is the product
claim, not an omission.

## Addendum, 2026-12-22: the draft states exactly in JSON

The draft's short-of-the-grid lengths (210 and 100 ticks) at first
could not be stated in JSON, so a drafted song exported only lossily.
[ADR 0048](0048-fraction-durations-and-velocity-suffixes.md) grew the
notation instead of quantizing the draft: fraction durations and drum
velocity suffixes make every draft style round-trip through exact
JSON, clips identical, and the CLI tests hold that.
