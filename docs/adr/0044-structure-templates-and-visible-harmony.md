# ADR 0044: Structure templates and visible harmony - a skeleton of parts, chords as information

- Status: Accepted
- Date: 2026-12-22
- Extends: [ADR 0028](0028-sections-are-reusable-parts.md) (parts and
  the sequence of instances with exceptions) and
  [ADR 0043](0043-a-draft-band-from-the-chord-lane.md) (generation as
  a pure command over ordinary data)
- Direction it takes the second slice of: [docs/future.md](../future.md)
  sections 2 and 4

## Context

The draft band filled a part; nothing filled a song. A new project
still opened on one four-bar part, and the distance from there to a
whole arranged form - intro, verses, choruses, a bridge, an ending -
was the distance the product argument names (`docs/future.md`): not
DAW completeness, but how fast a finished song exists. The other gap
was quieter: a part states a chord lane and a clip states notes, and
no screen showed them together, so a person wrote a melody against
harmony they had to hold in their head.

Two temptations were refused on the way. A template that writes
clips, or a whole demo song, would hand a person somebody else's
music to delete; and a template that silently replaces an
arrangement would orphan music already placed. Harmony help had its
own temptation: a lint that forbids out-of-chord notes would be a
rule the music never agreed to.

## Decision

Structure is one pure domain module (`packages/domain/src/template.ts`)
behind one command, `apply-structure-template`, stated by the Song
dialog in the web app and by `kvadrat template` in the CLI. One
gesture is one undo step; a refusal changes nothing.

- Three named shapes: `pop-form` (intro, verse, pre-chorus, chorus,
  verse, pre-chorus, chorus, bridge, dropped chorus, final chorus),
  `aaba` (the 32-bar standard), and `technopop-form` (whose outro
  is its intro part again). A template writes section definitions
  and sequence instances only - no clips, no placements, no notes -
  and parts are reused, never copied: the pop form holds one chorus
  definition and sequences it four times.
- The dropped chorus is expressed the way the model already
  expresses it (ADR 0028): the chorus instance with tracks
  silenced, the drum track and the bass and arpeggio roles, found
  by role and never by position. It is an instance exception, not
  a part.
- Harmony is a stated choice, `empty` or `suggested`. Suggested
  progressions are scale degrees, read against the project's key -
  C major where the song states none - one whole-bar slot per bar,
  the fifth degree of a minor key stated as the dominant seventh
  minor songs lean on. The lane a template writes is ordinary
  chord data, replaceable like any other; `empty` states no lane.
- Nothing written is discarded quietly. Where any part already
  holds a placement, the whole template is refused by name
  (`template-would-discard`, naming the first such part). Unplaced
  clips are not the arrangement and stay, as do tracks, presets,
  scenes, and the stated key.
- Deterministic, as the draft is: identifiers are the first free
  names of each part's own shape in the project as it stands.

The chord lane is also resolved once, in the domain
(`packages/domain/src/harmony.ts`): one chord state per beat,
continuations carrying the state before them, and a chord's pitch
classes derived from the one interval table the draft reads, so
every reader agrees about what a quality means. The piano roll
reads that resolution where its session names a placement: the
part's lane aligned to clip ticks through the placement's window,
the chord's name in the ruler, its tone rows lit, and a note
outside the chord standing at its start drawn dimmed. Assistance,
not correction - every row still takes a note, and a clip with no
placement, or a part stating no chords, shows no marks at all.

## Consequences

A template is a skeleton to react to, not a song: bar counts and
progressions are the plain conventions of each form, stated so a
person replaces them, and their musical worth is an audition, as
the draft's was. Suggested chords in a stated key are diatonic by
construction, which is the point of a starting lane and its limit.
Applying a template to a song whose parts are all empty still
replaces their names and the sequence whole - that is what the
command says, in one undo step - and a song with any placed music
refuses, which will occasionally read as strictness until parts can
be templated one at a time. The piano roll's marks follow the
placement the editor opened through, so the same clip placed in
two parts shows each part's harmony in its own session; a clip
opened from the library shows none, because no part is standing
there to state one.
