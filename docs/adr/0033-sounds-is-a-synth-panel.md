# ADR 0033: Sounds is a synth panel - modules, native sliders, a keyboard

- Status: Accepted
- Date: 2026-12-21
- Amends: [ADR 0021](0021-envelope-frames-in-svg.md) (the frames stand;
  the makeshift fields around them do not) and stands on
  [ADR 0030](0030-four-modes-transport-ownership-selection-vs-toggle.md)
  (selection against toggle),
  [ADR 0031](0031-two-hierarchies-and-entering-a-loop.md) (Sounds
  assigns nothing), and
  [ADR 0032](0032-basic-editing-operations.md) (a slot's own menu)

## Context

The preset editor was correct and makeshift. Every edit the model
allows stood there - envelope frames in SVG, numeric fields to the
same frames, arpeggio and vibrato drafted in number boxes behind an
Apply press, audition at a pitch picked from a select of five Cs - but
a sound is made by ear and by hand, and the screen asked for numbers
first and offered one fixed note to judge them by. A vibrato's depth
in cents, typed, says nothing about how far it swings; an arpeggio as
a row of number boxes hides the chord shape it is; and a preset
auditioned only at C2 to C6 cannot be played, so nobody learns what
it does across a line. The maintainer asked for the section cleaned up
properly, sliders among the means.

Three choices had to be made rather than drifted into. A slider can be
a Radix primitive (ADR 0027 admits primitives one argued case at a
time), a drawn control, or the platform's range input. A continuous
control over a command model can state a command a tick, or preview
and commit once. And a keyboard that sounds a preset can wait for a
one-shot note in the worklet protocol, or sound ADR 0019's rendered
buffer a note at a time, with the limits that carries.

## Decision

### Modules, the way the sound is built

One preset stands in four modules - oscillator, envelope, arpeggio,
vibrato - beside the 256 slots and over an audition keyboard that
stands whatever the modules do; the browser and the modules scroll
inside their own frames and the page never scrolls. Waveform, duty,
and envelope kind are selections, connected segments with the standing
one filled, each waveform and duty segment carrying its drawing; a
module's power and an envelope's loop are LED toggles (ADR 0030). The
oscillator draws the voice two cycles wide, a pulse high for exactly
its duty share; noise is one fixed held-step shape named as a shape,
because a preset carries no register state to draw.

An envelope stands against its axes: the levels, octaves of cents, or
the four real duty cycles at the left, time under it - frames while
short, seconds while long - the loop region in red with its frame
stated, volume frames numbered while they fit. The drag paints as
before, one command a gesture, Escape discarding it; sliders state
the held frame, its value, and the loop start; an exact field states
what a slider step cannot, one cent of pitch among it; the frame
values still stand in text. The arpeggio is semitone steps against a
zero axis, painted by drag as one command, the held step and the
frames a step on sliders, steps added and taken away at the domain's
2 to 16. The vibrato is delay, rate, and depth on sliders, the curve
the oscillator states drawn over them - flat through the delay, a sine
from phase zero, its swing the depth's share - and moving with a
slider's draft, so a shallow late vibrato looks like one before it is
committed. Apply presses are gone: a control states its edit when the
hand lets go, as every other command in the application does.

### Native range inputs, one command a gesture

A slider is the platform's range input dressed from the design tokens,
not a further Radix primitive and not a drawn control: the keyboard,
the reader, and the platform already know it, arrows and Home and End
come with it, and no dependency argues supply chain for behavior the
browser ships. Its bounds are the domain's, proven through the domain
parsers in the tests rather than copied on trust, so a slider can
state nothing the model would refuse; the readout beside it is exact
and in its own unit - frames with their seconds, hertz, cents,
semitones. It previews while it travels and commits once, on release,
a key let go, or blur, an unchanged slider stating no command, the
same gesture the mixer sliders already made. The panel's slider is
its own rather than the mixer's grown: bounds, steps, units, and a
draft a curve can follow are a second shape, and rule of three has
not yet shown the shared one.

### A keyboard over the audition buffer

Two octaves of real buttons stand under the panel, the octave stepped,
velocity on a slider, the last note stated; a pointer sounds on the
press and glides, Enter sounds the focused key. The computer
keyboard's two rows sound the same notes by the piano roll's own
physical-code mapping, brackets shifting the octave, Space the last
note again, fields never intercepted. Every note is ADR 0019's fixed
0.7-second buffer, the preset alone with no mixer, sends, or limiter,
and the strip says so. No one-shot enters the worklet protocol for
this.

### The browser, kept whole

All 256 slots, search, the filing with factory categories only while
factory-whole, used-by on the row and beside the panel, new, rename,
save-as, clear warned about - and duplicate, the pure reading that
already stood tested and unreachable, now a button and a menu verb. A
slot's right-click states its own verbs (ADR 0032), a double-click
auditions it, and each row carries its voice's drawing. Sounds still
assigns nothing.

## Consequences

Making a sound is now the gesture it should be: pick a waveform by its
drawing, paint a decay against its axes, drag a vibrato deeper while
its curve moves, and play the result across two octaves without
leaving the panel. The model did not move - no domain, format, or
audio change stands in this slice - so every file, demo, and
proposition about what a preset is stays true, and the panel can state
nothing the parsers would refuse, by construction at the sliders and
by the parsers everywhere else.

The costs, plainly. A note is a fixed buffer: no note-off, no holding
a pad to hear its loop settle past 0.7 seconds, notes overlapping as
buffers do rather than as voices would, and a long envelope judged in
the song or not at all. That is the price of not growing the worklet
protocol for a panel, and a held-note audition is an engine slice to
argue on its own. A rate slider steps a tenth of a hertz, so a rate a
file carries between steps stands until the slider is actually moved,
then lands on a step. The modules scroll inside their frame on a
short window, the keyboard standing; four modules, a keyboard, and a
browser do not fit every height, and pretending otherwise would shrink
the surfaces a hand needs. A preset is not on ADR 0032's clipboard:
duplicate and save-as are its copy verbs, and a clipboard fragment
that pastes a sound into a slot is a later decision, not a gap quietly
filled. The noise drawing is a shape. And nothing here has been heard
on real hardware: whether the panel feels like an instrument is a
listening claim headless checks cannot make.
