# ADR 0031: Two hierarchies, and entering a loop range

- Status: Accepted; the addendum below superseded in part by
  [ADR 0054](0054-the-temporary-sound-is-one-source-chosen-in-a-dialog.md)
  (the pattern editor's kit is chosen in the clip frame's sound
  dialog, not switched in the editor; the kit stays temporary)
- Date: 2026-12-20
- Amends: [ADR 0029](0029-five-modes-in-hierarchy-order.md) and
  [ADR 0030](0030-four-modes-transport-ownership-selection-vs-toggle.md)
  (where a track's sound is chosen; the four modes, the levels, and
  transport ownership stand)

## Context

The maintainer worked in the four modes and found the hierarchy stated
only half way. The modes read as one stack - Sounds, Clips, Sections,
Song - but a song is made of two stacks that meet at the song, not
one:

```text
SONG > SECTION > CLIP
SONG > TRACK   > SOUND
```

A section places clips, and the song sequences sections. A track
owns a sound, and the song holds the tracks. Clips hold no sound
(ADR 0028), so no clip, section, or instance can answer what a track
sounds like; and a sound, by itself, cannot answer which track plays
it until a track is pointed at.

Sounds answered it anyway. It carried a strip of the eight tracks
over the slots and an assign select and press beside the editor, so
the level for making sounds also reached up into the song and
re-pointed a track - the same lie by presence the transport and the
song settings told in ADR 0030, one level further down. A person in
Song, looking at the track whose sound is wrong, had to leave the
track, find it again in a select in another mode, and assign a slot
they had first to look at. The track header stated the sound and
offered nothing.

The loop range had the opposite fault: implemented, engine-tested,
and silent in the case a hand reaches for it. The engine deliberately
never loops a position at or past the loop end, because an explicit
seek past the range is a hand asking to hear what stands there and
dragging it back would overrule the hand. But enabling a range is not
a seek. Turning the toggle on past bar 4 lit the LED, stated bars
1-4, shaded the column - and playback carried on to the song end,
with nothing saying why. A correct engine rule and a screen that
never brought the playhead inside the range added up to a control
that appeared to do nothing.

Two smaller things stood beside them. The source was linked twice,
in the Help menu and again in the status strip, a redundant route of
the kind ADR 0030 removed for the settings. And the window before a
song stands was a wordmark and a line of text in the top corner, the
one screen that did not look like the application.

## Decision

### Two hierarchies, stated

SONG over SECTION over CLIP, and SONG over TRACK over SOUND. Where a
thing is edited follows the stack it belongs to: a clip in Clips, a
part in Sections, an exception on its instance in Song; a sound in
Sounds, the sound a track plays on the track, in Song. The four tabs
stay in their order - they are the levels a hand works at, not a claim
that the levels are one stack - and no screen reaches up a stack to
re-point what stands over it.

### Sounds makes sounds

Sounds is the 256 slots: search, the filings, the editor, envelopes,
arpeggio and vibrato, duplicate, rename, save-as, a referenced clear
warned about, and audition. It assigns nothing. The track strip and
the assign select and press are gone.

Which tracks name a slot stays stated, on the slot's row and beside
the editor. That is information, not a control: it is what editing or
clearing the slot would change, and removing it would make a clear
warning the first time the fact was mentioned. Reading up a stack is
how a level knows its consequences; writing up it is the confusion.

### A track's sound is chosen on the track, in Song

A track header in Song is a real button - number, name, and the sound
standing - beside mute and solo, never over them, so neither toggle
is the price of the dialog. It opens one short question about the
track already pointed at, the modal ADR 0027 admits:

- A chip track picks a preset slot: search, occupied, empty, or all
  256, the current slot marked, an empty slot a stated choice because
  silence is in the model. **Audition C4** sounds the selection alone
  through the player's one-shot route, no mixer or effects.
- The drum track picks the kit, acoustic or electronic, with kick,
  snare, and hat auditioned from the kit stated - the other kit
  included, which is why the player's drum audition now takes the kit
  rather than reading the project's. The kit is the project's, held
  once, and the dialog says so where the hand is rather than letting
  a track header imply a kit a track.

Nothing is committed by looking. A selection is view state; the one
committing press states the one domain command the pure reading means
(`set-track-preset`, `set-drum-kit`), or no command at all where the
standing sound is confirmed, so confirming it is never an undo step
with nothing in it. A refusal stands in the dialog that earned it.

One pre-existing route is named rather than hidden: the drum pattern
editor in Clips still switches the project kit while a pattern is in
hand. It is project data, one undoable command, and this record does
not remove it; the track header is where the kit belongs, and whether
the pattern editor keeps its convenience is a later question, not a
silent one. A clip's temporary sound is not an exception at all: it
is unsaved, and assigns nothing.

### Enabling a loop range enters it

Enabling a range - the toggle or a ruler drag, the one route both
take - first brings a playhead outside the half-open range to its
start, by a pure reading over the fractional tick the player states:
before the range, at its end, past it, or no finite tick at all seeks
to the start; inside sounds on from where it stands. The seek goes
first, so a transport refusal leaves the standing loop untouched
rather than a lit range the playhead never entered.

The engine's rule is untouched. A seek stated after the range, past
its end, still hears what stands there and is never dragged back;
only enabling reads the entry. The column carries a red head as well
as its edges, and the button states the bars, so the range standing
is read at a glance. This is an affordance fix, not a loop feature:
the loop was never missing.

### One route to the source, and an opening window

GitHub stands in the Help menu alone. Credits keeps its attribution
links, which name sources and licenses and are not a second route to
the same place. Before a song stands, the wordmark is centered in the
window with four squares stepping in turn - the logo's own shape, not
a borrowed spinner - reduced motion stilling them, and a refusal
stated plainly with no indicator over it: an error is a standing to
read, not a wait to dress up.

## Consequences

- Choosing a sound costs no travel away from the track, and making
  one costs the travel it always did. Hearing a candidate in the mix
  is still not offered: the audition is the preset alone, and the mix
  is one committing press and a play away, undoable. A live preview
  that re-pointed the track by looking would make selection an edit,
  which this record refuses.
- Sounds is one surface smaller and says what it is for. A person who
  learned assignment there must learn the header; the header states
  the sound it changes, which is the teaching the select never did.
- Enabling a loop while playing past it now jumps, audibly, to the
  range start. That jump is the point - the hand asked for those bars
  - but it is a cut, voices silenced as any seek silences them, not a
  bar-quantized landing. Quantizing it is performance, and performance
  is v2 (ADR 0030).
- The entry reading trusts the player's fractional tick, interpolated
  on the context clock. A playhead a hair inside the end stays and
  loops at once; a hair past it seeks. Both land inside the range,
  which is the proposition, and neither is sample-exact about the
  moment the hand pressed.
- Verification W30 and W31 state the readings and the browser paths,
  with their limits. W25's track strip and W26's screenshot of it
  remain true of the runs they describe and no longer describe the
  interface, and [web.md](../verification/web.md) says so where they
  stand.

## Addendum, 2026-12-20: the pattern editor's kit is temporary, and used sounds stand first

The one pre-existing route this record named rather than hid - the
drum pattern editor in Clips switching the project kit - was put to
the maintainer the same day, and the answer was neither keeping the
convenience as project data nor removing the control: the kit in the
pattern editor is the clip's temporary sound, exactly as a note
clip's temporary preset already was. The exception is gone; what
stands in its place was never an exception at all.

A pattern opens through the project kit, so it sounds as the song
plays it, and the editor states **Temporary kit, not saved** beside
the switch, under the frame's own temporary-sound line. Switching it
states no command: the project, its undo history, and its autosave
stand untouched, and undo after a switch takes back the edit before
it, never a kit step. Hit audition and clip-only playback both
follow the temporary kit, because the kit rides in the one temporary
sound the frame already holds and the throwaway audition copy states
it - so an electronic song previewed acoustic fetches and judges the
samples by the core's contract and is refused by name where one did
not arrive, never quietly electronic. Picking another pattern
stands the temporary kit at the project kit again, a different song
drops the temporary sound whole, and the project kit changing under
an open editor - an undo, say - leaves the temporary kit standing,
because it was never the project's. The project's kit changes only
on the drum track, in Song, as one undoable command. Swing is
untouched by this: it stays the song's, labeled so, a project
command in the editor as ADR 0020 stated it.

Beside it, the track sound dialog now says which sounds the song
already plays. A chip track's slots stand under **Used in this
song** first - each stating the tracks naming it, this track's own
marked current, an empty slot a track still names included because
silence is what it plays - and **Not used** under it, slot order
inside a group. The grouping is a pure reading over what the search
and the filing leave standing, so both hold under it and a group
holding nothing states no heading. The drum dialog marks the kit in
use the same way, on the choice itself. Reading up the stack is
still information, not a second control: nothing is committed by
looking, and the one committing press is unchanged.

Verification W32 states the readings and the browser paths, with
their limits. W12's kit switched and restored from autosave, and
W25's pattern defaulting to the project kit with nothing to switch,
remain true of the runs they describe and no longer describe the
editor; [web.md](../verification/web.md) says so where W32 stands.
