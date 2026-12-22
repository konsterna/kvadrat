# Kvadrat — Future direction

Status: direction, not a commitment, recorded 2026-12-21. Sections
1 to 5 have since been built in slices (stated in each); what
remains in them is the reasoning as recorded. None of it was in
v1.0.0, and no date or version is promised for what is left. [MILESTONES.md](MILESTONES.md) is the plan;
this file is where the product should grow once the DAW itself is
finished properly, so the reasoning is not lost between releases.

## The argument

A browser chiptune DAW is not rare, and the established trackers and
editors are free. Completeness as a DAW is the entry fee, not the
difference. The difference Kvadrat can honestly aim at is **how fast a
finished song exists**: the distance from an empty project to the
first thing worth hearing, and from a loop worth hearing to a whole
arranged song.

The model already points that way. A song is reusable section parts
sequenced with exceptions ([ADR 0028](adr/0028-sections-are-reusable-parts.md)),
every part carries a per-beat chord lane, clips hold no sound and
tracks own it ([ADR 0031](adr/0031-two-hierarchies-and-entering-a-loop.md)),
and the whole project is also a validated JSON document an AI agent
can write in one pass. The ideas below are ordered by how much of that
distance each one removes, not by how interesting each is to build.

## 1. A draft band from the chord lane - first slice built

Built 2026-12-22 as the 0.2.0 first slice
([ADR 0043](adr/0043-a-draft-band-from-the-chord-lane.md)): pure
domain generation behind one command, technopop, chiptune, and
lullaby, bass, arpeggio, pad, and drums as ordinary clips, fill-empty
by default and replace only when asked, in the Sections dialog and
`kvadrat draft` alike. What remains of this section is the reasoning
as recorded, and what the slice does not do: no melody, no seed or
variation, one clip per voice so parts past 32 bars refuse, and
musical quality unheard until auditioned. Structure templates below
are the second slice, not built.


The largest gap today is the empty part: chords chosen, nothing
sounding. From a part's chord lane, key, meter, and tempo, generate
an ordinary, editable first draft — a bass line following the roots,
an arpeggio, a pad, and a drum pattern — as normal clips placed on
normal tracks, never as a special generated layer the editor cannot
touch.

Rules it would have to keep:

- Generated material is data in the one project model: clips a person
  can open, move, delete, and undo as one gesture. No hidden state, no
  regeneration overwriting edits without being asked.
- It refuses or states what it cannot read — N.C. beats, continuations,
  chords outside the qualities it knows — rather than guessing
  silently.
- A few named feels (for example four-on-the-floor technopop, an
  eight-beat pop band, a sparse ballad) beat a parameter panel. The
  point is a starting point to react to, not a composer.

## 2. Structure templates - built

Built 2026-12-22 as the 0.2.0 second slice
([ADR 0044](adr/0044-structure-templates-and-visible-harmony.md)):
three named shapes (pop form, AABA, technopop form) behind one
domain command, in the Song dialog and `kvadrat template` alike,
structure only or structure plus a suggested diatonic lane in the
song's key, the dropped chorus stated as instance silences, and a
named refusal where any part already holds placed music. What
remains of this section is the reasoning as recorded.

A whole song skeleton in one press: parts and a sequence in a common
pop shape — intro, verse, pre-chorus, chorus, verse, pre-chorus,
chorus, bridge, a dropped chorus, final chorus — with sensible bar
counts and the dropped chorus expressed the way the model already
expresses it, the chorus instance with tracks silenced, not a copy.
Templates would state structure only, or structure plus a chord
progression to replace; either way they land as ordinary parts.

This and the draft band compose: a template gives the shape, the chord
lane gives the harmony, the draft gives something to hear. That path,
empty project to a whole song playing, is the product claim worth
making eventually.

## 3. A drum pattern library - built

Built 2026-12-22 as the 0.2.0 third slice
([ADR 0046](adr/0046-a-drum-pattern-library-of-ordinary-clips.md)):
seven named patterns as data in the domain - five one-bar grooves
and fills of one and two bars - behind one command, in the Clips
dialog and `kvadrat pattern` alike, each landing as one ordinary
unplaced drum clip in either kit, since the kits share one layout.
Grooves are stated per beat so any meter reads whole; fills are
stated from their ending, and a meter too short for the ending
refuses by name. What remains of this section is the reasoning as
recorded, and what the slice does not do: no variations, no
parameter panel, and musical quality unheard until auditioned.

Named patterns and fills — four-on-the-floor, eight-beat, half-time,
fills of one and two bars — dropped onto the drum track as ordinary
pattern clips, in either kit, since the kits share one layout. Fills
matter most: they are the per-bar override a sequenced part most often
wants, and the hardest thing for a beginner to write cold.

## 4. Melody assistance in the piano roll - first slice built

Built 2026-12-22 with the second slice (ADR 0044): where the roll's
session names a placement, its part's chord lane stands over the
clip - the chord's name in the ruler, its tone rows lit, notes
outside the chord at their start dimmed rather than forbidden. The
lane is resolved once in the domain, so the roll and the draft band
read the same harmony. What remains of this section is the
reasoning as recorded, and what the slice does not do: a clip opened
from the library shows no lane, and no lint beyond the dimming is
offered.

The piano roll knows the clip; the part knows the chords. Show them
together: the chord standing over each bar, chord tones marked, notes
outside the key or the chord dimmed rather than forbidden. Assistance,
not correction — a chiptune melody may go anywhere, and the editor's
job is to make the harmony visible while a person decides. A musical
lint (out-of-chord warnings and the like) was deferred early and
belongs here if it ever lands, as information a person can ignore.

## 5. The AI composition entrance - built

Built 2026-12-22 as the 0.2.0 fourth slice
([ADR 0047](adr/0047-paste-json-is-the-ai-composition-entrance.md)):
File > Paste JSON... judges a pasted document with the file
import's own parser, states every refusal in the dialog in the
author's own names, and opens a valid paste exactly as Open opens
a file - the demo rule, the confirmation, the autosave replaced
at once - while File > Copy JSON hands a song back as the exact
export's text. The AI composition guide carries a copy-ready
prompt template an author hands their own agent. What remains of
this section is the reasoning as recorded, and what the slice
does not do: composition skills beyond the format itself, and
any agent inside the page - the page stays static and
accountless, the agent is the person's own, Kvadrat the
instrument and the judge of the document.

The format is the strength no comparable editor has: a strict schema,
compact notation, and errors that name the path and the fix. What is
missing is the doorway. Paste JSON into the page and hear it; example
prompts that produce valid songs; validation errors shown where the
text was pasted, in the author's own names; composition skills beyond
the format itself. The page stays static and accountless: the agent is
the person's own, Kvadrat is the instrument and the judge of the
document.

## 6. Playing feel

Held-note audition is done ([ADR 0034](adr/0034-held-note-audition-in-the-worklet.md),
[ADR 0035](adr/0035-midi-split-keyboard-and-settings.md)): the worklet
holds voices by hand, the keyboards in Sounds and the piano roll hold
them, and a MIDI keyboard plays and writes step input, split so one
hand never leaves the keys. What stays future here is the feel around
it, heard on real hardware first: latency as a hand feels it, whether
twelve milliseconds is a chip key's release, a real device's quirks,
and editing that stays smooth while the song plays. Small beside the
ideas above, and felt in every minute of use.

## What this does not change

- v1.0.0 is the DAW finished properly: one complete song made end to
  end with the four composition modes alone. None of this file delays
  it or sneaks into it.
- The performance axis (Loop) and user-imported samples stay v2 as
  decided ([ADR 0030](adr/0030-four-modes-transport-ownership-selection-vs-toggle.md));
  this file does not reorder them.
- No vocal or audio-recording track, at any version. No account, no
  server, no upload: generation that needs a server is a different
  product.
- Anything generated is ordinary project data under the person's
  hands, and anything claimed is checked the way the rest of the
  project is checked.
