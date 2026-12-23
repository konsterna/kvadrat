# ADR 0045: The song bar states its two levels, and notices stand by weight

- Status: Accepted; its layout part (the strip's blocks and the
  inspector's form) superseded by
  [ADR 0053](0053-the-structure-map-is-the-subject-and-exceptions-are-a-grid.md)
- Date: 2026-12-22
- Extends: [ADR 0028](0028-sections-are-reusable-parts.md) (the song
  as a sequence of instances over an expanded timeline),
  [ADR 0040](0040-compact-chrome-the-music-keeps-the-window.md)
  (compact chrome; amended below on the title's place in a small
  window), and [ADR 0044](0044-structure-templates-and-visible-harmony.md)
  (the template the add dialog also offers)

## Context

The Song screen stated its two levels in one breath. The sequence
strip carried the song's title as a small label at its left, a
part picker and its Add press beside the blocks, and a Template
press; under it the expanded timeline stated every bar with no
name of its own. Nothing on the screen said that the strip is the
song's structure - the whole form, in blocks - and the timeline
its detail. The title, demoted to a strip label, was cut at
eighteen rem and hidden whole in a small window.

Notices had the same flatness. One status line at the head of the
window stated everything: where the hand stood, an outcome, a
refusal, a store that had failed. "Autosave restored." and a
corrupt autosave stood in the same type in the same place, and a
line that states everything is read for nothing. The lossy export
offer stood as its own strip of chrome above the work, a third
surface for one fact.

## Decision

**The song bar states its two levels, in two named rows over the
timeline.**

- The title stands on its own row: `Song - <title>`, whole or
  ellipsized with the title attribute carrying it whole, with the
  song's count beside it (sections, bars). The row carries the
  bar's tools and nothing else: the add press, and Song settings as
  an LED toggle by its icon alone - its name and its tooltip state
  the word the icon replaced, as every icon control does. This
  amends ADR 0040 in one place: in a small window the title row
  stands, where the strip's label stood down, because the row is
  the panel's name and its tools, not chrome; the count beside the
  title is what gives ground there.
- Under it, the structure strip: named **Structure**, its blocks
  half again as tall as the chips they replace - a name, its bars,
  its badges - so the song reads as the blocks it is built from
  before any bar is read. The strip keeps its sideways scroll, its
  drag reorder, its menus, and its tap gate whole.
- The timeline is named **Timeline**, in a head row of its own over
  the scroller, and the song's meter, key, kit, and bar count stand
  at that row's right - the facts the status strip stated until
  this change. The timeline's accessible name states the same:
  Song timeline.

**What to add is a dialog's question.** The add press opens one
short dialog (ADR 0027's shape): every part the song holds, named
with its bars, the place stated at its head - after the appearance
in hand, or at the end - and one press per part, which sequences
it, puts it in hand, and closes. The structure template stands at
the dialog's foot as the other way to grow a song whole. A refusal
stands in the dialog. The strip's standing part picker, its Add
press, and its separate Template press are gone; the menus keep
their paste and duplicate routes as they were.

**A notice stands where its weight puts it.** A notice's kind
states its weight, and the pure routing (`state/notices.ts`)
states its surface:

- `info` - an outcome, nothing to do (a restore, a copy, an
  export) - is a **snackbar** at the foot of the window, gone by
  itself in four seconds.
- `warning` - a refusal or a caveat at the surface that earned it:
  a command refused, a clip's uses, a lossy export's dropped
  changes, an audition or a transport press the engine refused -
  is a snackbar too, standing eight seconds, because the person's
  next press is its answer and a dialog would tax every refused
  edit with a dismissal. Snackbars stack to three, a repeat of a
  standing notice is stated once, the oldest is put down by a
  fourth, and every snackbar carries its own close press: a timer
  is never the only way a fact leaves.
- `error` - a failure the person must act on: a store that
  refused (an autosave unwritten is work at risk), a stored
  autosave that could not be read, settings that could not be
  kept, an engine that cannot sound, a song that could not open -
  is a **modal dialog** that waits for a press and is never timed.
  A newer failure replaces the one standing; dialogs never stack.

Callers state the weight, and the editors' word for a refusal -
their `error` - is restated at the studio's boundary as the
warning it is here. The status strip keeps only where the hand
stands: the breadcrumb, or the clip being placed. The lossy offer
loses its strip: the refusal's warning states that the lossy way
stands in the File menu, where its item already stands enabled by
the refusal. The update banner of ADR 0037 is untouched: it is an
offer with its own presses, not a notice.

## Consequences

The Song screen spends two more rows than it did - the title row
and the timeline's head - and its blocks stand taller, so fewer
bars of the timeline stand in a short window; that is the price
the legibility was bought at, and the small window's measured
header budget in ADR 0040 does not count these rows because they
are the work's own frame, in Song alone, not the header. A refusal
that once stood until the next edit now leaves in eight seconds;
its words also stand in the dialog that earned it, where a dialog
was already open, and the undo history outlives every snackbar.
The blocking dialog can stand over a mode's own dialog only where
a store fails mid-edit; the newer surface takes the keyboard, and
dismissing it returns focus to the dialog under it, which Radix
states. What no part of this decides: a notice history or a log -
a dismissed fact is gone, deliberately, because the project and
its undo are the record.

## Addendum: the rows are paid for by the lanes, and the sheet's cap drops

The first smoke run under this decision failed two of its 123
checks at 390 by 844, both from the price stated above, measured
rather than estimated. The timeline the rows left standing was
too short for its own canvas: the music kept the column's width
(353 pixels, 3.68 bars of 96) but only part of its eight lanes
stood whole - the three heading lanes at a coarse hand's 34
pixels and eight track lanes at 44 come to 457 pixels of canvas
against a timeline of roughly 370. And the instance sheet, at
its 52dvh cap, stood 439 pixels tall: its top landed above the
timeline's head, so the sheet covered the timeline whole where
ADR 0040's terms are that the timeline stands above a sheet,
reachable while it stands.

Neither check was weakened. The title row and the tall blocks
are this decision's substance and the user's stated ask; the
overview - all eight lanes whole under one time axis - is ADR
0041's substance. What pays is the lanes' height and the sheet's
cap, at the small size alone:

- A small Song track lane stands **38 pixels**, its block 34
  (ADR 0041 stated 44 and 40; amended here at this size). A Song
  lane is a reading pressed anywhere along its bars to select an
  instance; it carries no discrete control. A part's lanes, where
  blocks are dragged, keep their 44 and their own budget.
- The three heading lanes under the strip stand at their wide
  **26 pixels** (stack 0, 27, 54), not a coarse hand's 34: they
  are labels and readouts, and the coarse height was bought for
  the column layout's taller window, not this one.
- The song bar's own padding and the work's row gaps at the
  small size are trimmed to the reading (the strip's vertical
  padding, the chips' bottom padding, the title row's top
  padding, the work gap at 0.2rem).
- A bottom sheet's cap in a small window is **42dvh**, not 52:
  at 390 by 844 its top lands below the timeline's head with
  room to spare. The sheet scrolls inside itself, as it always
  did; "no more than about half the window" still holds, and
  what the sheet holds is unchanged.

The arithmetic, stated so a later change can re-derive it: the
canvas is now 3 x 27 + 8 x 38 = 385 pixels, and the timeline the
trimmed bar leaves is measured by the smoke's own checks - the
floor of 340 it already states, the lanes whole, and the sheet
standing over a timeline that keeps its height, its top below
the timeline's head. A taller font on another runner narrows the
margin exactly as ADR 0041 warned for its own five pixels; that
would be a fact about that window, not a flake to tune away.
