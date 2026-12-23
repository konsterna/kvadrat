# Kvadrat

![Kvadrat - compose 8-bit pop by hand, or as validated JSON. An illustration, not a screenshot: an 8-track song timeline whose chorus section appears twice.](docs/assets/social-preview.png)

An 8-track hybrid DAW for 8-bit chiptune pop in the browser, designed so
that AI agents can compose for it through a validated JSON format.

The name comes from the Russian word for a square, after the square wave
at the core of the sound. The Latin spelling, Kvadrat, is canonical.

> [!CAUTION]
> Until 1.0.0, the file formats carry **no compatibility guarantee**:
> a future 0.x release may refuse or change files written today, and
> the version number alone does not tell you whether it will (the
> release notes state it instead — see
> [docs/releasing.md](docs/releasing.md)). Treat Kvadrat as something
> to try out, not as the only home for a song you care about: keep a
> JSON export of it somewhere else.

Seven chip tracks and one drum track, one project, one static page,
four modes in hierarchy order: **Sounds, Clips, Sections, Song**
(ADR 0029, ADR 0030) - the sounds tracks own, clips with no sound of
their own, reusable section parts, and the song as a sequence of
instances with exceptions. No account, no
server, no upload. No vocal or audio-recording track, at any version.

## Preview

**Preview site: <https://kvadrat-5fo.pages.dev>**

This is a preview address, not the final home. **The URL will
change** when a custom domain or subdomain is put in place, so do not
treat it as a permanent link. Browser autosaves belong to an origin:
a song autosaved on this preview will not follow you to the final
address. Save `.kvadrat` files — and a JSON export — of anything you
care about.

## Status: 0.x, played on real hardware

**Releases start at v0.1.0 and increment through 0.x**
([docs/release-notes-v0.1.0.md](docs/release-notes-v0.1.0.md),
[docs/releasing.md](docs/releasing.md)); **v1.0.0 has not been released
and has no date**, and 0.x does not claim its acceptance. Releases are
immutable: a published tag and its assets cannot be changed, so a
defect is fixed in a new version. The screens, the sound engine, the
formats, the CLI, and two demo songs exist and are tested, and the page
has been driven in headless Chromium. Beyond headless checks, the
maintainer has confirmed playback in Chrome on a Mac, auditioned both
demo songs, made one complete song end to end, verified the preview in a real browser, and used the page on a real phone, where a tap defect was found, fixed, and the phone improvements deployed. Deployment
from CI to Cloudflare Pages works. That is the whole of the
real-hardware evidence, from one person on one Mac and one phone:
Safari, dropouts under load, latency, and a real MIDI device are still
unverified. A milestone here is done when its acceptance passes in CI
and in the real browser, not when its code exists, so M2 and M3 are
not claimed done on this evidence alone. M4, the loop machine, is
v2 work, the performance axis beside imported samples (ADR 0030):
its domain and audio code exist and are
tested, scenes stay reserved in the model and formats, and no Loop
mode ships in the v1 interface. The draft release notes
state the blockers in one place:
[docs/release-notes-v1.0.0.md](docs/release-notes-v1.0.0.md).

Save `.kvadrat` files of anything you care about, and keep a JSON or
WAV export beside one you cannot afford to lose. Both formats are
versioned in `x.y` form and evolve independently — the JSON format is
0.2 and the binary format is 0.1 — and before 1.0 neither carries a
compatibility guarantee between minors; the formats and the factory
presets may change during 0.x, every such change stated in the release
notes that makes it, with a tested migration or an explicit documented
rejection, never a silent break ([docs/releasing.md](docs/releasing.md)).
The CLI runs from a checkout only; there is no published package or
binary.

What exists, stated against its evidence:

- **The page.** Sounds, Clips (piano roll and drum step sequencer in a
  clip frame), Sections, and Song over one immutable project - mode
  selection at the far left, the song transport in Song only, each
  other level auditioning alone (ADR 0030) - with undo and
  redo, browser autosave, and open, binary save, exact or explicitly
  lossy JSON export, and WAV export. Each screen was driven in headless
  Chromium over the static export, and a committed smoke test
  (`pnpm smoke:browser`, ADR 0026, verification W19) drives the export
  over the DevTools protocol with Node built-ins only - the demo opening,
  the song sounding, an edit with undo and redo, an instance's
  exceptions, a part open, the autosave over a reload, no page error
  (its loop-machine path retired with the mode, ADR 0030). It runs
  after a build, not inside `pnpm verify`, and CI repeats it on every pull request. Headless is
  headless either way.
- **The sound engine.** Pure chip DSP in the adopted middle character
  (pulse with selectable duty, stepped triangle, LFSR noise, 4-bit volume
  quantization, ADR 0015), a synthesized electronic drum kit, the sampled
  acoustic kit's contract and assembly, 64 factory presets, mixer, send
  delay and reverb, and a master limiter. One block kernel serves
  playback and offline render, sample-exact at any block size, driven live
  by an AudioWorklet with no `SharedArrayBuffer` (ADR 0016, ADR 0017). The
  loop engine also exists in the core, landing launches, scenes, and
  edits on the exact bar boundary sample in tests (ADR 0022 to 0024),
  deferred to v2 and not in the interface (ADR 0030). The acoustic sample binaries are
  committed by the maintainer separately from the code that reads them; a
  checkout without them cannot build the page and refuses an acoustic
  render by name; an asset-presence test reads the real samples against
  their manifest hashes and the contract (verification A20).
- **The formats and the CLI.** The domain model, the JSON import parser,
  JSON export, and the chunked binary project format as tested pure
  packages, and `pnpm kvadrat` over them: `validate`, `json-to-binary`,
  `binary-to-json [--lossy]`, and `render` to stereo 16-bit PCM WAV at a
  fixed 48000 hertz, shipping the 64 factory presets as its catalog.
- **Two demo songs**, original Kvadrat JSON in [`demos/`](demos/README.md),
  MIT like the code: Soda Pop Heart (acoustic drums, 148 BPM, C major,
  the first run) and Square Heart (electronic, 138 BPM, D major), 60 bars
  each, their five scenes kept as reserved data (ADR 0030), picked from
  the File menu and asking before
  replacing edited or stored work (ADR 0025).

The **Song** and **Mixer** panels state the song itself - title,
author, comment, tempo (also in Song's transport), meter, key, the parts
and their chord bars as presses into a picker, track names, roles,
volume, pan, sends, and the send delay and reverb - clips duplicate,
rename, and delete in their library, **Open** asks before replacing
edited or stored work, and **Credits** names the licenses and sample
sources. Sections are reusable parts sequenced into the song
(ADR 0028), edited as parts in **Sections** and as appearances with
exceptions in **Song**, whose expanded timeline displays only
(ADR 0029, ADR 0030); a meter change under music written to the old bar line is
refused whole. WAV
export blocks the page while it renders. A subpath deployment does not
work as the export stands. [docs/user-guide.md](docs/user-guide.md) states
the limits whole.

## Quick start

Node 26.15.1 (`.nvmrc`; `engines` also allows the stated 24 line) and
pnpm 12. pnpm only - do not use npm, yarn, bun, or `pnpm dlx`, and do not
bypass the supply-chain settings in `.npmrc` (a stated registry, exact
versions, and a 3-day minimum release age among them).

```sh
pnpm install        # exact, lockfile-pinned dependencies
pnpm dev            # the web app locally, on localhost
pnpm kvadrat --help # validate, convert, and render headlessly
pnpm verify         # typecheck, lint, tests, coverage, guards, build
pnpm build          # the static export, in apps/web/out
pnpm smoke:browser  # after a build: the export in headless Chromium
```

`pnpm dev` opens the Song mode on Soda Pop Heart, or on the browser
autosave where one stands; Square Heart is in the demo picker. Press
**Play**, or the space bar.

Playback needs a **secure context**: HTTPS, or `http://localhost`.
`AudioWorklet` does not exist outside one, so a `file://` page or plain
HTTP at a LAN address loads and edits and refuses playback in words.
Building the page needs the acoustic samples and the demos in place; the
prepare step fails by name without them. See
[docs/deployment.md](docs/deployment.md).

Composing headlessly, which is a first-class path and not an export:

```sh
pnpm kvadrat validate demos/soda-pop-heart.json
pnpm kvadrat render demos/square-heart.json square-heart.wav
pnpm kvadrat json-to-binary song.json song.kvadrat
```

## Features

- **Sections and Song** — a chorus defined once as a part (chords
  picked per beat, clips placed at any tick inside it, moved, trimmed
  at either end, its usage stated, the part looped alone), sequenced
  in Song with labels, badges, per-bar overrides, and dropped tracks,
  never copied (ADR 0028, ADR 0029). The expanded song timeline is a
  display reading: seek, bar loop, mute and solo, provenance badges,
  a double-click into the part. Blocks do not drag there.
- **Clips** — the library whole, and one clip's editor stating a
  temporary sound, not saved - one source, a track, a preset, or a
  kit, chosen in the frame's dialog - because a clip holds no
  sound; the clip loops alone, placed or not.
- **Piano roll** — one note clip on Canvas: draw and select, marquee,
  move, resize, duplicate, delete, quantize, a velocity lane,
  computer-keyboard audition by physical key position, and step input.
- **Drum step sequencer** — twelve sounds as real buttons, sixteenths or
  thirty-seconds, normal, accent, and ghost painted by drag, the song's
  swing, and hits off the stated grid kept and listed rather than lost.
- **Sounds** — 256 editable slots where sounds are made, 64 factory
  presets among them, a synth panel of modules - oscillator drawn at
  its duty, stepped envelopes against their axes over the exact
  1/60-second frames the project stores, arpeggio and vibrato on
  sliders at the domain's bounds - duplicate and save-as, and a
  two-octave keyboard, on screen and on the computer keyboard,
  auditioning the core's own chip voice alone (ADR 0033). It assigns
  nothing: SONG over SECTION over CLIP, and SONG over TRACK over SOUND,
  so a track's sound is chosen on its header in Song — a slot searched
  and auditioned, the sounds in use grouped first with their tracks,
  or the project's one drum kit (ADR 0031). Enabling a
  loop range brings a playhead outside it to its start.
- **Basic editing everywhere** — a right-click stands the surface's own
  menu, fields keeping the browser's; one typed clipboard for notes,
  drum hits, clips, blocks, instances, and parts, cut, copy, and paste
  one undo step each and refused whole where a fragment does not fit; a
  clip dragged onto a part's tracks, the sequence reordered by its
  chips, and the playhead dragged in the ruler to scrub while the ruler
  beside it still loops bars (ADR 0032).
- **One control language** — selection (one of many) is a connected
  segmented control with the standing choice filled; a toggle (an
  independent on/off) is a standalone button with a lit LED; a plain
  action is neither (ADR 0030).
- **Two drum kits, one layout** — sampled acoustic (CC0 recordings,
  provenance per sample) and synthesized electronic, identical sound
  layouts, so switching kits never changes the pattern.
- **Mixer and effects in the engine** — volume, pan, mute, solo, and sends
  per track; send delay and reverb; a stereo-linked master limiter. The
  Mixer panel states them all; swing stands with the drums, the
  project kit on the drum track in Song.
- **Three formats** — a custom chunked binary project (`.kvadrat`),
  canonical and exact; JSON with a public JSON Schema, import, export, and
  validation; and WAV rendered from the same DSP as playback.
- **AI composition** — an agent, or a person, writes a song as JSON,
  validates it with actionable error messages naming the path, the
  difference, and the fix, corrects it, renders a WAV, and imports it.
  JSON defines each part once (base clips and per-bar overrides as
  shorthand inside it) and sequences the parts by name; export refuses what JSON
  cannot say rather than losing it silently, and lossy export is an
  explicit choice that reports every change.
- **A phone window, installable and offline** — playback, browsing, and
  basic edits in a small layout, not parity: layout by width, density
  and operations by the pointer the platform reports and never a
  user-agent string, track headers above a small timeline, bottom
  sheets, long press, pinch zoom, and a tap answered on its release
  (ADR 0036, 0039 to 0042). A manifest and a service worker cache one
  release whole, samples beside it, and an update is offered, never
  taken unasked (ADR 0037). Used on one real phone, where a tap defect
  was found and fixed; an installed window and Safari are unverified.
- **Held notes and a MIDI keyboard** — held voices in the worklet and
  Web MIDI step input, plain, split, or compressed, absence stated
  (ADR 0034, 0035). No real MIDI device tested yet.

Out of v1.0.0 by decision: the loop machine and any scene editor
(code and format data kept, deferred to v2, ADR 0030; reserved scenes
can be cleared from the page, so a clip only a scene used can then be
deleted),
user-imported samples (v2.0.0), automation
lanes, real-time recording, capturing a loop performance, tempo and meter
changes inside a song, plug-ins, external MIDI output, collaboration,
cloud storage, and MIDI files (a v1.1 candidate). A MIDI keyboard
plays held notes and writes step input - split so the low register
states the duration, the middle the velocity, the high the pitch
(ADR 0035; no real device tested yet, and Safari has no Web MIDI).
The full scope is in [docs/specification.md](docs/specification.md) and
[docs/MILESTONES.md](docs/MILESTONES.md).

## Documentation

| Document | What it is |
| --- | --- |
| [docs/tutorial.md](docs/tutorial.md) | Twinkle Twinkle Little Star from zero: sound, clips, parts, song, WAV |
| [docs/user-guide.md](docs/user-guide.md) | Using the page: every screen, files, autosave, shortcuts, known limits |
| [docs/ui-design.md](docs/ui-design.md) | The interface whole: hierarchies, modes, size and hand, controls, sheets, gestures, accessibility |
| [docs/ai-composition-guide.md](docs/ai-composition-guide.md) | Writing a song as JSON in one pass, for an AI agent or a person, with validated examples |
| [docs/json-format.md](docs/json-format.md) | The JSON composition format, exactly |
| [docs/binary-format.md](docs/binary-format.md) | The `.kvadrat` binary project format |
| [docs/cli.md](docs/cli.md) | `validate`, convert, and `render`, with exit codes |
| [docs/factory-presets.md](docs/factory-presets.md) | The 64 factory presets, heard in use, may move in 0.x |
| [docs/specification.md](docs/specification.md) | Product specification and planned scope |
| [docs/MILESTONES.md](docs/MILESTONES.md) | Milestones, acceptance criteria, and what is not met |
| [docs/future.md](docs/future.md) | Future direction after v1: making songs faster, uncommitted |
| [docs/deployment.md](docs/deployment.md) | Static deployment, HTTPS, headers, and the subpath problem |
| [docs/release-notes-v0.1.0.md](docs/release-notes-v0.1.0.md) | v0.1.0 release notes: what 0.x means, evidence, known limits |
| [docs/release-notes-v0.2.0.md](docs/release-notes-v0.2.0.md) | v0.2.0 release notes: song-making generation, format versions, evidence, known limits |
| [docs/releasing.md](docs/releasing.md) | Versioning, immutable releases, and the release checklist |
| [docs/release-notes-v1.0.0.md](docs/release-notes-v1.0.0.md) | Draft v1.0.0 notes, unreleased, blockers first |
| [docs/verification/](docs/verification/README.md) | What is claimed, how it is checked, and what none of it establishes |
| [docs/adr/](docs/adr/README.md) | Architecture decision records |
| [demos/](demos/README.md) | The two demo songs, provenance, and license |
| [NOTICE.md](NOTICE.md) | Third-party notices: bundled libraries and sampled recordings |
| [AGENTS.md](AGENTS.md) | Canonical iron rules and index: read what, when |
| [docs/conventions.md](docs/conventions.md) | Architecture and coding conventions in detail |
| [docs/testing.md](docs/testing.md) | Testing rules and the proposition stance |

## Milestones

No dates are committed. A milestone is done when its acceptance criteria
pass in CI and in the real browser, not when its code merely exists.

| Milestone | Scope | Status |
| --- | --- | --- |
| M0 | Repository foundation: monorepo, tooling, CI, rules, static page | Done |
| M1 | Domain model, binary and JSON formats, validator CLI | Implemented; done when CI is green |
| M2 | Sound engine: chip DSP, presets, drum kits, mixer, WAV export | In progress: core, worklet, kits, presets, render, and both demos exist and are headless-checked; dropouts under load, latency, and Safari unverified |
| M3 | Editing UI: the four modes, undo/redo, autosave | In progress: Sounds, Clips, Sections, and Song exist, headless-checked, with a committed smoke test CI repeats; one song made end to end by the maintainer |
| M4 | Loop machine: quantized clip and scene launching | v2, the performance axis (ADR 0030): domain and audio code exist and are tested, scenes reserved in the formats, not shipped in the v1 interface, acceptance not claimed |
| M5 | v1.0.0 release: demo songs, guides, static deployment, audit | In progress, with 0.x released first (v0.1.0): demos, guides, CI deployment, and a maintainer-verified preview exist; final domain, audit, and v1.0.0 acceptance owed |
| v1.1 | Candidate: MIDI file import/export (MIDI keyboard input landed in v1, ADR 0035) | Candidate |
| v2.0.0 | User-imported samples embedded in the project file, and the performance axis (Loop, compose versus perform) | Planned |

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
docs/                  Guides, formats, specification, verification, ADRs
scripts/               Build preparation, English guard, browser smoke test
.agents/skills/        Task skills for AI agents and contributors
AGENTS.md              Canonical contributor and AI-agent rules
```

The pure packages (`domain`, `audio-core`, `project-format`) must not
depend on React, Next.js, the DOM, or Node I/O. The web app and the CLI
are thin imperative shells around them. See [AGENTS.md](AGENTS.md) and the
[ADRs](docs/adr/README.md) for the boundaries and the reasoning.

## Development

`pnpm verify` must pass before a change is called done. It is typecheck,
lint, tests with coverage, the English-only guard, and the static build.
`pnpm smoke:browser` stands beside it rather than inside it, because it
needs a build and an installed Chromium. American English only, strict
TDD with a verified RED, one pull request to one verifiable change, and no
claim a check does not establish - [AGENTS.md](AGENTS.md) is canonical for
humans and AI agents alike.

## Contributing

Start with [AGENTS.md](AGENTS.md), then [CONTRIBUTING.md](CONTRIBUTING.md).
Task-specific guidance lives in [.agents/skills/](.agents/skills/domain-feature-tdd/SKILL.md).
Please discuss work that runs ahead of the current milestone before
implementing it, and please do not file bug reports against planned
features - [docs/MILESTONES.md](docs/MILESTONES.md) says what is planned,
what exists, and what is not verified.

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
