# ADR 0052: Menus stand only at the large window, and a dialog is the whole small window

- Status: Accepted
- Date: 2026-12-23

## Context

The menubar is a mouse's shape: small targets in a row, opened by
hover and held open across precise travel, its verbs learned by
reading down a list. A finger does none of that well, and the
tablet's width does not change the hand that points at it - a
tablet at 820 pixels is under the large window's line yet stated
the desktop's bar whole, because size alone had decided the
chrome. ADR 0039 already separates the axes for density and
operations; the bar's standing was the one place size still
answered for the hand.

In the small window the modal dialogs floated as panels over work
the modal itself had put out of reach, sized to a desktop's
proportion of a window they did not have: a question asked at
phone size stood in a frame with margins on every side, its field
and answers sharing the little height with the frame's shadow.

## Decision

- The menubar stands at the large window alone (past 72rem).
  Below large, its verbs stand as tool buttons in the menu row:
  the four file verbs a hand reaches for - New, Open, Save
  .kvadrat, Export WAV - as pictogram buttons at ADR 0051's fixed
  sizes, and the rest of the bar in one overflow menu behind them:
  the JSON routes (Paste JSON, Copy JSON, Export JSON, Export
  lossy JSON, under the same standing rules the bar stated), the
  demo songs, Settings, and Help's three (Keyboard shortcuts,
  Credits, GitHub). Nothing the bar alone carried is lost: every
  verb keeps a route at every size. The Edit menu's instance verbs
  need no second home - the instance inspector and the block's own
  menu already state them at every size, and Undo and Redo stand
  in the bar below.
- A modal dialog in the small window is the whole window: a sheet
  from edge to edge, 100dvw by 100dvh, no floating frame, border,
  or shadow. The header, the title, and the scrolling body keep
  their dress; only the frame gives its margins away. Dialogs at
  medium and large keep the floating panel, and the non-modal
  bottom sheets (ADR 0040) are untouched - they were never modals.
- The standing is read from size alone, like every layout reading:
  the large window is where a mouse's bar is at home, and below it
  the buttons stand whether the pointer is a finger or a mouse in
  a narrow window, as ADR 0039's small-window rule already holds.

## Consequences

A tablet is operable whole without opening a menu, and a phone
besides; the bar remains where it is learned best, at the wide
window under a mouse, shortcuts stated in its items as before.
The overflow menu is the one menu below large, and it is a
button's menu - opened by a press, its items full targets - not
the bar's hover row. A dialog's question at phone size gets the
screen entire, which is what a modal already claims in attention.
The browser smoke states the standing at both windows: no bar and
the tool buttons at phone and tablet widths, a dialog measured
edge to edge on the phone, and Settings reached from the overflow
there.
