# Kvadrat

An 8-track hybrid DAW for 8-bit chiptune pop in the browser, designed so
that AI agents can compose for it through a validated JSON format.

The name comes from the Russian word for a square, after the square wave
at the core of the sound. The Latin spelling, Kvadrat, is canonical.

## Status: pre-release, M1 implemented

There is no sequencer yet.

Kvadrat is currently at **M1, the domain model and project formats,
implemented and done when CI is green on it**, on the M0
repository foundation of a pnpm monorepo, strict TypeScript and test
tooling, CI, contributor and AI-agent rules, specifications, and
architecture decision records, plus a minimal static landing page. It
does not yet make sound or edit songs. The domain model, the JSON import
parser, JSON export, and the binary project format exist as tested pure
packages — a song in the composition format validates and expands into
the domain model, a project encodes to `.kvadrat` bytes and back
exactly, and JSON export folds a representable project back to the
composition format or refuses it by name — and the CLI runs all of it
headlessly (`pnpm kvadrat --help`, [docs/cli.md](docs/cli.md)). Until the
M2 factory presets exist, a JSON song must define the presets it names
as custom presets. There is no editing UI yet, so a song the CLI
converts cannot be heard in Kvadrat.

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
  tracks. Two built-in kits are planned, sampled acoustic and
  synthesized electronic, with identical sound layouts so switching kits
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
| M2 | Sound engine: chip DSP, presets, drum kits, mixer, WAV export | Planned |
| M3 | Editing UI: Arrange and Edit modes, undo/redo, autosave | Planned |
| M4 | Loop machine: quantized clip and scene launching | Planned |
| M5 | v1.0.0 release: demo song, guides, static deployment, audit | Planned |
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
docs/
  specification.md     Planned product specification
  MILESTONES.md        Milestones and acceptance criteria
  verification.md      Propositions, checks, and their honest limits
  cli.md               The validator and converter CLI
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

`pnpm verify` must pass before a change is called done. So far the web
app is only a minimal landing page, so `pnpm dev` and `pnpm build`
demonstrate the foundation, not a sequencer.

## Contributing

Start with [AGENTS.md](AGENTS.md), which is canonical for humans and AI
agents alike, then [CONTRIBUTING.md](CONTRIBUTING.md). Task-specific
guidance lives in [.agents/skills/](.agents/skills/domain-feature-tdd/SKILL.md).
The repository is English-only, uses strict TDD, and keeps one pull
request to one verifiable change. Please discuss work that runs ahead of
the current milestone before implementing it.

## License

Code is licensed under the [MIT License](LICENSE). Bundled assets are
CC0 in principle; where an asset is bundled, its provenance and license
are recorded individually alongside it.
