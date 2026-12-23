# ADR 0054: The temporary sound is one source, chosen in a dialog

- Status: Accepted
- Date: 2026-12-24
- Supersedes: [ADR 0031](0031-two-hierarchies-and-entering-a-loop.md)
  in its addendum's kit-switch part (the pattern editor no longer
  switches its kit in its own toolbar), and [ADR 0029](0029-five-modes-in-hierarchy-order.md)
  in its frame part (the clip editor's frame no longer states a
  temporary track and preset as two selects). ADR 0031's two
  hierarchies and ADR 0029's modes stand untouched; the kit in the
  editor stays temporary, as both records held.

## Context

A clip holds no sound (ADR 0028), so its editor hears it through a
temporary sound. The frame stated that sound as a pair: a Track
select and a Preset select standing side by side, the pattern's
frame stating a track and a kit, its editor switching the kit in
its own toolbar. The pair lied about the shape of the choice. The
two selects read as two independent settings, and they were not:
changing the track silently restated the preset to the new track's
own, and changing the preset quietly decoupled the hearing from
the track it had opened through, with nothing on the frame saying
which of the two the clip was actually being heard through. The
pattern's kit switch stood in a second place besides, inside the
editor rather than in the frame that owns the temporary sound, so
the same fact had two homes for one clip kind and one for the
other.

The maintainer stated the shape plainly: the temporary sound is
one source - a track, or a preset, or (for a pattern) a kit - and
the interface should say so, in one place, the same for both clip
kinds.

## Decision

**The temporary sound is a sum, stated as one.** Its type is
`Track | Preset | Kit`, and each case means one thing:

- A **track** source hears the clip exactly as that track plays
  it in the song: a chip track through its own preset slot, the
  drum track through the project's kit, its mixer opened. This is
  the source a clip opens with - the track it was opened from, or
  the first of its kind.
- A **preset** source, for a note clip, hears the preset slot
  itself, on a neutral seat: the first chip track with its preset
  replaced by the slot and the default mixer in place of its own.
  No track's place in the mix is claimed, because no track is
  being auditioned - only the sound is.
- A **kit** source, for a pattern, hears the chosen kit sounding
  through the project's drum track, its mixer opened.

A clip opens at its track. The audition copy is built from the
resolved carrier - the track a track source names, the first chip
track for a preset, the drum track for a kit - and a source with
no carrier for the clip (a track of the wrong kind, a preset for
a pattern, a kit for notes, no fitting track at all) is refused
as data, as before. A source's standing follows its own facts: a
preset states its slot, a track states the slot its chip track
carries, the drum track and a kit always sound.

**The choice stands on one button and is made in one dialog.**
The clip editor's frame - the same frame over the piano roll and
the drum step sequencer - states the source on a single button
under the sound mark: `Track 6 bass`, `Preset 024 pulse-bass`,
`Kit electronic`. The button opens a dialog titled Temporary
sound whose first line is the standing note: the final sound is
decided by the track, and this sound is temporary, for hearing
the clip only. Under it the sources stand as groups - Track,
each fitting track stating what it carries, and Preset or Kit
beside it - the source in hand pressed, an empty slot standing
only where it is the one chosen, disabled and named silent. One
press chooses and closes. The drum editor's own kit switch is
gone: the dialog is the one place, for patterns exactly as for
notes, and consistency is worth more than the switch's shorter
reach. The frame's old caption - Temporary sound, not saved -
goes with the selects; the dialog's note carries the fact now.

Nothing about the choice is a command, an undo step, or an
autosave, as before; the project's kit still changes only on the
drum track, in Song (ADR 0031).

## Consequences

Trying a sound against a track's place in the mix is now a stated
choice of that track, not a side effect of a preset select: a
preset hearing is deliberately neutral, so a sound judged there
may sit differently once a track plays it - which is the fact the
dialog's note states. The piano roll follows a track source to
that track, as it followed the pair's track before; a preset or
kit choice leaves the editor standing where it is. One more press
stands between a hand and the other kit in the pattern editor;
the maintainer judged the one home worth it. The exception
picker's hearing in Song is unchanged: it was always a track
source, and the sum now says so in its type.
