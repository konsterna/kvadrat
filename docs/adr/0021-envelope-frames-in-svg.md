# ADR 0021: Envelope frames in SVG, categories only while factory-whole

Status: Accepted
Date: 2026-12-20

## Context

The preset editor is the second graphical editing surface, and ADR
0019 said one must either paint through the marked Canvas module's
pattern under a new decision or extend it deliberately, not quietly
copy the exception. An envelope, though, is at most 128 frames of
one value each, with no per-frame playhead and no fine geometry a
piano roll needs. It also has an exact domain shape that a graphical
editor can easily falsify: one value per 1/60-second frame, stepped,
no interpolation, an optional loop start, duty only on a pulse and
only at the four cycles. A breakpoint curve with smoothing would be
a second model that loses frames the song plays.

The browser has its own honesty problem. A factory category is
catalog metadata, deliberately not stored in a project, where slots
are editable and a slot may be edited into anything. Filing slot 0
under lead forever would claim a category for whatever a user made
of it, and storing the category would be a format change bought for
a filter.

## Decision

Envelopes are SVG: one stepped bar per frame the domain stores, the
loop start a mark, a drag painting frames and committing one
`set-preset-slot` command on release, Escape discarding it. No new
Canvas module and no second marked mutation exception; the frames
are elements, geometry and edits stay in the pure presets module,
and every value a gesture states goes back through the domain
parsers. A drag states volume as a whole 4-bit level, duty as one of
the four real cycles, and pitch to ten cents; the numeric fields
beside the surface state any frame exactly, pitch to one cent, with
insert, delete, loop start, and the frame list in text, so the
keyboard route covers the pointer route whole rather than
approximately.

A slot carries a factory category only while its preset is a factory
preset whole, name and numbers alike, compared field by field.
Editing a factory slot drops the filing to custom. Slots stay
editable, factory slots included, as the specification states;
clearing a slot a track names warns that the track falls silent and
asks again, because the domain allows an empty slot there and a
screen must not invent a refusal the domain does not make. Leaving
the pulse drops duty and its envelope, stated in the notice, with
undo holding the preset that stood. Audition is ADR 0019's rendered
buffer unchanged: the preset alone, no mixer, sends, or limiter.

## Consequences

A preset edited by one frame leaves its category, which can surprise
until the custom filing is seen; the alternative claims knowledge
the project does not hold. SVG at 128 frames is plain DOM weight,
fine at this size and no precedent for a surface with thousands of
targets. There is no envelope zoom, no multi-frame selection, and no
curve tools in this slice: painting, numeric frames, insert, and
delete cover the model, and a tool that states many frames from a
shape is a later decision with its own propositions. The pitch drag
step of ten cents is a screen behavior only; the domain and the
numeric field keep one cent.
