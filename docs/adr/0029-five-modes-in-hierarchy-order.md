# ADR 0029: Five modes in hierarchy order, and the song timeline displays

- Status: Superseded in part by [ADR 0030](0030-four-modes-transport-ownership-selection-vs-toggle.md)
  (four modes, no Loop in the v1 interface, the song transport in
  Song only; the hierarchy, the four levels, and the display-only
  song timeline below stand) and by
  [ADR 0054](0054-the-temporary-sound-is-one-source-chosen-in-a-dialog.md)
  (the clip frame's temporary sound is one source chosen in a
  dialog, not a track and preset stated as two selects)
- Date: 2026-12-20

## Context

ADR 0028 made sections reusable parts and the song a sequence of
instances, and left the interface drawing the expanded song through
shims: a repeated block edited every return without saying so, a
block shaped by an override was refused, and nothing on the screen
explained propagation or offered an exception. The older shape had
the same fault at every level. A clip editor implied a sound the clip
does not own, a preset editor stood apart from the tracks that own
sounds, and one timeline had to answer for material, parts, and
appearances at once. Where a thing is edited was a matter of which
gesture found it first.

The domain already states the hierarchy. Tracks own sound. Clips hold
notes or steps and no sound. A section part places clips and chords
relative to itself. The song sequences instances, with labels,
per-bar overrides, and silenced tracks as the only per-appearance
exceptions. Scenes are a separate performance grid. The interface
should say the same thing in the same order, rather than flattening
it back into one arrangement and re-earning ADR 0011's confusion in
the shell.

## Decision

Five modes, in hierarchy order, small material first and the
performance last: **Sounds, Clips, Sections, Song, Loop**. One project
under all five, one transport, edits saved immediately as commands;
no mode holds a copy, and no editor offers a save that would save
nothing.

- **Sounds** is the preset browser and editor with the eight tracks
  standing over it: the sound each track owns, the drum kit where no
  slot can stand, a slot assigned to a track by a stated press, and
  **Save as...** for a named copy in an empty slot, the source
  untouched. Preview is the preset alone, and says so.
- **Clips** is the library whole in its mode, and one clip's editor
  in a frame that names where you are (a breadcrumb), that edits save
  immediately, and a large close. Because a clip holds no sound, the
  frame states a temporary track and preset, not saved: screen state,
  never written to the clip or the track, an empty slot named silent.
  **Play clip** loops the clip alone, placed or not, through that
  temporary sound; there is no shadow project and no requirement to
  place a clip before hearing it. A pattern's sound is the project
  kit, stated rather than offered as a choice no clip owns.
- **Sections** is the parts, each with its bars, placements, and where
  it returns, and one part open on its own relative timeline: chords
  picked per beat, clips placed, moved, trimmed, copied, and deleted
  inside the part alone, usage stated in words ("x3 in song ... edits
  here change every instance; exceptions live in Song"), and the part
  looped alone. A part can be created, duplicated with fresh
  identifiers, added to the song, and deleted only where nothing
  sequences it, its uses named in the refusal.
- **Song** is the sequence and one instance's exceptions. The
  appearances stand in order with their badges; the inspector states
  the label, the place, dropped tracks, and per-bar replacements and
  silences, each exception clearing alone or all of them in one
  command. Silencing a track clears its overrides first, so a dropped
  chorus is a few presses, not an ordering puzzle. The expanded
  timeline under the sequence is a display reading: ruler seek and
  bar loop, mute and solo as project data, blocks badged by provenance
  (override, cut), a click selecting the instance, a double-click
  opening the part itself. Blocks do not drag here. An expanded block
  is derived, its identifier renumbers across edits, and dragging one
  would have to guess whether the hand meant the part, the appearance,
  or an exception; the modes exist so that question is answered by
  where you stand, not guessed by a gesture.
- **Loop** is unchanged (ADR 0022 to 0024): scenes over the same
  clips, performance mute and solo never written to the project.
  Entering it stops playback and builds an audio graph, so tab
  activation stays manual.

What this retires: the arrange timeline's block gestures, the clip
dock under the song, the section and block dialogs' routes, and the
shim reading of an absolute edit. The domain's old timeline commands
may stand until a cleanup removes them with their tests; no route in the shell
dispatches one as an absolute edit (part gestures are translated
into the part first). Snap in Song governs the ruler seek only, and
Sections carries its own snap for part gestures. A new clip stands
unplaced, because a clip holds no place until a section places one.

## Consequences

- Propagation is visible before it is pressed. Editing a part says it
  changes every instance; an exception is written on the instance it
  belongs to; a clip's temporary sound cannot be mistaken for saved
  data. The dropped chorus and the final fill are ordinary presses.
- The cost is travel. Moving a block in the third chorus means opening
  the part, or stating an override, where the old timeline let a drag
  pretend the copy was real. Double-click routes (instance, lane,
  block, clip) and the breadcrumbs are the mitigation, not a second
  editing surface.
- The song timeline is narrower on purpose: it answers what sounds,
  where, and why a block differs, and refuses to be an editor. A
  future gesture there must first say which level it edits, in an ADR,
  not in a drag handler.
- Audition copies (clip alone, part alone) are pure two-pass readings
  that never rewrite the song; unmuting and the temporary preset live
  in the copy only. What they sound like on real hardware is still
  unheard, like everything else.
- Keyboard work divides by mode: arrows walk the sequence in Song and
  never nudge an instance by accident, block keys answer in Sections,
  Space in a clip editor plays the clip. The shortcuts dialog and the
  user guide state the same table.
- Verification W25 and W26 state the pure readings, the committed
  smoke paths, the one-off screenshot run, and their limits. No person
  has worked in the five modes yet.
