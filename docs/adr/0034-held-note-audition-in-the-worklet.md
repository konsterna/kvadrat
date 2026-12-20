# ADR 0034: A held note in the worklet - voices by hand beside the engine

- Status: Accepted
- Date: 2026-12-21
- Amends: [ADR 0019](0019-marked-canvas-drawing-and-buffer-audition.md)
  (the buffer stands for a click; the protocol slice it named is
  this one) and [ADR 0033](0033-sounds-is-a-synth-panel.md) (a held
  pad was the price stated there)

## Context

Audition was a fixed 0.7-second buffer beside the worklet. It
answers what a preset is at a pitch, and it cannot be played: no
note-off, no holding a pad to hear its loop settle, a chord only
as buffers overlapping, and a key let go still ringing to the
buffer's end. ADR 0019 and ADR 0033 both named the honest route
and left it to argue on its own: a note in the worklet protocol,
with the engine tests it owes. The maintainer asked for the
keyboards to hold.

Three choices had to be made rather than drifted into. A held
note can be a second synthesizer in the shell, a shadow plan
rewritten per press, or the kernel's own chip voice with no
written end. It can sound through a track's mixer, sends, and
the song limiter, or as the preset alone ADR 0019 stated. And a
chord of squares at audition gain is past full scale, so
something must give: the gain, a hard clamp, or a limiter over
the hand alone.

## Decision

### The kernel voice, no written end

A held note is `startHeldChipVoice`: the one chip voice, its
length infinite in the plain sense, every frame reading and fade
in the kernel already meaning the right thing for it. Its life
around the voice is pure core data (`audition.ts`) - voices held
under a press's own name or releasing, sixteen held at most, the
oldest released rather than cut where the cap stands full, a
retrigger fading under its successor, releasing voices capped
at the same count so commands between quanta cannot pile work
without bound. A release is the voice's own end fade moved to
here, twelve milliseconds where a written truncation states
three, because a release is often the only sound standing. The
preset has no release stage in the model and none is invented:
letting go is a fade, not an envelope.

Envelopes add no new rule on a long hold. They are the domain's
1/60-second frames: a loop loops, arpeggio and vibrato cycle,
and a last frame holds - so a volume envelope ending at zero is
silence until the key is pressed again, and one ending at eight
stands at eight for as long as the hand does. The preset is a
snapshot at the press, as a written voice's is; editing a sound
under a held key governs the next note.

### Beside the engine, the preset alone

The protocol gains three commands - a note whole at its press, a
release by name, every press let go - and no rate, plan, or
track in any of them. The plan standing states the one rate the
context has, a note before any plan says nothing as every
command for sound does, and the worklet core adds the hand last,
over stopped silence, a playing song, or a tail, in either
engine. An edit, a seek, or a transport stop never cuts a held
note; a mode switch lets every press go, because no voices
carry across one. Where no hand stands the buffers are touched
not at all, so a song alone is sample for sample the song it
always was, and a refused block silences the whole block rather
than sounding half a graph.

The preset alone stands: centered, at the one audition gain the
core now states for buffer and hand alike, no track volume, pan,
delay, reverb, or song limiter. The audition bus gains a limiter
of its own, the master's shape - instant attack, an
80-millisecond release, a ceiling under full scale - so one
note is untouched, sixteen squares in phase are ducked rather
than clipped, and the engine beside the hand is never ducked by
it.

### The player's presses

The player states `noteOn`, `noteOff`, and `allNotesOff` by a
press's name. Where the graph stands a press is posted in the
call itself, nothing awaited first; where none stands the first
press builds it, plan first, and the press is remembered
meanwhile - let go, retriggered, or cleared before the graph
arrives, it is superseded and never sounds, so a short first
tap cannot drone. A screen that holds presses owes the letting
go: on close, on losing focus, and wherever it can no longer
account for a press, `allNotesOff` is the statement.

This slice is the engine, the protocol, and the player's API,
tested in Node. The keyboards adopting it are the next slice;
no screen claims a held note until they do, and ADR 0019's
buffer stays for the one-shot click, which needs no release to
account for.

## Consequences

A sound can be held, chorded, and let go through exactly the
voice the song plays, a pad's loop heard settling and a decay
heard ending, over a playing song or in a stopped room. The
model did not move - no domain or format change stands here, no
release stage, no track borrowed - and every file, demo, and
proposition about a song alone stays true, the untouched block
pinned by test.

The costs, plainly. Timing is the quantum: messages land
between blocks, so a press sounds from the next block and never
part way through one - 128 frames is about 2.7 milliseconds at
48 kHz, beside a context output latency nobody has measured,
and the first press still pays the graph and kit load ADR 0019
stated. A held note does not sit in a mix: no pan, sends, or
song limiter, and where a loud song and a ducked chord together
pass full scale the edge clamp is what stands, because the hand
is added after the master rather than ducking the song. Twelve
milliseconds is a fade, not an instrument's release. A lost
release drones until a screen states `allNotesOff`, which is
why the obligation above is part of the decision, not advice.
And nothing here has been heard on real hardware: latency as
felt, clicks as heard, and whether twelve milliseconds feels
like a chip key are listening claims headless checks cannot
make.
