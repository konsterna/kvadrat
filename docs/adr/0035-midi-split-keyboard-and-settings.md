# ADR 0035: A MIDI keyboard split for writing, and settings drawn as the keyboard

- Status: Accepted
- Date: 2026-12-21
- Amends: [ADR 0019](0019-marked-canvas-drawing-and-buffer-audition.md)
  and [ADR 0033](0033-sounds-is-a-synth-panel.md) (the keyboards hold,
  by [ADR 0034](0034-held-note-audition-in-the-worklet.md)), and the
  specification's v1 scope (MIDI keyboard input was a v1.1 candidate;
  MIDI files stay one)

## Context

ADR 0034 put a held voice in the worklet and no screen used it. Step
input existed on the computer keyboard, one note a step, its duration
picked on the screen - a pitch, then a reach for the mouse, then a
pitch. The maintainer's idea removes the reach: split a MIDI keyboard
so the low register states the duration and the operations, the
middle states the velocity, and the high register is pitch. One hand
never leaves the keys. And the settings for it must not be a form of
note numbers, because nobody thinks in note numbers.

## Decision

### The keyboards hold

Sounds' on-screen keys and computer rows, and the piano roll's
computer keys, press held voices named by the hand that made them -
one pointer, one key code, one MIDI channel and note - so a glide
retriggers its own voice and no release guesses. Pointer up, cancel,
and leaving a key end a press; a screen closing, the window losing
focus, and the page hiding let every press go, the obligation ADR
0034 stated, in one hook. The fixed buffer stays for the one-shot
click: a canvas draw, Enter on a focused key, a slot auditioned.

### Web MIDI, absence stated

One marked shell file joins the player's lint block: a device access
and its ports are mutable handles by platform design, and the parsing
beside it is pure. Access is asked without SysEx. No Web MIDI (Safari,
as this stands), a refused request, and ready with nothing plugged in
are three standings stated in words, because they ask for three
different things. Hot-plug follows `statechange`; every input is
listened to, or the one device chosen. Messages parse purely from
complete bytes - Web MIDI has already undone running status, so a data
byte first is malformed - velocity zero is a note off, control change
120 and 123 let everything go, and bend, aftertouch, and clock are
stated and passed by: a step input has no bend to write. In Sounds,
and in the roll with step input off, the keyboard simply plays, every
key its pitch at its touch. The drum editor takes no MIDI in this
slice.

### The split

The full split is one function octave exactly - whole to
thirty-second, dot, triplet, rest, tie, back, erase - a velocity
register from 24 to the accent at 127, and pitch over it. The function
keys stand immediately under the lower split point, so dragging a
point moves the octave with it. Touch velocity is ignored in the split
on purpose: the middle register is the velocity, repeatable and the
same for a whole chord. A new duration starts plain. A tie is a
resize - the model holds no tie, a longer note is what it means - and
erase is the step before the cursor, as Backspace already read it.

A chord gathers until every pitch key is released, then commits as
one command and advances once. A timer window was weighed and refused:
how long a hand needs to land three keys is not a constant, a slow
chord would write two steps, and a clock in a pure machine is a fake
in every test. Release is the hand saying the chord is whole. The
price: a single note writes on its release, though it sounds on the
press.

Twenty-five keys cannot hold the octave and an octave of pitch, so the
compressed layout is nine functions - the modifier key cycling plain,
dotted, triplet - three velocities, and C to C; tie and erase stay on
the screen, stated rather than discovered. The regular layout is the
opposite reading whole. The roll's step strip states the standing
duration, modifier, and velocity, and the key map in the registers'
colors, beside the roll it writes into.

### Settings are the keyboard

The application's settings - the hand's, never the song's, in the
browser and no project file - open from the Edit menu as a keyboard
with its registers colored and every key wearing its function. The
split points stand on the boundary they divide, dragged along the
keys or walked by arrows; the layout, the device with its standing,
and the MIDI, audition, computer-keyboard, and autosave switches stand
beside it. No field asks for a note number. Stored settings are
versioned and parsed strictly, corruption falling to the defaults
whole; split points alone are held to a playable range, as a drag
holds them. Each split layout keeps its own points. Autosave off means
an edit is shown and played and stored nowhere; a load still replaces
what stood, as ADR 0025 states.

## Consequences

A line can be written from the keys alone - value, velocity, chord,
rest, tie - and a sound can be held everywhere a keyboard stands. The
model did not move: no domain or format change, no tie in the model,
no settings in a song.

The costs, plainly. No real MIDI device has been near this: the pure
machine is tested, and the smoke run injects a fake input through the
protocol (the page still carries no test hook), which establishes
bytes to notes and nothing about permission as a browser asks it,
hot-plug as hardware does it, a device's own quirks, or latency as a
hand feels it - the quantum and an unmeasured output latency stand
from ADR 0034, plus whatever the device and the platform add. Safari
has no Web MIDI and gets the computer keyboard, stated on the screen.
Real-time recording is not this: step input writes at a cursor, and a
performance played in time is still out of scope. Sustain pedal,
pitch bend, and aftertouch do nothing. Messages are read one task at
a time as the platform delivers them; a device flooding faster than
the page renders could gather a chord against a stale state, untested
without hardware. And the settings keyboard is drawn at fixed spans,
so split points dragged to an extreme a stored file could state are
held playable but may stand at the drawing's edge.
