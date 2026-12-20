# Kvadrat

An 8-track hybrid DAW for 8-bit chiptune pop in the browser, designed so
that AI agents can compose for it through a validated JSON format.

The name comes from the Russian word for a square, after the square wave
at the core of the sound. The Latin spelling, Kvadrat, is canonical.

## Status: pre-release, M1 implemented, M2 and M3 in progress

The page plays, arranges, and writes chip parts and drum patterns
from an empty project; presets cannot be edited in it yet.

Kvadrat is currently at **M1, the domain model and project formats,
implemented, plus the first slice of M2, the sound engine**, on the M0
repository foundation of a pnpm monorepo, strict TypeScript and test
tooling, CI, contributor and AI-agent rules, specifications, and
architecture decision records. The
domain model, the JSON import parser, JSON export, and the binary
project format exist as tested pure packages — a song in the
composition format validates and expands into the domain model, a
project encodes to `.kvadrat` bytes and back exactly, and JSON export
folds a representable project back to the composition format or
refuses it by name — and the CLI runs all of it headlessly
(`pnpm kvadrat --help`, [docs/cli.md](docs/cli.md)), shipping the 64
factory presets, so a JSON song may name one or define its own.

The M2 first slice is the pure sound core in `packages/audio-core`:
chip DSP (pulse with selectable duty, stepped triangle, LFSR noise,
4-bit volume quantization, in the adopted middle character of ADR
0015), an offline renderer with mixer, send delay and reverb, and a
master limiter, a synthesized electronic drum kit, the 64 factory
presets ([docs/factory-presets.md](docs/factory-presets.md), a draft
for audition), 16-bit PCM WAV encoding and decoding, the acoustic
drum kit's contract and assembly, and `pnpm kvadrat render song.json
song.wav`, all tested headlessly with synthetic samples. The acoustic
sample binaries are committed separately from the code that reads
them; a checkout without them refuses an acoustic render by name.
The page plays the JSON example song live through an AudioWorklet
(ADR 0016 and 0017), verified in headless Chromium. The M3 arrange screen exists: the page is the timeline - sections, chord lane, ruler seek and bar loop, eight tracks with mute and solo, clip placement, move, trim, duplicate, delete, snap and zoom, undo and redo, autosave, and open, binary save, JSON and WAV export - checked in headless Chromium (verification W8), with no committed browser smoke test yet. The piano roll exists too: a chip clip opens from the arrangement on Canvas - draw, select, move, resize, duplicate, delete, quantize, snap, zoom, a velocity lane, computer-keyboard audition and step input, track preset selection over all 256 slots, a new clip added and placed from an empty project (factory presets in the first 64 slots), and a placed clip looped through the one transport (ADR 0019, verification W9 and W10). The drum step sequencer exists too: a pattern opens from the arrangement as twelve rows of real buttons - sixteenths or thirty-seconds, two bars a page, normal, accent, and ghost painted or erased by drag as one command a gesture, hits off the stated grid kept, marked, and listed rather than lost, the kit switched per project with the sampled kit refused by name where a sample did not arrive, the song's swing, a sound auditioned through the core's own hit, a new pattern added and placed from an empty project, and a placed pattern looped through the one transport (ADR 0020, verification W11 and W12). The preset browser and editor exist too: all 256 slots as real buttons - search, factory categories only while a slot holds a factory preset whole, custom and empty filings, stepped SVG envelopes over the domain's exact 1/60-second frames painted by drag as one command a gesture with a numeric route to the same frames, loop starts, waveform and base duty, arpeggio and vibrato, duplicate, rename, a referenced clear warned about, track assignment, and audition through the core's own chip voice alone (ADR 0021, verification W13 and W14). The loop machine exists too: a pure bar-quantized scheduler, a grid plan over the scenes' clips, an engine that lands launches, scenes, and edits on the exact boundary sample with performance mute as a ramped gain stage, the worklet in loop mode (ADR 0022 and 0023, verification A16 to A19), and the screen - eight tracks by scenes as real buttons, queued, armed, and playing stated in words, scene launch by button or digit, performance mute and solo never written to the project, a waiting edit stated while it waits, and scene editing as domain commands on the grid's other face - driven in headless Chromium (ADR 0024, verification W15 and W16). The two built-in demo songs exist too: original Kvadrat JSON in `demos/` - Soda Pop Heart (acoustic drums, 148 BPM, the first run) and Square Heart (electronic, 138 BPM), MIT like the code - picked from the toolbar, switching freely while untouched and asking before replacing edited or stored work, a load replacing the autosave at once (ADR 0025, verification W17 and W18). What does not exist yet is real-hardware listening: no demo, switch, or edit has been heard outside headless checks, so M3 is not done and M4 is not either.
M2 is not done until playback is listened to on real hardware
without dropouts.

Everything described below under "What it will be" is planned work, not
an existing feature. This README will be updated as each milestone is
actually verified in CI and in a real browser. Please do not rely on
Kvadrat for music production yet, and please do not file bug reports
against planned features.

## What it will be

The planned v1.0.0 is a usable static web page combining:

- **Arrange mode** — an 8-track arrangement timeline with section and
  chord lanes and reusable clips placed freely along the song: any
  position, trimmed at either end, duplicated to repeat, with snapping
  to bars and beats. Sections are markers, not containers, so dropping
  a part for a bar or bringing one in mid-section is one drag.
- **Edit mode** — a piano roll for chip tracks and a step sequencer for
  the drum track, plus a preset browser and envelope editor.
- **Loop mode** — a loop-machine performance view that launches the same
  clips and scenes, quantized to the bar. There is one project model,
  not a separate loop project.
- **A rhythm-machine drum track** — drums occupy one of the eight
  tracks. Two built-in kits, sampled acoustic (code and contract in the
  core, binaries committed separately) and synthesized electronic, with
  identical sound layouts so switching kits
  never changes the pattern.
- **Chip sound** — pulse waves with selectable duty, stepped triangle,
  LFSR noise, and 4-bit volume quantization, with 256 instrument preset
  slots of which 64 are built-in factory presets.
- **Mixer and effects** — volume, pan, mute, and solo per track; send
  delay and reverb; a master limiter.
- **Three formats** — a custom chunked binary project file
  (`.kvadrat`), a JSON format with a public JSON Schema, import, export,
  and validation, and WAV export rendered from the same DSP as playback.
- **AI composition as a first-class path** — JSON is not only an export.
  An AI agent (or a person) should be able to write a song as JSON,
  validate it with actionable error messages, fix it, and import it.
  JSON states an arrangement as section base clips with per-bar
  overrides, which import expands into ordinary placements; the binary
  project stays canonical and exact, and JSON export refuses what it
  cannot say rather than losing it silently.

No vocal or audio-recording track is planned. User-imported samples are
planned for v2.0.0, not v1.

The full planned scope, including what is explicitly out of v1.0.0, is in
[docs/specification.md](docs/specification.md) and
[docs/MILESTONES.md](docs/MILESTONES.md).

## Milestones

No dates are committed. A milestone is done when its acceptance criteria
pass in CI and in the real browser, not when its code merely exists.

| Milestone | Scope | Status |
| --- | --- | --- |
| M0 | Repository foundation: monorepo, tooling, CI, rules, static page | In progress |
| M1 | Domain model, binary and JSON formats, validator CLI | Implemented; done when CI is green |
| M2 | Sound engine: chip DSP, presets, drum kits, mixer, WAV export | In progress: pure DSP core, offline renderer, electronic kit, 64 presets, kit contract, and CLI render exist; sample binaries land separately, both demo songs play headless-verified (W18), real-hardware listening owed |
| M3 | Editing UI: Arrange and Edit modes, undo/redo, autosave | In progress: arrange, piano roll, drum step sequencer, and preset browser and editor exist, headless-checked (W8, W10, W12, W14) |
| M4 | Loop machine: quantized clip and scene launching | In progress: core and screen exist, headless-checked (A16 to A19, W15, W16); no switch listened to on real hardware yet |
| M5 | v1.0.0 release: demo songs, guides, static deployment, audit | Planned; the two demo songs landed ahead of it (ADR 0025) |
| v1.1 | Candidate: MIDI keyboard input and MIDI file import/export | Candidate |
| v2.0.0 | User-imported samples embedded in the project file | Planned |

See [docs/MILESTONES.md](docs/MILESTONES.md) for acceptance criteria.

## Repository layout

```text
apps/
  web/                 Next.js static-export web app (imperative shell)
packages/
  domain/              Pure domain model and commands
  audio-core/          Pure DSP and rendering
  project-format/      Binary and JSON formats, schema, validation
  cli/                 Command-line shell over the pure packages
demos/                 The two built-in demo songs, Kvadrat JSON, MIT
docs/
  specification.md     Planned product specification
  MILESTONES.md        Milestones and acceptance criteria
  verification/        Propositions by category, checks, and their honest limits
  cli.md               The validator and converter CLI
  factory-presets.md   The 64 factory presets, a draft for audition
  adr/                 Architecture decision records
.agents/skills/        Task skills for AI agents and contributors
AGENTS.md              Canonical contributor and AI-agent rules
```

The pure packages (`domain`, `audio-core`, `project-format`) must not
depend on React, Next.js, the DOM, or Node I/O. The web app and the CLI
are thin imperative shells around them. See
[AGENTS.md](AGENTS.md) and the [ADRs](docs/adr/README.md) for the
boundaries and the reasoning.

## Development

Use pnpm only. Do not use npm, yarn, bun, or `pnpm dlx`, and do not
bypass the supply-chain settings in `.npmrc` (exact versions and a
7-day minimum release age among them).

```sh
pnpm install   # install exact, lockfile-pinned dependencies
pnpm dev       # run the web app locally
pnpm kvadrat   # validate and convert project files (docs/cli.md)
pnpm verify    # typecheck, lint, tests, coverage, guards, and build
pnpm build     # produce the static build
```

`pnpm verify` must pass before a change is called done. `pnpm dev`
opens the arrange screen on the demo song Soda Pop Heart, or the
browser autosave where one stands; Square Heart is in the demo
picker.

## Contributing

Start with [AGENTS.md](AGENTS.md), which is canonical for humans and AI
agents alike, then [CONTRIBUTING.md](CONTRIBUTING.md). Task-specific
guidance lives in [.agents/skills/](.agents/skills/domain-feature-tdd/SKILL.md).
The repository is English-only, uses strict TDD, and keeps one pull
request to one verifiable change. Please discuss work that runs ahead of
the current milestone before implementing it.

## License

Code is licensed under the [MIT License](LICENSE), and so are the
two demo songs in [`demos/`](demos/README.md) - original songs,
AI-composed in Kvadrat JSON for this project, no existing song
copied or imitated; use them, remix them, sell the remix, under the
MIT terms. The acoustic drum
recordings in `packages/audio-core/assets/acoustic-kit/` are not MIT
and are not relicensed: they are CC0 1.0 Universal (CC0-1.0) source
recordings from Virtuosity Drums and the Versilian Community Sample
Library (VCSL), trimmed, balanced, and in one case pitch-shifted as
documented. CC0 requires no credit, including in music made with
Kvadrat; courtesy credits, pinned source commits, per-sample
provenance, processing, and checksums are in the
[kit manifest](packages/audio-core/assets/acoustic-kit/README.md).
Any future bundled third-party asset follows the same rule: CC0 in
principle, provenance and license recorded individually alongside
it. The project's own work, the demos included, carries the
project's MIT license instead of a second one.
