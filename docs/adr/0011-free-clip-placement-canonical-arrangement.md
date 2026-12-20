# ADR 0011: Free clip placement is the canonical arrangement

- Status: Superseded by [ADR 0028](0028-sections-are-reusable-parts.md)
- Date: 2026-12-19

## Context

M1 is in progress and the domain model is being built. The JSON format
is specified ([ADR 0010](0010-json-composition-notation.md),
[docs/json-format.md](../json-format.md)), but no parser, import,
export, or editing UI exists yet, so the shape of the arrangement in
the domain can still be decided on its merits rather than inherited
from whichever document was written first.

JSON spells an arrangement at section level: a base clip per track
that repeats through the section, plus per-bar overrides for fills
and silence. That is a good composition language. An agent writes a
chorus once and says what changes, instead of enumerating every bar,
and section 6 of the JSON specification defines the repetition and
resume rules exactly.

It is a poor model for a timeline editor. The ordinary arrange
gestures of chiptune pop are things like dropping the synth for the
bar before the chorus, bringing the arp in halfway through the
intro, ending a pad two beats early so the fill speaks, or starting
a clip from its second half. On a timeline each of those is one drag
of a block or an edge. As section base clips plus overrides each is
an encoding puzzle: which override, on which bar, what does the base
clip resume at, and some of them, such as a clip ending mid-bar or
starting off a bar line, cannot be said at all. A domain built on
base clips and overrides is a pattern machine with a timeline drawn
over it, and every Arrange mode gesture would have to be translated
into override arithmetic and back, with the untranslatable gestures
forbidden.

[ADR 0002](0002-json-as-ai-composition-language.md) already says JSON
is a designed composition language, not a dump of internal
structures, and ADR 0010 says exact data belongs to the binary
project. The JSON specification's section 11 left a tension open: it
spoke of placements the binary can hold and JSON cannot say, without
the domain having decided what a placement is. This ADR decides it.
The internal model serves the instrument; the composition language
serves the author; import and export translate between them.

## Decision

Free clip placement is the canonical arrangement in the domain, and
therefore in the binary `.kvadrat` project. Section base clips and
overrides exist only in JSON, as an authoring shorthand. They are
not stored in the project, not edited in the UI, and not known to
the domain.

A placement is:

- `id`: a unique placement identifier, stable across edits, so
  commands, selection, and undo can name one block;
- `track` and `clip`: what plays, and where;
- `start`: an absolute tick in the song. The domain allows any
  tick. Snapping to bars and beats is a UI behavior, not a domain
  rule;
- `offset`: how many ticks into the clip playback begins, the trim
  at the front;
- `length`: how many ticks actually play, the trim at the back.
  Length is positive.

Invariants, enforced at the parse and command boundaries like every
other project invariant:

- `offset + length` is at most the clip length. There is no looping
  inside a placement; repetition is multiple placements, which is
  what duplication in the UI produces. Both ends trim: a placement
  can start mid-clip, end mid-clip, or both.
- Placement ids are unique in the project.
- Placements on the same track do not overlap. Touching is allowed:
  intervals are half-open, so one placement may start at the tick
  another ends.
- Every placement fits within the song: it starts at or after tick
  zero and ends at or before the song length. A placement may cross
  a section boundary; sections are markers, not containers.

Sections are markers, not arrangement. A section has a name, a
length in bars, and a chord lane with one slot per beat where chords
are stated. Sections tile the song in order with no gaps, and the
song length is the sum of the section bars. A section holds no clip
assignments. Inserting or removing a section in v1 does not shift
placements, whose starts are absolute; that is deliberate, not an
oversight. If the song shrinks past the end of a placement,
revalidation rejects the edit rather than truncating or moving music
silently. Ripple editing, if it is ever wanted, is a later decision
with its own command semantics.

Scenes are unchanged: a Loop mode scene assigns at most one clip per
track, over the same clips, and never affects the arrangement.

The timeline derived from placements has fixed boundary rules, the
same in playback and in every export:

- A note or drum hit sounds if and only if its clip-relative start
  lies in the half-open window `[offset, offset + length)`.
- A note that sounds is truncated at the placement end; it does not
  sustain past the block.
- A drum hit has no written duration, so a hit inside the window
  rings out past the placement end, as a drum does.
- A note starting before `offset` is silent, even if it would have
  sustained into the window. Trimming the front of a clip never
  produces a note that starts from nowhere mid-envelope.

JSON does not change. Its syntax and semantics, section base clips
and per-bar overrides included, stay exactly as ADR 0010 and the
JSON specification define them; the schema and fixtures are
untouched by this decision. What changes is what the words mean on
either side of the format boundary, stated precisely in section 11
of [docs/json-format.md](../json-format.md):

- Import, which is the next M1 slice and does not exist yet, expands
  base clips and overrides into placements exactly: one placement
  per repetition, a truncated last repetition expressed through
  `length`, a base clip resuming mid-clip after an override
  expressed through `offset`, and a `null` override as a gap with no
  placement. Expansion loses nothing that JSON said.
- Export folds placements back into sections and overrides only
  when they are representable that way. Otherwise the existing rule
  applies unchanged: refuse by default and list what cannot be
  said; lose data only through an explicit lossy option that
  reports every change.

### Alternatives considered

- **Section base clips plus overrides as the canonical model.**
  Rejected. It makes JSON import trivial and the instrument wrong:
  a pattern machine, not a DAW. Arrange mode could only offer the
  gestures the override arithmetic can encode, mid-bar starts and
  trims would be unrepresentable in the project itself rather than
  merely in JSON, and the binary format would freeze a composition
  shorthand into the product. Ease of one translator is not worth
  the shape of the domain.
- **Bar-only placement.** Rejected. Restricting starts, offsets, and
  lengths to whole bars looks simpler and matches how JSON thinks,
  but the tick is already the domain's unit of time, so the
  restriction buys no simplicity in the model and costs real
  gestures: a two-beat pickup, a pad ending before the fill, an arp
  entering on beat three. Keeping musicians on the grid is what UI
  snapping is for, and snapping is a view concern that can change
  without a format decision.
- **Loop-extended placements**, where `length` may exceed the clip
  and playback wraps around, as some DAWs allow. Rejected.
  `offset + length` bounded by the clip length keeps the invariants
  and the timeline rules simple: one placement is one contiguous
  window of one clip, the boundary rules above need no wrap case,
  and a placement never wraps into material its length does not
  name. Repetition is already
  covered by duplication, and import expansion produces exactly
  those placements.

## Consequences

- Arrange mode (M3) edits the model directly: drag a clip anywhere,
  move it, trim either end, duplicate it to repeat it, with snapping
  to bars and beats as a view behavior over tick-exact starts. There
  is no base-clip or override editing UI to design, and no gesture
  needs translating into override arithmetic. The costs land in the
  UI instead: an imported song shows one block per repetition, so a
  long section is many blocks rather than one, and the UI must
  surface overlap and song-boundary rejections as readable errors.
  Grouping or folding blocks visually is a possible later view
  feature, not a model change.
- Import is an expansion with real cases to test, not a copy:
  truncated last repetitions, resume offsets after overrides of
  several lengths, `null` gaps, overrides on tracks with no base
  clip, and odd meters. The property that matters is that expansion
  is exact, and that JSON to project to JSON is stable.
- Export folding is a matching problem, and free editing will often
  produce arrangements JSON cannot say: a start off the bar line, a
  trim no base and override spelling expands to, a placement
  crossing a section boundary. Default export then refuses, by the
  rule ADR 0010 already set, and the refusal and lossy reports carry
  the burden of making that understandable. A song that stays on
  section-level rails round-trips; a song edited freely lives in
  the binary project. That asymmetry is accepted, and it is the
  honest version of "JSON is the composition language, the binary
  is canonical."
- Section edits do not move music in v1. Inserting a section moves
  the later section markers and lengthens the song, and leaves every
  placement at its absolute tick; removing one can be rejected if
  placements would fall past the new song length. Users coming from
  DAWs with ripple editing may find this surprising, so the
  specification and user guide must say it plainly rather than
  letting it be discovered.
- The binary format stores placements as they are: id, track, clip,
  start, offset, length. Placement ids are a project detail and
  never appear in JSON, which has no placements to name.
- The domain gains invariants to enforce everywhere a project is
  produced, overlap checking included. An edit that would leave a
  placement outside its clip or the song is rejected by
  revalidation; nothing is repaired silently.
