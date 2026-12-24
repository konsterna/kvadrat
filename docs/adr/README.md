# Architecture decision records

Decisions that are hard to reverse, surprising, or likely to be
re-litigated are recorded here, one per file, in the format Status,
Context, Decision, Consequences. An ADR is not edited to change a
decision: a new ADR supersedes it, and the old one's status is updated
to say so.

| ADR | Title | Status | Date |
| --- | --- | --- | --- |
| [0001](0001-hybrid-daw-model.md) | Hybrid DAW model: arrangement, clips, loop, and rhythm machine | Accepted | 2026-12-19 |
| [0002](0002-json-as-ai-composition-language.md) | JSON as the AI composition language | Accepted | 2026-12-19 |
| [0003](0003-custom-chunked-binary-format.md) | Custom chunked binary project format | Accepted | 2026-12-19 |
| [0004](0004-pnpm-monorepo-pure-packages.md) | pnpm monorepo with pure packages | Accepted | 2026-12-19 |
| [0005](0005-fp-ts-practical-subset.md) | fp-ts in a practical subset | Accepted | 2026-12-19 |
| [0006](0006-no-state-management-library.md) | No state-management library: immutable project and command ADT | Accepted | 2026-12-19 |
| [0007](0007-static-first-electron-later-via-ports.md) | Static first, Electron later via ports | Accepted | 2026-12-19 |
| [0008](0008-english-only-repository.md) | English-only repository | Accepted | 2026-12-19 |
| [0009](0009-two-drum-kits-identical-layout.md) | Two drum kits, sampled and synthesized, with identical layout | Accepted | 2026-12-19 |
| [0010](0010-json-composition-notation.md) | JSON notation: structure in JSON, content in strings | Accepted | 2026-12-19 |
| [0011](0011-free-clip-placement-canonical-arrangement.md) | Free clip placement is the canonical arrangement | Superseded by 0028 | 2026-12-19 |
| [0012](0012-hand-written-json-parser.md) | A hand-written JSON parser mirroring the schema | Accepted | 2026-12-20 |
| [0013](0013-binary-layout-versioning-and-strings.md) | Binary layout, required reader version, and WTF-8 strings | Accepted | 2026-12-20 |
| [0014](0014-json-export-exact-placement-equivalence.md) | JSON export representability is exact placement equivalence | Accepted | 2026-12-20 |
| [0015](0015-marked-dsp-kernel-and-middle-chip-character.md) | One marked DSP kernel, and the middle chip character | Accepted | 2026-12-20 |
| [0016](0016-audioworklet-block-engine.md) | A block engine for the AudioWorklet, one kernel for playback and export | Accepted | 2026-12-20 |
| [0017](0017-audioworklet-shell-and-esbuild-prebundle.md) | The AudioWorklet shell, its one class, and an esbuild pre-bundle | Accepted | 2026-12-20 |
| [0018](0018-autosave-binary-in-local-storage.md) | Autosave is the canonical binary in localStorage | Accepted | 2026-12-20 |
| [0019](0019-marked-canvas-drawing-and-buffer-audition.md) | One marked Canvas drawing module, and audition as a rendered buffer | Accepted | 2026-12-20 |
| [0020](0020-drum-grid-is-a-reading.md) | The drum grid is a reading, in the DOM | Accepted | 2026-12-20 |
| [0021](0021-envelope-frames-in-svg.md) | Envelope frames in SVG, categories only while factory-whole | Accepted | 2026-12-20 |
| [0022](0022-loop-machine-bar-quantized-performance.md) | The loop machine, a bar-quantized performance over the one kernel | Accepted; deferred to v2 (0030) | 2026-12-20 |
| [0023](0023-stateful-testing-over-tla-plus-for-the-loop-scheduler.md) | Stateful testing over TLA+ for the loop scheduler | Accepted | 2026-12-20 |
| [0024](0024-loop-screen-is-a-reading.md) | The loop screen is a reading, and the player holds the mode | Accepted; not in the v1 interface (0030) | 2026-12-20 |
| [0025](0025-demo-songs-and-what-a-load-replaces.md) | Demo songs are JSON, and a load replaces the autosave at once | Accepted | 2026-12-20 |
| [0026](0026-browser-smoke-over-the-devtools-protocol.md) | The browser smoke test over the DevTools protocol, not Playwright | Accepted | 2026-12-20 |
| [0027](0027-radix-primitives-and-lucide-icons.md) | Radix unstyled primitives and Lucide icons, not a component library whole | Accepted | 2026-12-20 |
| [0028](0028-sections-are-reusable-parts.md) | Sections are reusable parts, and the song is a sequence | Accepted | 2026-12-20 |
| [0029](0029-five-modes-in-hierarchy-order.md) | Five modes in hierarchy order, and the song timeline displays | Superseded in part by 0030 and 0054 | 2026-12-20 |
| [0030](0030-four-modes-transport-ownership-selection-vs-toggle.md) | Four modes, transport ownership, selection versus toggle | Accepted | 2026-12-20 |
| [0031](0031-two-hierarchies-and-entering-a-loop.md) | Two hierarchies, and entering a loop range | Superseded in part by 0054 | 2026-12-20 |
| [0032](0032-basic-editing-operations.md) | Basic editing operations - own menus, a typed clipboard, drags, and a grabbable playhead | Accepted | 2026-12-20 |
| [0033](0033-sounds-is-a-synth-panel.md) | Sounds is a synth panel - modules, native sliders, a keyboard | Accepted | 2026-12-21 |
| [0034](0034-held-note-audition-in-the-worklet.md) | A held note in the worklet - voices by hand beside the engine | Accepted | 2026-12-21 |
| [0035](0035-midi-split-keyboard-and-settings.md) | A MIDI keyboard split for writing, and settings drawn as the keyboard | Accepted | 2026-12-21 |
| [0036](0036-a-phone-window-not-parity.md) | A phone window - playback, browsing, and basic edits, not parity | Superseded in part by 0039 | 2026-12-21 |
| [0037](0037-installable-and-offline-one-release-whole.md) | Installable and offline - one release, whole, and never taken unasked | Accepted | 2026-12-21 |
| [0038](0038-the-playhead-turns-the-page.md) | The playhead turns the page - follow by page, never under a hand | Accepted | 2026-12-21 |

| [0039](0039-size-and-hand-are-separate-axes.md) | Size and hand are separate axes - layout by width, operations by pointer | Accepted | 2026-12-21 |
| [0040](0040-compact-chrome-the-music-keeps-the-window.md) | Compact chrome - the music keeps the window | Superseded in part by 0055 | 2026-12-21 |
| [0041](0041-track-headers-above-a-small-timeline.md) | Track headers above a small timeline - two rows of chips, a gutter, one time axis | Accepted | 2026-12-21 |
| [0042](0042-a-tap-is-answered-on-its-release.md) | A tap is answered on its release, never its landing | Accepted | 2026-12-22 |
| [0043](0043-a-draft-band-from-the-chord-lane.md) | A draft band from the chord lane - pure, deterministic, ordinary clips | Accepted | 2026-12-22 |
| [0044](0044-structure-templates-and-visible-harmony.md) | Structure templates and visible harmony - a skeleton of parts, chords as information | Accepted | 2026-12-22 |
| [0045](0045-the-song-bar-states-its-two-levels-and-notices-stand-by-weight.md) | The song bar states its two levels, and notices stand by weight - a title row, Structure over Timeline, snackbars and one blocking dialog | Accepted | 2026-12-22 |
| [0046](0046-a-drum-pattern-library-of-ordinary-clips.md) | A drum pattern library of ordinary clips - grooves per beat, fills from their ending | Accepted | 2026-12-22 |
| [0047](0047-paste-json-is-the-ai-composition-entrance.md) | Paste JSON is the AI composition entrance - a document entrance, judged where it lands | Accepted | 2026-12-22 |
| [0048](0048-fraction-durations-and-velocity-suffixes.md) | Fraction durations and velocity suffixes - JSON states every length and velocity exactly | Accepted | 2026-12-22 |
| [0049](0049-format-versions-are-semver-pairs.md) | Format versions are semver pairs - independent per format, no guarantee before 1.0 | Accepted | 2026-12-22 |
| [0050](0050-the-release-version-is-stated-once.md) | The release version is stated once, in the root manifest | Accepted | 2026-12-23 |
| [0051](0051-pictograms-over-words-and-fixed-control-sizes.md) | Pictograms over words, and controls at fixed sizes - localize by removing language | Accepted; transport addendum by 0055 | 2026-12-23 |
| [0052](0052-menus-stand-only-at-the-large-window.md) | Menus stand only at the large window, tool buttons below it, and a dialog is the whole small window | Accepted | 2026-12-23 |
| [0053](0053-the-structure-map-is-the-subject-and-exceptions-are-a-grid.md) | The structure map is the subject, and exceptions are a grid - connected blocks as wide as their parts, tracks by bars over the part | Accepted | 2026-12-23 |
| [0054](0054-the-temporary-sound-is-one-source-chosen-in-a-dialog.md) | The temporary sound is one source, chosen in a dialog - a track, a preset on a neutral seat, or a kit, stated on one button in the clip frame | Accepted | 2026-12-24 |
| [0055](0055-the-tempo-is-one-readout-and-the-transport-states-by-icon-color.md) | The tempo is one readout, and the transport states by icon color - no inline stepper at any size, loop and follow dim or lit in the fixed square, and no transport control sliced | Accepted; addendum: the on standing is a filled ground | 2026-12-24 |
| [0056](0056-choices-and-counts-state-themselves-plainly.md) | Choices and counts state themselves plainly - the Song snap chosen in a dialog, the clip library's order a view choice, and use counts in words, never a bare multiplier | Accepted | 2026-12-24 |

## Writing a new ADR

1. Take the next number. Name the file `NNNN-short-title.md`.
2. Context states the forces, not the conclusion. Decision states what
   will be done, in the present tense. Consequences include the costs
   and what becomes harder, not only the benefits.
3. Add the row to this index in the same pull request.
4. If the decision changes behavior, the specification, skills, and
   README are updated in that pull request too. See
   [AGENTS.md](../../AGENTS.md).
