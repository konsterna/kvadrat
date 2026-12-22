# ADR 0041: Track headers above a small timeline

- Status: Accepted
- Date: 2026-12-21
- Extends: [ADR 0036](0036-a-phone-window-not-parity.md) (a phone
  for playback, browsing, and basic edits),
  [ADR 0039](0039-size-and-hand-are-separate-axes.md) (the axes this
  decision reads), and
  [ADR 0040](0040-compact-chrome-the-music-keeps-the-window.md)
  (compact chrome, and the bottom sheet a track now answers in)
- Amends in part: [ADR 0039](0039-size-and-hand-are-separate-axes.md)
  (a coarse hand's taller lanes at every size - a small Song lane
  stands 44 pixels, below) and
  [ADR 0031](0031-two-hierarchies-and-entering-a-loop.md) only in
  where a header stands, never in what it owns: a track's sound is
  still chosen on the track in Song, and Sounds still assigns
  nothing
- Current state, whole: [docs/ui-design.md](../ui-design.md)

## Context

Compact chrome gave a phone its height back and left its width
where it was. Measured on the built export at 390 by 844, coarse,
the Song timeline stood 382 pixels wide and the sticky track-header
column 160 of them - 42 percent - naming each track, its sound cut
to an ellipsis, and mute and solo squeezed to a letter without
their LED, the one main control ADR 0040 stated a small window did
not get whole. The music beside the column measured 221 pixels: at
the standing zoom, 96 pixels a bar, about 2.3 bars of a song, with
the Sections, Chords, and Bars words spending the same column over
lanes that state themselves. A part in Sections paid less and the
same way, 104 pixels of names beside its blocks. Eight tall lanes
under a column of headers is the desktop's shape in miniature; the
window is upright, and its spare direction is down.

## Decision

Size alone decides where the headers stand, judged purely in
`apps/web/src/state/track-strip.ts`; the hand keeps the density.
Wide is unchanged whole: the sticky column, 220 pixels in Song and
180 in a part, the name and sound one press, mute and solo beside
them.

### Small, two rows of four above the timeline

In a small window the eight headers leave the column and stand
above the timeline as a strip of two rows of four chips, in track
order - Song and a part in Sections alike, one component, because
the tracks are the same eight and the price was the same. A chip
states its color edge, its number, its name as far as a quarter of
the window goes, and, where a standing stands, the letter of it:
**M** or **S** in the accent, the name dimmed where the track does
not sound, never color alone. Its accessible name is whole -
number, name, the detail the column stated under them, the
standing in a word, and what the press opens. A coarse hand gets
the 44-pixel chip, a fine hand in the same narrow window the
compact one, because the strip is the size's and the target is the
finger's.

The timeline keeps a 28-pixel gutter where the column stood: each
lane's color edge and number, sticky past the bars, nothing
pressed, because 28 pixels is no target and the chip above is the
press. The canvas width, the loop column, the playhead, the follow,
and the zoom anchor were already counted from one header edge in
the script; that edge is the gutter now, so the geometry moves
whole and exact rather than being restated per surface. The
Sections, Chords, and Bars words give ground to the same gutter -
cream section blocks, chord letters, and bar numbers state
themselves - and stay for a reader, hidden from the eye alone.

### A chip opens its track, where the track's work lives

In Song a chip opens that track's controls in the half-modal sheet
of ADR 0040: the detail whole, mute and solo as LED toggles with
their words - larger than the column ever had room for - and the
one route to the track's sound, the same dialog its header opens
wide, a preset slot or the project's one kit. The dialog replaces
the sheet rather than stacking a modal over it, and one sheet
stands at the foot of the window at a time: an instance in hand
puts a track's sheet down, and a chip puts the instance down. In a
part a chip opens the track's menu there - copy its blocks, paste,
clear it - because the blocks are the part's and the sound and
standing are Song's, and no chip guesses at a level it does not
own. A long press or a right press on either chip is that track's
own menu, the one its header carried, so a quick mute in Song is
one hold and one press; no new gesture is invented for it, and a
hold is never the only route.

### The small lane is 44 pixels

Two rows of chips are height, and the overview is what they were
bought for. A small Song lane therefore stands 44 pixels with its
block filling 40 - the row a part's drag math always stated, and
the block a finger already lands on there - under either hand,
because the budget is the window's. This amends ADR 0039's taller
coarse lanes at this one size, plainly: 56-pixel lanes under the
strip scroll the eighth track off an ordinary phone. Every control
keeps its target; a block, a long reading pressed anywhere along
its bars, stands 40 tall. A part's rows were 44 already and do not
move. The Mixer is untouched: one column of channels was never the
problem, and it stands in Song settings as it did.

### What was refused, and why

- **The timeline in two columns of four tracks.** It breaks the one
  time axis a song is read on: two playheads or one playhead in
  half the music, bars that no longer line up across tracks, and a
  chorus whose drums stand under a different bar than its lead.
  The headers may move; the lanes may not part.
- **Only the focused track, the rest behind a picker.** A phone in
  Song is for playback and browsing first (ADR 0036), and the
  arrangement whole - what sounds, where the chorus fills in - is
  the browsing. One lane at a time is a narrower window, not a
  wider one.
- **A narrower column.** The column was already squeezed once, to
  ellipses and letters without LEDs. Initials and two small toggles
  would still spend a quarter of the window to say less than a chip
  says above it.
- **Headers hidden behind a toggle or an overlay.** Mute and solo
  standing invisible is a song sounding wrong for no stated reason;
  the chips keep the standing on the face, always.
- **One row of eight, or four rows of two.** Eight across a phone
  is a 44-pixel chip of initials; two across is four rows of chrome
  over the music it was meant to free. Four is the count a name
  survives.
- **A long-press quick mute as a new gesture.** The track's menu
  already stands on the hold, mute in it; a second meaning for the
  same hold, discoverable nowhere, buys one press.

## Consequences

Measured on the built export, coarse, at 390 by 844: the strip
stands 102 pixels, the gutter 28, and the music 353 pixels where
221 stood - 132 wider, about 3.7 bars of 96 where about 2.3 stood,
the bar measured off the ruler's own numbers. The timeline is 464
pixels where 571 stood, its lanes 44 where 56 stood, and all eight
still stand whole without scrolling, by about five pixels; a part's
gutter is 28 where 104 stood. At 360 by 740 the music measures 323
pixels and five lanes stand whole, the sixth most of the way, where
six stood whole under the column - a short window scrolls its lanes
sooner, and reads far more of each bar. A small window under a
mouse reads the same strip at compact chips; the desktop and a
tablet are checked unchanged - no strip, the 220-pixel column, its
sound, mute, and solo presses, its lanes and colors. The eight
track colors, found in three modules and about to be a fourth,
stand once in the globals.

The costs, plainly. Mute is two presses where it was one - the
chip, then the word - or a hold and a menu; the column's one press
was bought with 42 percent of the music, and this is the trade,
stated rather than dressed over. The eye travels between a chip
and its lane by number and color where the name once stood beside
the blocks, and a long track name truncates in a quarter of a
phone, whole only in the sheet and the accessible name. The sheet
covers the lower lanes while it stands. Heading words are gone
from the eye, so a first glance must read cream blocks and chord
letters for what they are. Song settings or the Mixer open small
now share the height with the strip as well, and the timeline
scrolls the sooner for it. And none of it has met real hardware:
emulated Chromium windows and scripted presses establish the
measurements and the wiring, not a finger reaching a chip, Safari,
a notch, or whether two rows read as tracks at a glance, which is
the maintainer's phone to judge.

## Addendum: the small Song lane is 38 pixels after ADR 0045

The 44-pixel lane and 40-pixel block stated above held while the
strip was the only tall thing over the timeline. ADR 0045's song
bar added two named rows and taller blocks over the same window,
and its first smoke run measured the eighth lane scrolled off at
390 by 844. ADR 0045's addendum pays for its rows from the lanes
at the small size alone: a Song track lane stands 38 pixels and
its block 34, the heading lanes at their wide 26, so all eight
lanes stand whole again under the bar. The overview this ADR
bought is unchanged; a part's lanes keep their 44, because their
blocks are dragged, where a Song lane is a reading.
