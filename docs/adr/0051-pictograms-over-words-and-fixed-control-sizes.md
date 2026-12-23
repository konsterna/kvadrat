# ADR 0051: Pictograms over words, and controls at fixed sizes

- Status: Accepted
- Addendum: [ADR 0055](0055-the-tempo-is-one-readout-and-the-transport-states-by-icon-color.md)
  - the transport's loop and follow state by their icons' own
  color in the same fixed square, with no lamp beside them; the
  lamp dress stands for every other toggle.
- Date: 2026-12-23

## Context

Kvadrat's interface was written in one language. Translating it
would multiply that text into every locale, and every wording in
every language would size its control differently: a toolbar whose
buttons follow their labels reflows whenever a word changes, and a
layout measured in one language is a guess in another. The small
window already answered this in part - ADR 0040 stands icons and
readouts alone there, words giving ground - while the wide window
kept icon-and-word buttons whose widths followed the word.

The icons are already in the house: Lucide (ISC), admitted by
ADR 0027 as the one icon source, covers every verb the toolbars
state. No second icon library is needed, and none is admitted.

## Decision

Localize by removing language, not by adding translations.

- A control whose meaning a pictogram carries is its icon alone,
  at every size: the mode tabs, the editor toolbars' verbs (new,
  follow, quantize, duplicate, delete, step input, draft, add to
  song), the Clips palette's creation verbs, the preset panel's
  duplicate, save-as, and new, and the instance inspector's
  duplicate, edit, and remove. The word stands in the accessible
  name and the tooltip or title, never in the layout.
- Lucide is the single icon source. An icon the set does not carry
  is an argument for a different verb shape, not for a second set.
- A toolbar or dialog control's box is stated, not measured from
  its content: icon buttons are a fixed square per size and hand
  (the S/M/L and pointer axes of ADR 0039/0040 state which square),
  and a control that keeps a word keeps a fixed height. No wording
  in any language can stretch a control or reflow its row.
- What keeps its word, stated as exceptions: dialog titles and a
  dialog's own answering buttons (a short question is answered in
  words), form field labels and the commit beside a field (Rename,
  Set label, Set exception), menus (a menu is where verbs and
  shortcuts are learned), a destructive press that restates its
  consequence while confirming (Clear anyway), the step keyboard's
  Rest key (a musical term no pictogram states), selections whose
  segments state values (a waveform, a snap, a kit), and all user
  content - song, section, clip, and preset names are the person's
  own words, never the interface's.

## Consequences

The wide window and the small window now state the same controls;
the mode icons, already learned on a phone, are the modes
everywhere. Icon meanings must be learned where words were read -
the tooltip and the shortcuts dialog are the teaching surfaces,
and an icon that proves unlearnable is a defect against this ADR,
not a reason to restore a paragraph. A future translation, if one
is ever argued for, inherits a surface of names, labels, dialogs,
and menus rather than a second layout per language. The browser
smoke's contract is unchanged: it always pressed by accessible
name and data-action, never by a visible word.
