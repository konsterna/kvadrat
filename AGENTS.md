# AGENTS.md — canonical rules for Kvadrat

This file is the single source of truth for AI agents and human
contributors. Tool-specific rule files (`CLAUDE.md`,
`.github/muse-instructions.md`, `.cursor/rules/kvadrat.mdc`) are thin
pointers here; never duplicate rules into them. If this file and another
document disagree, this file wins for how to work, and the disagreement
is a bug to fix in the same pull request.

## Project overview

Kvadrat is a planned 8-track hybrid DAW for 8-bit chiptune pop in the
browser: four composition modes (Sounds, Clips, Sections, Song),
reusable clips and section parts, and a rhythm-machine drum track,
designed so that AI agents can compose through a validated JSON
format. Improvised performance (Loop) is a separate axis, v2 beside
user-imported samples, never a fifth hierarchy mode (ADR 0030); the
v1 goal is one complete song properly made end to end with the four
composition modes alone.

Current status: **M1 implemented, M2 and M3 in progress, M4 (the
loop machine, the performance axis) deferred to v2 by ADR 0030**, on the M0 foundation of monorepo, tooling, CI, and
rules. The domain model, the JSON import parser in
`packages/project-format` (syntax, structural, and semantic layers,
notation, and expansion to placements, with the factory preset catalog
injected by the shell), the binary project format
([docs/binary-format.md](docs/binary-format.md): chunked, CRC-checked,
exact, with a version 1 golden file), JSON export (exact placement
equivalence, ADR 0014: folding, refusal listing every unrepresentable
item, and explicit lossy export reporting every change), and the CLI
([docs/cli.md](docs/cli.md): `validate`, `json-to-binary`,
`binary-to-json [--lossy]`, and `render` to stereo 16-bit PCM WAV at a
fixed 48000 hertz with no options yet, documented exit codes, shipping
the 64 factory presets as its catalog, so a JSON song may name a
factory preset or define custom presets) all exist and are tested. So
does the M2 sound core in `packages/audio-core`: the pure chip DSP (ADR
0015, the adopted middle character as typed data), the offline
renderer with mixer, send delay and reverb, and master limiter, the
synthesized electronic drum kit, the 64 factory presets
([docs/factory-presets.md](docs/factory-presets.md), heard in use
and free to move in 0.x, stated in the notes), the 16-bit PCM WAV encoder and decoder, and the acoustic
kit's twelve asset names, contract (stereo 16-bit PCM at 48000 hertz,
audible), and pure assembly from bytes a shell supplies. The sample
binaries are committed with provenance per asset, and the
asset-presence test owed with them exists (verification A20: exactly
the twelve files, the manifest's SHA-256 each, the contract whole),
so a checkout missing or replacing one fails the suite rather than a
listener; the rest of the suite stays synthetic on purpose, and an
acoustic render without the samples is still refused by name. The block engine a worklet will drive also exists in the core
(ADR 0016): a project compiled to an immutable plan, a pure transport,
one block kernel sample-exact at any block size and shared with the
offline render, and the typed message protocol, and the AudioWorklet
shell around it (ADR 0017): a tested worklet core, the one processor
class the platform requires, an esbuild pre-bundle, and a page that
plays the JSON example song, verified in headless Chromium
(verification A14). The M3 arrange screen exists: the page is the timeline - sections, chord lane, ruler seek and bar loop, eight tracks with mute and solo, clip placement, move, trim, duplicate, delete, snap and zoom, undo and redo, autosave, and open, binary save, JSON and WAV export - checked in headless Chromium (verification W8). The piano roll exists too: a chip clip opens from the arrangement on Canvas - draw, select, move, resize, duplicate, delete, quantize, snap, zoom, a velocity lane, computer-keyboard audition and step input, track preset selection over all 256 slots, a new clip added and placed from an empty project (factory presets in the first 64 slots), and a placed clip looped through the one transport (ADR 0019, verification W9 and W10). The drum step sequencer exists too: a pattern opens from the arrangement as twelve rows of real buttons - sixteenths or thirty-seconds, two bars a page, normal, accent, and ghost painted or erased by drag as one command a gesture, hits off the stated grid kept, marked, and listed rather than lost, the kit switched per project then (the editor's kit is temporary now, ADR 0031 addendum) with the sampled kit refused by name where a sample did not arrive, the song's swing, a sound auditioned through the core's own hit, a new pattern added and placed from an empty project, and a placed pattern looped through the one transport (ADR 0020, verification W11 and W12). The preset browser and editor exist too: all 256 slots as real buttons - search, factory categories only while a slot holds a factory preset whole, custom and empty filings, stepped SVG envelopes over the domain's exact 1/60-second frames painted by drag as one command a gesture with a numeric route to the same frames, loop starts, waveform and base duty, arpeggio and vibrato, duplicate, rename, a referenced clear warned about, and audition through the core's own chip voice alone (ADR 0021, verification W13 and W14; assignment stood there then and stands on the track header in Song now, ADR 0031). The loop machine's domain and audio code exist and are tested - a pure bar-quantized scheduler, a grid plan, an engine landing launches, scenes, and edits on the exact boundary sample, the worklet in loop mode (ADR 0022 and 0023, verification A16 to A19) - and a screen was built and headless-checked (ADR 0024, W15 and W16), then taken out of the interface: performance is v2, scenes reserved in the model and formats, no Loop mode in v1 (ADR 0030, below). The two built-in demo songs exist too: original Kvadrat JSON in `demos/` - Soda Pop Heart (acoustic drums, 148 BPM, the first run) and Square Heart (electronic, 138 BPM), MIT like the code - picked from the File menu, switching freely while untouched and asking before replacing edited or stored work, a load replacing the autosave at once (ADR 0025, verification W17 and W18). The committed browser smoke test exists too (ADR 0026, verification W19): the static export driven in headless Chromium over the DevTools protocol with Node built-ins only - the demo opening, the arrangement sounding, an edit with undo and redo, the autosave over a reload (its loop path retired with the mode, ADR 0030), no page error - run as `pnpm smoke:browser` after a build, not inside `pnpm verify`, with the exact CI step stated in W19 and owed to the workflow before CI may be claimed to repeat it. The song and mixer settings exist too (verification W20 and W21): the transport tempo and a Song panel - title, author, comment, tempo, meter, key, sections added, renamed, resized, and deleted with the domain's refusals shown, the chord lane (a field a bar then, a picker now, below) - a Mixer panel (track name, role, volume, pan, sends, mute, solo, the send delay and reverb; the limiter has no setting), clip duplicate, rename with references following (the one new domain command, `rename-clip`), and delete refused by its uses, Open asking before replacing edited or stored work under ADR 0025's rule, and a credits surface naming the MIT code and demos, Virtuosity Drums and VCSL under CC0, and the modifications. That settings slice predates ADR 0028; sections are parts now (key facts below), the timeline editing them through shims until the modes interface lands, and a meter change under music written to the old bar line is refused whole. The shell is an application rather than a toolbar of every verb (ADR 0027): a Radix menubar (File, Edit, Song, View, Help, shortcuts stated in the items, demo songs a submenu), a transport row of Lucide icon buttons with tooltips, position, tempo, loop, mode tabs (Arrange and Loop then, the four modes now, below), history, snap, and zoom, Song settings and Mixer docked in Song alone behind that screen's own Settings button (ADR 0030 addendum; no global menu or control-row route, leaving Song closes them) and editable while playing, the editors in a docked frame, and Credits and the keyboard shortcuts as modal dialogs. Space plays only from the page itself, by a pure keyboard guard every screen asks. Arrange input is picked, not typed (ADR 0027 addendum, verification W23): a section marker and every beat of the chord lane are buttons opening dialogs - a section's name, bars, insert, delete, and chord bars; a chord picker (whole bar or a beat, twelve roots, the domain's qualities, slash bass, N.C., continuation, the bar beside); a clip, a new clip (name, bars, track, editor), and a block (track, start and length by bars) - the tempo and meter are steppers at the domain's bounds, the Song panel's only text is title, author, and comment, and the JSON chord notation reader the panel used is deleted, that notation staying in JSON import. Modal is for reading and for one short question about one thing; docked is for working in. The window is the surface (ADR 0027, second addendum, verification W24): the root stands at 100dvh and the page never scrolls, the timeline and the clip dock under it share the height the header leaves and scroll inside themselves (lanes sticky over tracks, headers sticky past bars), editors and panels fit the same height, and the clips are columns of one-line rows - click to place, double-click or Enter to edit, one ellipsis menu a row, the menubar primitive standing alone rather than a dropdown dependency. The modes exist (ADR 0029, W25 and W26), as the four composition modes of ADR 0030 (W27 to W29): Sounds, Clips, Sections, and Song in hierarchy order, mode selection at the far left, one project, the song transport (play, stop, position, BPM) in Song only with each other level auditioning alone and leaving Song stopping song playback, selection as a connected segmented control and toggles as standalone LED buttons with aria-pressed, edits saved immediately - Sounds making sounds alone over the slots, with save-as a named copy and no assignment (ADR 0031 below); Clips as the library whole and one clip's editor in a frame stating a temporary track and preset, not saved, the clip looped alone placed or not, a large close; Sections as the parts with their usage and one part open on its relative timeline (chords picked, blocks placed, moved, trimmed, copied, and deleted inside the part, the part looped alone); Song as the sequence with badges and the instance inspector (label, place, dropped tracks, per-bar replacements and silences, each exception clearing alone) over a display-only expanded timeline (ruler seek and bar loop, mute and solo, provenance badges, a click selecting the instance, a double-click opening the part; blocks do not drag there, and Snap governs the seek only); Loop out of the v1 interface entirely - improvised performance is a separate axis from composition, v2 beside user-imported samples, to be framed as compose versus perform and never appended to the hierarchy tabs; its domain and audio code and tests stay, scenes stay reserved and round-trip in binary and JSON, the demos keeping theirs, and M4 acceptance is not claimed. The clip dock, the arrange block gestures, and the section and block dialog routes are retired; a new clip stands unplaced. Two hierarchies stand stated (ADR 0031, verification W30 and W31): SONG over SECTION over CLIP, and SONG over TRACK over SOUND - Sounds makes sounds and assigns nothing (the track strip and assign press are gone, used-by staying as information), a track header in Song is a button beside mute and solo opening that track's sound (a preset slot searched over occupied, empty, or all 256, auditioned alone, used as one command or none where it already stands; the drum kit stated as the project's one kit, kick, snare, and hat auditioned from the kit stated, the player's drum audition taking the kit), enabling a loop range by toggle or ruler drag brings a playhead outside the half-open range to its start by a pure entry reading (the engine still never loops an explicit seek past the end), GitHub stands in the Help menu alone, and the opening window centers the wordmark with stepping squares, a refusal with no indicator. The exception ADR 0031 named is gone by its same-day addendum (verification W32): the drum pattern editor's kit is the clip's temporary sound - opening at the project kit, labeled not saved, hit audition and clip-only playback following it, no command, undo step, or autosave, the sampled kit fetched and refused by name even in an electronic song - and the project kit changes only on the drum track in Song, whose dialog groups the sounds the song already plays first, with their tracks and the current marked, under search and filing alike, the kit in use marked on its choice. The basic editing operations exist (ADR 0032, verification W33): a right-click stands the surface's own menu (the menubar primitive controlled open at the pointer, no new dependency; fields keep the native menu by the pure keyboard guard, a drum right drag still erases where a right press is the bar's menu), one typed clipboard inside the song (notes, drum hits by bar, row, or pattern, a clip, blocks, an instance, a part; cut, copy, paste by menu and keyboard, one gesture one existing command one undo, a fragment that does not fit refused whole, no domain or format change), a clip dragged from a part's dock onto its tracks under a ghost the domain itself judges, the sequence reordered by dragging its chips, notes copied under Alt, and the playhead grabbable in the Song ruler (scrub playing or stopped, the ruler beside it still dragging the loop, ADR 0031's explicit-seek rule whole), a part and a clip cued and scrubbed by their own rulers, an audition scrub a buffer restart. The expanded Song timeline still displays only: a block there answers for its instance. Sounds is a synth panel (ADR 0033, verification W34): the 256 slots beside four modules - oscillator drawn at its duty, envelopes against their axes with the loop region stated, arpeggio steps painted against zero, vibrato delay, rate, and depth with the oscillator's own curve moving under a slider's draft - native range inputs at the domain's bounds, previewing while they travel and committing once, exact fields where a step cannot state a value, module power as LED toggles and waveform, duty, and kind as connected selections, duplicate beside save-as, a slot's own right-click menu, and a two-octave keyboard under the panel with the computer keyboard's two rows beside it, every note ADR 0019's fixed buffer alone then (held voices now, ADR 0034 and 0035 below), a preset not on the clipboard, and no domain, format, or audio change in the slice. The keyboards hold and a MIDI keyboard writes (ADR 0034 and 0035, verification W35): held voices in the worklet by the hand that pressed them, Sounds and the roll letting every press go on close, blur, and hiding, the fixed buffer standing for the one-shot click; Web MIDI with absence stated (no Web MIDI in Safari, refused, ready with nothing plugged in), hot-plug, a chosen device, messages parsed purely; step input plain, split (a function octave low - whole to thirty-second, dot, triplet, rest, tie, back, erase - velocity in the middle, pitch high, touch ignored), or compressed for twenty-five keys, a chord gathering until every pitch key is released and committing as one command; and the application's settings in the Edit menu, drawn as the keyboard itself with the split points dragged on it, versioned in the browser and never in a song. No real MIDI device has been tested, and real-time recording, MIDI files, sustain, and bend stay out. A phone window exists (ADR 0036, verification W36): playback, browsing, and basic edits in a stacked small layout, not parity, dense grids scrolling inside their own frames. The page installs and opens offline whole (ADR 0037, W37): one release cached as one, an update offered and never taken unasked. The playhead turns the page (ADR 0038, W38): follow by page in Song, a part, and the roll, a hand scrolling mid-run taking the view for that run, the switch the application's and kept in the browser. Size and hand are separate axes (ADR 0039, W39): layout by width alone (small 48rem with 30rem refinements, medium to 72rem, large past it), density and operations by the platform's pointer and hover queries and each event's pointer type alone - a coarse primary at a finger's targets at every size, any coarse pointer the safe touch actions, hover dress only where hover stands, safe-area insets unconditional, no device library and no user-agent reading (a tablet's browser may state a desktop agent; capability is the evidence), a long press opening the surface's own context menu with the previewed gesture discarded, a pinch and a modified wheel stepping the stated zoom levels in Song, a part, and the roll with the music under the hand kept under it, and a test holding every width block layout alone. No real tablet or Safari has verified any of that; a real phone has since been used (real-hardware evidence below), which is one phone and not a device matrix. Compact chrome stands over it (ADR 0040, verification W40, and docs/ui-design.md is the current interface whole): a small toolbar selection is the one value standing - a tap cycles view state, a long press, right press, or down arrow opens every choice, a choice that edits opens the dialog on the tap - the tempo is a readout and a slider dialog committing once where space or a finger asks, zoom buttons stand only under a fine hand, a placed clip and an instance answer in a half-modal bottom sheet small and docked wide, and the small header is icons and readouts in stated rows at the same targets (159 of 844 measured, the timeline about 570, where 352 and about 300 stood; the desktop checked unchanged). The track headers stand above a small timeline (ADR 0041, verification W41): two rows of four chips in Song and a part alike, a 28-pixel gutter of color and number where the 160-pixel column stood, one time axis never split and no track behind a picker, a chip opening its track's sheet in Song (mute and solo whole, the one sound dialog) or the track's menu in a part, a small Song lane 44 pixels under either hand - music 353 pixels and about 3.7 bars at 390 by 844 where 221 and about 2.3 stood, all eight lanes whole, mute two presses where the column stated one, the wide column checked unchanged. A tap is answered on its release, never its landing (ADR 0042, verification W42): selection and activation commit by click through one pure tap machine and gate - still within ten pixels, alone, uncancelled, on the subject landed on - so a swipe, scroll, pinch, or long press beginning on a block, row, chip, or step selects, opens, places, and sounds nothing; an editing drag still previews from its landing, only the primary pointer begins or travels it, a second finger discards it whole, and a finger's selection, audition, and ruler cue stand on the release, instrument keys alone answering the landing; the mouse and keyboard stand as they did. Real-hardware evidence, stated whole: the maintainer has confirmed playback in Chrome on a Mac, auditioned both demos, made one complete song end to end, verified a preview deployment (<https://kvadrat-5fo.pages.dev>, a preview address whose URL will change when a custom domain or subdomain is put in place) in a real browser, and used the page on a real phone, where a tap defect was found, fixed, and the phone improvements deployed; deployment from CI to Cloudflare Pages works, its production approval gate intentionally off during the preview (docs/deployment.md). Releases start at v0.1.0 and increment through 0.x, immutable once published (docs/releasing.md): the formats and factory presets may change during 0.x, every such change stated in that release's notes, the CLI checkout-only, and reserved scenes can be cleared from the page so a clip only a scene used can then be deleted. Safari, dropouts under load, latency, and a real MIDI device are still unverified, so M3 and v1.0.0 are not claimed done on that alone; M4 is v2, not claimed.
M2 is therefore not done either; its
acceptance is the demo song playing in a real browser without
dropouts, which neither headless checks nor one maintainer machine
establish - dropouts under load, latency, and Safari are unchecked. Never describe planned work as existing,
in code, docs, comments, commits, or pull requests. Check
[docs/MILESTONES.md](docs/MILESTONES.md) for what milestone is current
and [docs/specification.md](docs/specification.md) for planned scope
before starting.

Key facts:

- 8 tracks total; drums occupy one of the eight. No vocal or
  audio-recording track is planned, at any version.
- Clips have no sound; tracks own sound. Sections are reusable parts
  (name, bars, self-contained chords, placements at relative ticks,
  closed inside the part) and the song is a sequence of instances with
  labels, per-track/bar overrides, and silenced tracks. No real
  copies: editing a definition changes every instance. The absolute
  timeline is a pure derived expansion the renderer consumes. Scenes
  are reserved performance data in v1: kept and round-tripped, no
  interface (ADR 0030). JSON defines parts once and
  sequences them by name; base clips are shorthand inside a part. See
  [ADR 0028](docs/adr/0028-sections-are-reusable-parts.md). The parts
  and sequence interface is four composition modes in hierarchy
  order - Sounds, Clips, Sections, Song (ADR 0029, ADR 0030), mode
  selection at the far left, the song transport in Song only - the
  song timeline a display reading, never a block editor. Two stacks
  meet at the song (ADR 0031): SONG over SECTION over CLIP, and SONG
  over TRACK over SOUND - Sounds makes sounds and assigns nothing, a
  track's sound is chosen on its header in Song, and enabling a loop
  range enters it rather than lighting bars playback never reaches. Loop is
  improvised performance, a separate axis and v2 work beside
  imported samples, never a fifth hierarchy tab.
- Formats: custom chunked binary (`.kvadrat`), canonical and exact,
  JSON with a public JSON Schema as the AI composition language, and
  WAV export.
- Static first: Next.js static export, no server. A future desktop
  build must stay possible through ports, but v1 ships no desktop code.
- MIT code and demo songs (`demos/`); bundled third-party assets CC0
  in principle, provenance recorded per asset.
- American English only, everywhere in the repository. See below.

## Architecture boundaries

Functional core, imperative shell. Read (impure), parse and transform
(pure), execute or persist (impure).

```text
packages/domain/          pure: project model, commands, invariants
packages/audio-core/      pure: DSP, mixing math, offline rendering
packages/project-format/  pure: binary and JSON parse/serialize, schema
packages/cli/             shell: arguments, file I/O, exit codes
apps/web/                 shell: Next.js, React, DOM, Canvas, Web Audio
```

Rules:

- Pure packages must not import React, Next.js, DOM APIs, Web Audio, or
  Node I/O (`fs`, `process`, network, clock, randomness). They take
  immutable data and return immutable data or an `Either`. If a pure
  function needs the time, an ID, or random numbers, they are passed in.
- `apps/web` and `packages/cli` are the only imperative shells. They
  read bytes and events, call the pure core, and perform effects. Domain
  rules do not live in components, route files, or CLI argument handlers.
- File I/O, storage, download, and other platform concerns sit behind
  narrow ports (types describing behavior), injected explicitly. The
  browser adapter is one implementation; a future desktop adapter must
  not require domain changes. See
  [ADR 0007](docs/adr/0007-static-first-electron-later-via-ports.md).
- Dependencies point inward: shells depend on pure packages, never the
  reverse. `audio-core` and `project-format` may depend on `domain`
  types; `domain` depends on nothing else in the workspace.
- One project model. Sounds, Clips, Sections, and Song are views and
  commands over the same immutable project (and v2 performance will
  be another view over it), never parallel models that
  need synchronizing.
- Every edit is a command in a command algebraic data type, applied by
  a pure `applyCommand` returning `Either<DomainError, Project>`.
  Undo/redo is a history of immutable snapshots. No component mutates a
  project directly. See
  [ADR 0006](docs/adr/0006-no-state-management-library.md).
- No state-management library. React is a thin shell. The audio engine
  lives outside React, and per-frame values such as the playhead are
  read directly by drawing code, never stored in React state.
- No `SharedArrayBuffer` dependency; static hosting must not need
  special cross-origin isolation headers.
- High cohesion, low coupling, rule of three: duplication is cheaper
  than the wrong abstraction. Do not build a framework until three
  concrete uses show the pattern. Composition over inheritance; there
  are no classes (see below).
- No temporal coupling: never design an API where `a()` must be called
  before `b()` for an object to be valid. Encode the sequence in types.

## Coding conventions

TypeScript strict throughout. Design for changeability and verifiability:
local reasoning and compile-time or test-time guarantees over runtime
convenience, cleverness, or a small diff. Never weaken a type, a lint
rule, or a test to silence an error; diagnose the root cause.

### Strict TDD, with a verified RED

1. **RED.** Write a failing test that specifies the behavior or
   reproduces the defect. Run it and verify it fails for the expected
   reason before writing production code. A test that was never seen
   failing proves nothing.
2. **GREEN.** Write the cleanest straightforward implementation that
   passes.
3. **REFACTOR.** Remove duplication, refine types, extract pure
   functions, restore boundaries, keeping tests green.

Never change an existing test to make broken implementation pass unless
the specification itself has explicitly changed, and say so in the pull
request when it has. Work in small cycles; run typecheck, lint, and
tests after each logical step.

### Type-driven design

- Make illegal states unrepresentable. Encode invariants in types, not
  in assertions, comments, or discipline.
- Algebraic data types over booleans and optional-property bags. Model
  mutually exclusive states as `readonly` discriminated unions:

  ```ts
  type LoadState =
    | { readonly status: "idle" }
    | { readonly status: "loading" }
    | { readonly status: "loaded"; readonly project: Project }
    | { readonly status: "failed"; readonly error: LoadError };
  ```

- No boolean blindness. Never use `boolean` for a domain state, mode,
  flag, parameter, or outcome; use a string literal union or a
  discriminated union that can grow a third case. `boolean` is allowed
  only as the immediate return of a pure predicate or type guard
  (`isEmpty`, `isTick`) consumed at once by control flow.
- Branded types for domain primitives: ticks, bars, beats, track IDs,
  clip IDs, preset slots, MIDI-like note numbers, tempo, gain, and the
  like are not bare `number` or `string`. Construct brands through a
  parser or type predicate, never through an `as` assertion.
- Parse, don't validate. Untrusted input (JSON, binary bytes, storage,
  URL parameters, form values) is parsed once at the boundary into
  strict domain types, returning `Either`. Internal functions accept
  the refined types and never re-validate primitives.
- Errors as data. Expected failures are discriminated-union error types
  returned in `Either`; absence is `Option`. Never `throw` for an
  expected domain or parse error, never use `null` or `undefined` for
  domain absence, never swallow an error silently. Exceptions are for
  unrecoverable programmer bugs only. Wrap throwing external I/O at the
  shell boundary and convert it to data.
- Exhaustive matching. Every `switch` on a union is exhaustive with
  no `default` (the linter enforces this), or ends with
  `default: return assertNever(value)` where a default is required, so
  adding a variant is a compile error at every unhandled site.

### Control flow and immutability

- Pure functions first, expressions over statements, pipelines over
  imperative control structures.
- `const` only; no `let`, no `for` or `while` loops, no mutation, no
  classes. Use `map`, `filter`, `flatMap`, `reduce`, recursion where it
  is clearer, and immutable updates. Fields are `readonly`; collections
  are `readonly T[]` (follow the linter where it prefers that spelling).
  Genuinely hot DSP or drawing code that appears to need mutation or a
  loop is a discussion and an ADR first, not a local exception, and any
  agreed exception stays inside a small, tested, clearly marked module
  whose public surface is still pure.
- Dependency injection by curried higher-order functions or explicit
  argument records. No globals, singletons, service locators, or direct
  environment access inside logic.
- Keep cyclomatic complexity low; decompose nested branching into small
  named pure functions.

### Forbidden

Zero tolerance; the linter enforces most of this and must not be
weakened to get a change through:

- `any` — use `unknown` plus narrowing or a schema parser.
- Type assertions `as Type` and non-null `!`. `as const` and
  `as const satisfies T` are the only exceptions.
- `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, `eslint-disable`.
- `enum` and `namespace` — use `as const` objects and derived unions.
- Internal barrel files (`index.ts` re-exporting a folder). Import from
  the module that defines the thing. A package's published entry point,
  where the package configuration defines one, is the only exception.
- Coverage gaming: ignore comments, assertion-less tests, tests written
  to execute lines rather than specify behavior.
- Classes, `let`, loops, mutation (above).

### fp-ts, practical subset

Use `Either`, `Option`, `pipe`, and `ReadonlyArray` helpers. Do not
spread higher-kinded machinery, typeclass dictionaries, or effect
systems through the codebase. Readability for contributors and AI agents
comes first; a plain named function beats a clever combinator chain.
See [ADR 0005](docs/adr/0005-fp-ts-practical-subset.md).

### Regular expressions are a last resort

Casual pattern matching is not a parsing strategy. Prefer ready-made
functions first (standard library string operations, URL and path
parsers, number and date parsers), then decomposing the structure
yourself: scanners, small parsers, split and trim operations, explicit
character checks. A regular expression is allowed only when the pattern
is genuinely regular, bounded, and clearer than the alternatives, with
the reason evident where it stands. Anchored, bounded spellings of a
format's own grammar (an identifier, a pitch name, a time signature)
can meet that bar; trimming, splitting, path handling, and anything
quantified over uncontrolled input do not, because a quantified pattern
over hostile text is a denial-of-service shape as well as a readability
one. When a pattern stays, state what bounds its input.

### Documentation comments

Required, and enforced by ESLint, for:

- named functions,
- named arrow functions,
- React components,
- public types.

Exempt: inline anonymous callbacks and test `describe` / `it` blocks.

A documentation comment states what the thing means in the domain, its
invariants, units (ticks, seconds, samples, decibels), and how failure
is represented. It does not restate the signature or narrate the
implementation line by line. Update the comment in the same change as
the behavior.

### React and Next.js

- Server Components by default; `'use client'` only at leaves that
  genuinely need the browser. Client components receive resolved,
  serializable props and never import server-only modules.
- Static export constraints: no API routes, Server Actions, middleware,
  runtime `headers()` or `cookies()`, or ISR. Dynamic params come from
  `generateStaticParams`. Nothing secret or per-visitor in client code.
- Props are `type` aliases with `readonly` fields; no prop mutation, no
  `defaultProps`. Lists use a stable domain key, never the array index.
- CSS Modules with design tokens. No styled component library and no
  utility CSS framework. The narrow exception, by ADR 0027: Radix
  unstyled primitives (menubar, dialog, tabs, tooltip; a further
  primitive argues its own case) and Lucide icons, dressed entirely
  from the tokens, holding no project state. Modal is for reading
  and for one short question about one thing already pointed at (a
  chord bar, a clip, a new clip); docked is for working in,
  and a level's audition stays reachable while working in it. The four composition modes stand in hierarchy order,
  mode selection at the far left, the song transport in Song only
  and leaving Song stopping song playback - no invisible playback -
  selection (one of many) a connected segmented control with the
  standing choice filled, a toggle (independent on/off) a standalone
  LED button stating aria-pressed, a plain action neither, and no
  interface text narrating any of it (ADR 0029, ADR 0030):
  a clip's sound in its editor is temporary and never saved, a part
  edits in Sections, an exception on its instance in Song, and the
  expanded song timeline displays only - no block gesture may guess
  which level it edits. Musical input is picked, not typed: grids, steppers at
  the domain's bounds, and native selects, text only for a name, a
  refusal shown in the dialog that earned it. The window is the surface: 100dvh, no page scrolling, fixed header and status strip, every work area `min-height: 0` and scrolling inside its own frame, no component stating a viewport height of its own. The keyboard has one owner at a time,
  decided purely in `apps/web/src/state/keyboard-guard.ts`: an open
  menu or dialog owns it whole, fields are never intercepted, and
  Space plays only from the page itself.
- Accessibility basics are not optional: real `button`, `a`, and `input`
  elements with visible text or an `aria-label`, an associated `label`
  for every control, one `h1` per page, no skipped heading levels,
  keyboard operation at the important points, and track colors chosen
  for color-vision diversity. Canvas surfaces need a non-Canvas way to
  reach the same information or action where that is feasible, and the
  gap is stated plainly where it is not.

### English only

All repository text is American English (American spelling: behavior, color, quantize, serialize): code, identifiers, comments, docs, test
names, fixtures, commit messages, and UI strings. No other script in
repository files, including in the product name; Kvadrat is spelled in
Latin letters. Artwork inside a logo image is the only possible
exception, and it is not text in the repository. CI runs an English-only
guard (`scripts/check-english.mts` over the pure
`scripts/english-guard.mts`), and it is an allowlist, not a denylist of
scripts: printable ASCII, tab, line feed, and the em dash (U+2014), the
one typographic character the repository uses, and nothing else, with
every refusal naming the file, line, column, character, and code point.
Non-English data a test genuinely needs is spelled as a `\u` escape in
the source, which is ASCII; permitting another character is a change to
the allowlist with the use stated, never a character typed into a
document or a path exception for one file. See
[ADR 0008](docs/adr/0008-english-only-repository.md).

### Supply chain

- pnpm only: `pnpm install`, `pnpm add`, `pnpm exec`, `pnpm <script>`.
  npm, npx, yarn, bun, and `pnpm dlx` are forbidden.
- Exact versions, a committed lockfile, frozen installs in CI, and a
  3-day minimum release age for new package versions. The settings in
  `.npmrc` are authoritative.
- Never bypass a blocked or too-new package: no registry overrides, no
  `--ignore-scripts=false` workarounds, no editing the lockfile by hand,
  no vendoring a tarball to dodge the delay. If a needed version is too
  new, wait, or raise it for a maintainer decision with the reason
  stated. A security patch is still a maintainer decision, not a silent
  bypass.
- Prefer no new dependency. A new dependency needs a justification in
  the pull request: what it does, why the standard library or existing
  dependencies cannot, its maintenance and license, and its size.
- GitHub Actions are pinned by full commit SHA. Dependabot proposes
  updates; humans and agents do not float versions.

## Testing rules

- Vitest for unit and integration tests, fast-check for property tests,
  the committed DevTools-protocol smoke test (`pnpm smoke:browser`,
  ADR 0026: Node built-ins, an installed Chromium, no dependency and
  no browser download) for the browser paths that matter. Coverage
  floor 80%, and coverage is a floor, not a target to game.
- Pure code is tested without mocks. If a test needs a mock, the code
  under test is probably in the wrong layer; move the logic into the
  core and test the shell thinly.
- Property tests where the property is the specification: format
  round-trips, parser rejection of malformed input, command and undo
  invariants, tick and bar conversions, DSP bounds (no NaN, no sample
  outside range), and offline render determinism.
- Test failure paths as data: assert the exact error variant, not merely
  that something failed. Error messages meant for AI agents and users
  are part of the specification and are tested.
- No test depends on the network, the wall clock, local timezone, or
  test execution order. Pass time and randomness in; seed properties
  reproducibly and keep counterexamples as regression tests.
- Binary fixtures are stored as base64 text (`.b64`, wrapped at 64
  columns), never as raw binary files, so every fixture travels
  through text-only tooling and shows up in diffs; tests decode the
  text before use.
- A bug fix starts with a failing regression test.
- Browser behavior is verified in a real browser, not inferred from a
  passing build. Audio changes state how they were listened to or
  measured; "tests pass" alone does not establish that playback has no
  dropouts.

### The proposition list

[docs/verification/](docs/verification/README.md) is what this project
claims is true, how each claim is checked, and what none of it
establishes. The stance is lightweight and deliberate: types first,
exhaustive enumeration where the domain is finite and small, property
tests, fuzzing of untrusted input, and stateful command sequences. No
proof assistant and no second formal copy of the model; property tests
search for counterexamples and are never described as proofs, and
types prove only what they encode.

- A change that adds behavior, a format, or an invariant extends the
  matching category file in `docs/verification/` in the same pull
  request: the new propositions,
  their method, where the test lives, and their honest limits, or a
  plain statement of why there are none. Shipping the behavior without
  the proposition is incomplete in the same way as shipping it with a
  document made false.
- Fuzz, property, and stateful tests carry an explicit 30-second
  timeout each, and no other test does: headroom for a small parallel
  runner, never a reason to raise a run count, and a unit test that
  needs it is a defect to state rather than a timeout to add. (Two
  exhaustive binary examples, maximum counts and single-byte
  corruption, already carried 30 seconds before this rule and keep it.)
- Every property states a seed and a bounded run count, so CI is
  reproducible and a failure replays exactly. A generator is part of
  the proposition: say what it can and cannot produce, and judge a
  generator that might go degenerate (mostly rejections, one meter,
  no bar crossed) in the test itself.
- A counterexample becomes a regression test with the value in it, in
  the same change as the fix. Never weaken a proposition to make it
  pass without stating why the proposition was wrong rather than the
  code.
- Oracles are written from the specification in a different shape from
  the code, so they do not share its bug by construction. Where the
  domain judges itself, say so and state the independent check beside
  it.
- The obligations already owed by later slices are listed in
  `docs/verification/obligations.md` and land with the behavior, not after it:
  DSP bounds and determinism and WAV consistency at M2, undo/redo and
  geometry properties at M3, and the M4 loop scheduler, where TLA+ was
  considered against stateful fast-check interleavings and refused
  with an ADR (0023) that names the shape changes revisiting it. Mutation testing and long fuzz campaigns are
  periodic (weekly or manual) audits of the tests, never a
  per-pull-request gate and never a score to game.

## Workflow

- One pull request is one verifiable change. If the acceptance check
  cannot be stated in a sentence or two, split it.
- Work on a branch; `main` is protected and CI is required.
- Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `refactor:`,
  `chore:`, with a scope where it helps, for example
  `feat(domain): add clip placement command`).
- Update the specification, ADRs, skills, and README in the same pull
  request as the behavior they describe. A change that makes a document
  false is incomplete until the document is fixed. A decision that is
  hard to reverse, surprising, or likely to be re-litigated gets an ADR
  in [docs/adr/](docs/adr/README.md).
- `pnpm verify` must pass before a change is called done, and the pull
  request states what was verified and what was not. Report partial
  verification as partial.
- State honest limits up front: untested browsers, unmeasured latency,
  formats not yet frozen. Name defects rather than presenting output as
  clean.
- Do not commit secrets, personal data, local paths, or generated
  artifacts that the build reproduces.

### Skills

Read the matching skill before starting that kind of work:

- [domain-feature-tdd](.agents/skills/domain-feature-tdd/SKILL.md) —
  adding a domain feature with strict TDD.
- [project-formats](.agents/skills/project-formats/SKILL.md) — binary
  and JSON format work.
- [audio-core](.agents/skills/audio-core/SKILL.md) — DSP, worklet, WAV.
- [web-ui](.agents/skills/web-ui/SKILL.md) — static Next.js, CSS
  Modules, Canvas and DOM, accessibility.
- [release-audit](.agents/skills/release-audit/SKILL.md) — completion
  and release audits.

## What not to do

- Do not implement ahead of the current milestone without discussion.
  Later-milestone code, however good, destabilizes the model it guesses
  at. Open an issue with the proposal instead.
- Do not add a state-management library, a styled component library, a
  utility CSS framework, an effect system, or a server. Radix unstyled
  primitives and Lucide icons are the one admitted exception, in the
  scope ADR 0027 states.
- Do not depend on `SharedArrayBuffer` or on hosting-specific headers.
  The static build must also work on plain static hosting for forks.
- Do not add vocal or audio-recording tracks, plug-ins, cloud storage,
  collaboration, or accounts. They are out of scope by decision, not by
  omission.
- Do not put domain rules in React components, Canvas drawing code, the
  AudioWorklet shell, or CLI handlers.
- Do not store the playhead or other per-frame values in React state.
- Do not let the JSON format drift from the domain model or become a
  dump of internal structures. It is a public composition language.
  In particular, do not reintroduce section base clips or overrides
  into the domain, the binary format, or the UI to make import or
  export easier, and do not add placements or raw ticks to JSON to
  make export always succeed. Expansion, folding, and refusing what
  JSON cannot say are the design. See
  [ADR 0011](docs/adr/0011-free-clip-placement-canonical-arrangement.md).
- Do not put snapping in the domain. Placements may start, trim, and
  end at any tick; bars and beats are a UI behavior over that.
- Do not break existing project files silently. Format changes need a
  version decision and a tested migration or an explicit, documented
  rejection.
- Do not bundle an asset without recorded provenance and license, and do
  not imitate a specific artist, song, or commercial product in demo
  content, presets, naming, or artwork.
- Do not weaken types, lint, coverage, the English-only guard, or
  supply-chain settings to make a change pass.
- Do not claim a feature exists, a check passed, or a browser was tested
  unless it was actually done.

## Self-review before finishing

1. Is any domain state lazily a `boolean`, an optional-property bag, or
   a bare `number` or `string` that should be branded?
2. Are expected errors `Either` data with exact variants, and is every
   union matched exhaustively?
3. Are side effects in a shell, dependencies injected, and pure packages
   still free of React, DOM, Web Audio, and Node I/O?
4. Did every new behavior start with a verified failing test, and are
   the failure paths tested?
5. Are documentation comments present where required, and is all text
   English?
6. Do the specification, milestones, ADRs, skills, and README still tell
   the truth after this change, and do the `docs/verification/` files carry
   the propositions this change owes, with their method and limits?
7. Did `pnpm verify` pass, and is anything unverified stated plainly?
