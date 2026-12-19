# ADR 0009: Two drum kits, sampled and synthesized, with identical layout

- Status: Accepted
- Date: 2026-12-19

## Context

The intended sound combines chip instruments with drums that can be
real-sounding or electronic. One kit would force that choice on every
song. Many kits would make v1 an asset project. Worse, kits with
different sound lists turn switching kits into re-arranging the drum
track: patterns reference sounds that may not exist, fills break, and an
AI agent composing JSON cannot know what a pattern means without knowing
the kit. User-imported samples solve none of this in v1 and bring file,
licensing, and editor scope with them.

## Decision

Two built-in kits in v1, selectable per project, with identical sound
layouts.

- A sampled acoustic kit and a synthesized electronic kit, about 12
  sounds each, the same sounds in the same positions with the same names.
- Patterns reference drum sounds, never kit-specific samples. Switching
  kits never changes the pattern, the accents, or the swing.
- The selected kit is stored in both the binary and JSON formats.
- Bundled samples are CC0 in principle, with provenance and license
  recorded individually before commit. The synthesized kit is DSP in
  `audio-core`, deterministic and sample-rate independent.
- User-imported samples and a kit editor are v2.0.0, embedded in the
  binary project so a project stays portable. Additional factory kits
  are a v1.1 candidate only if two prove limiting.

## Consequences

- Kit switching is an arrangement experiment, not a repair job, and
  JSON drum patterns mean the same thing in every project.
- Twelve shared sounds is a constraint: neither kit can offer a sound
  the other lacks. Character must come from the sounds themselves.
- Sample provenance is work that must be done properly at M2; a kit of
  unknown origin is not shippable however good it sounds.
- v2 imported samples must map onto this layout or extend it by a
  recorded decision, with a tested format migration.
