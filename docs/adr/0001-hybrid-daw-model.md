# ADR 0001: Hybrid DAW model: arrangement, clips, loop, and rhythm machine

- Status: Accepted
- Date: 2026-12-19

## Context

Chiptune tools tend to be trackers, step sequencers, or piano-roll
editors. Kvadrat is aimed at 8-bit chiptune pop songs: structured songs
with sections and chord progressions, built from repeating parts, with
real-sounding drums available alongside chip sounds. A song structure
needs an arrangement; repeating parts need reusable clips; trying
combinations live needs a loop machine; drums need a rhythm-machine
pattern editor rather than a piano roll. Building these as separate
tools, or as separate project models inside one tool, would force users
and AI agents to translate between them and would double every format,
command, and bug.

## Decision

One project model with three modes over it.

- 8 tracks total, each with a role; drums occupy one of the eight.
- Reusable clips are the unit of musical material. Editing a clip edits
  every placement of it; variation is a new clip, not a hidden override.
- Arrange mode places clips on a timeline with section and chord lanes.
- Edit mode edits clip contents: piano roll for chip tracks, step
  sequencer with accents, swing, and pattern switching for drums.
- Loop mode launches the same clips and scenes, quantized to the bar.
- Time is ticks internally (PPQ 480) and bars and beats in JSON.
- No vocal or audio-recording track, at any version. Expression comes
  from note velocity and preset envelopes, not automation lanes in v1.

## Consequences

- One model means one binary format, one JSON language, one command
  set, and one undo history. A clip written for the arrangement can be
  launched in Loop mode without conversion.
- The domain model is larger up front than a tracker pattern grid, and
  M1 must get clips, placements, and scenes right before any UI exists.
- Eight tracks is a deliberate constraint, not a performance limit to
  apologize for. It shapes arrangement and keeps the screen legible.
  Raising it later would be a format and design decision, not a setting.
- Real-time recording and capturing loop performance into the
  arrangement are out of v1; the model must not preclude them, but no
  code is written for them yet.
