---
name: web-ui
description: Build Kvadrat web UI - Next.js static export constraints, CSS Modules and design tokens, Canvas piano roll versus DOM arrangement and loop grid, keyboard operation, and accessibility. Use before touching apps/web.
---

# Web UI

Read [AGENTS.md](../../../AGENTS.md) first; it is canonical. The current interface whole - hierarchies, modes, the size and hand axes, selection versus toggle versus action, compact chrome (ADR 0040: one value standing, a tempo slider, no zoom buttons where pinch stands, bottom sheets, icons and readouts), track headers above a small timeline (ADR 0041: two rows of chips, a 28-pixel gutter, a track's sheet, one time axis never split), gestures, and accessibility - is [docs/ui-design.md](../../../docs/ui-design.md); a UI change keeps it true in the same pull request.

The web app is an imperative shell. It renders an immutable project,
turns gestures into domain commands, and performs effects through ports.
If a component is deciding what is musically or structurally valid, the
rule is in the wrong place.

## Static Next.js constraints

- `output: 'export'`: no API routes, Server Actions, middleware,
  runtime `headers()` or `cookies()`, or ISR. Dynamic params come from
  `generateStaticParams`. The build must work on plain static hosting,
  including a fork on a different host and path, with no special
  headers and no `SharedArrayBuffer`.
- Server Components by default; `'use client'` at the leaves that need
  the browser. Client components get resolved, serializable props and
  never import server-only modules. No data fetching in client
  components for static content.
- Nothing secret or per-visitor in client code. There are no accounts
  and no cloud storage; projects live in files and browser storage.
- Browser-only APIs (Web Audio, storage, file pickers) are reached
  through ports and adapters, guarded so static rendering never touches
  them. Audio starts only after a user gesture, and the UI says so
  plainly instead of failing silently.
- Autosave is a shell concern with a versioned stored format. A corrupt
  or old autosave must never prevent the app from opening; offer the
  recovery choice and keep the user's file untouched.
- The demo songs are JSON in `demos/` (ADR 0025): an untouched demo
  switches freely, everything else asks before a load replaces it
  and the autosave, and a load that happens replaces the autosave at
  once, as New and Open do. Never resurrect a replaced project on
  reload, and never guess that a restored autosave is only a demo.

## State

- No state-management library. The project is immutable; edits are
  domain commands through `applyCommand`; undo/redo is snapshot history.
- View state (selection, zoom, scroll, open panel, mode) is separate
  from the project and never saved into the project file unless the
  specification says so.
- The audio engine lives outside React. The playhead and meters are read
  by drawing code per frame, never stored in React state. React
  re-renders on edits and coarse transport changes, not on frames.
- Failed commands surface the domain error as a readable message. Do
  not pre-disable every control to hide errors, and do not swallow them.

## Canvas versus DOM

- Piano roll on Canvas: many notes, fine geometry, per-frame playhead.
- Arrangement timeline and loop grid in the DOM: fewer, larger targets
  that benefit from real elements, focus, and labels.
- The loop grid is a reading of the engine's reports (ADR 0024): a press
  is one engine command and nothing is applied beside the audio thread,
  the bar line clamps inside the reported bar, performance mute is never
  project data, and scene editing is the grid's other face, domain
  commands. The player holds the mode and routes every revision by it;
  a component never compiles a plan or guesses which engine sounds.
- Arrange mode edits placements directly, per
  [ADR 0011](../../../docs/adr/0011-free-clip-placement-canonical-arrangement.md):
  place, move, trim either end, duplicate to repeat. A placement may
  start and end at any tick and may cross a section boundary; snapping
  to bars and beats is this layer's behavior, never a domain
  restriction to lean on. There is no base-clip or override editing,
  because those exist only in JSON, and an imported song therefore
  shows one block per repetition. Overlap and song-boundary rejections
  come back as domain errors and are shown, not pre-empted by a second
  copy of the rules in a component. Inserting or removing a section
  does not shift placements in v1, so the UI must not imply ripple
  editing it cannot do.
- Canvas code is split into pure geometry (ticks and pitches to pixels,
  hit testing, snapping, drag interpretation) and a thin drawing shell.
  Geometry is unit-tested without a browser; drawing is not where rules
  hide.
- Handle device pixel ratio, resize, zoom, and scroll explicitly.
  Snapping and quantizing are view behavior over the domain's ticks,
  which allow any tick, and the same gesture must produce the same
  command at any zoom.
- Pointer events: capture the pointer during drags, support cancel
  (Escape) without committing, and commit one command per gesture so
  undo matches what the user did. A tap is answered on its release,
  never its landing (ADR 0042): selection and activation commit by
  click through the tap gate in `app/use-window-axes` where a swipe,
  pinch, or long press could state one, only the primary pointer
  begins or travels an editing gesture, and a second finger discards
  its preview whole. Instrument keys alone answer the landing.

## Styling

- CSS Modules with design tokens. No styled component library, no
  utility CSS framework, no inline style objects for theme values.
  ADR 0027 admits Radix unstyled primitives (menubar, dialog, tabs,
  tooltip) and Lucide icons only: behavior borrowed, appearance
  never, every surface dressed from the tokens, no project state in
  a primitive, and a further primitive argues its own case. Modal is
  for reading (credits, shortcuts) and for one short question about
  one thing already pointed at (the arrange dialogs: section, chord
  bar, clip, new clip, block); anything worked in while the song
  plays is docked with the transport reachable. Arrange input is
  picked, not typed: button grids, steppers at the domain's bounds,
  native selects, text only for a name, a domain refusal shown in
  the dialog, never only behind the overlay. The JSON notation is
  the agents' language; do not put it back in a field. An icon never carries
  meaning alone: an accessible name and a tooltip stating the
  shortcut where one exists. Menus state shortcuts in their items,
  because a menu is where shortcuts are learned, and a disabled item
  stays in place rather than moving the menu's shape.
- Two hierarchies (ADR 0031): SONG over SECTION over CLIP, and SONG
  over TRACK over SOUND. Sounds makes sounds and assigns nothing
  (used-by is information, never a control there); a track header in
  Song, beside mute and solo, opens that track's sound - a slot
  searched and auditioned before one committing press, the sounds in
  use grouped first with their tracks, or the
  project's one drum kit stated as such, the one in use marked. The
  drum pattern editor's kit is the clip's temporary sound, never a
  command (ADR 0031 addendum); the project kit changes in Song alone. Enabling a loop range brings
  a playhead outside it to its start by the pure entry reading; never
  fix that affordance in the engine, which rightly never loops an
  explicit seek past the end.
- Basic editing (ADR 0032): a right-click stands the surface's own
  menu through the editing shell (the menubar primitive at a point, no
  context-menu dependency; the pure keyboard guard keeps fields
  native), one typed clipboard in `src/editing/`, whole or refused,
  one gesture one existing command; drags are pointer gestures whose
  ghosts the domain itself judges, never HTML5 drag and drop or a
  second copy of the rules; the playhead handle scrubs in the ruler
  while the ruler beside it drags the loop. A block in Song answers
  for its instance only.
- Visual direction: dark hardware panel with constructivist red, cream,
  and black. Readability first. Track colors are chosen for
  color-vision diversity, and color is never the only carrier of
  meaning: labels, shapes, or positions say it too.
- The UI expresses state; explanatory text is minimal. Do not narrate
  what the screen already shows. Content, values, and error messages
  stay.
- Dense is fine, cramped is not: hit targets, focus rings, and contrast
  survive the hardware-panel look. Respect reduced-motion preferences.

## Accessibility and keyboard

- Real `button`, `a`, and `input` elements with visible text or an
  `aria-label`; an associated `label` for every control; one `h1` per
  page; no skipped heading levels; tab-like UI uses the tab roles and
  `aria-selected`.
- Keyboard operation at the important points: transport, mode switching,
  track and clip selection, launching, mute and solo, undo and redo,
  save and export. Computer-keyboard audition and step input must not
  trap focus or break ordinary shortcuts, and the way out is obvious.
- Canvas surfaces get a label, a text summary of what they show, and a
  non-Canvas route to the same actions where feasible. Where it is not
  yet feasible, say so in the pull request and the docs rather than
  implying full accessibility.
- Focus is visible and predictable after dialogs, mode switches, and
  file operations.
- The keyboard has one owner at a time (`state/keyboard-guard.ts`,
  pure, read from the DOM in `app/keyboard-standing.ts`): an open
  menu or dialog owns it whole, fields and editable content are
  never intercepted, Space plays only from the page itself because a
  focused button, tab, or menu item is promised Space, and the other
  shortcuts still apply from a button so undo after a pointer press
  works. A new screen asks the guard; it never restates its own list
  of element kinds.
- The browser smoke contract survives a shell change or the change
  says why not: the song title in the header, `data-action` play,
  stop, undo, redo, and mode-loop always visible as real buttons,
  the play button's word in its text, the position by its label.

## Tests and verification

- Pure geometry, gesture interpretation, and view-model functions:
  Vitest, with properties where they fit (pixel to tick to pixel,
  snapping idempotence).
- The committed browser smoke test (`pnpm smoke:browser`, ADR 0026)
  for the paths that matter: the demo opening, playback sounding, an
  edit with undo and redo, the loop machine, and the autosave over a
  reload, driven through the DevTools protocol with Node built-ins
  and an installed Chromium - no Playwright, no browser download, no
  test hook in the page. Smoke tests assert outcomes, not screenshots
  alone; a new path that matters extends that run or says why it does
  not, and every wait polls a stated condition, never a fixed sleep.
- Verify in a real browser at a realistic window size, and state which
  browser. A passing build is not a working page. Check the static
  export as served files, not only the dev server.
- Extend [docs/verification/](../../../docs/verification/README.md) in the
  same pull request. M3 owes undo and redo stated statefully over
  command sequences (undo returns the snapshot before, redo the one
  after, a new command discards the redo branch), geometry and
  snapping properties, and autosave loading what it wrote or refusing
  it by name. Snapping is a screen behavior over a domain that allows
  any tick, so a snapping property never becomes a domain rule.

## Done means

`pnpm verify` passes, the static build works as plain files, keyboard
and focus were exercised, and the pull request states what was checked
in which browser and what remains unchecked.
