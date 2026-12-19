# Kvadrat — Milestones

Status: adopted plan, 2026-12-19. M1 is implemented: the domain model, the JSON import parser, JSON export, the binary project format, and the CLI exist and are tested, and no editing UI or sound engine exists yet. M1 is done when CI is green on it; it has no browser surface beyond the M0 landing page, so there is no M1 browser check to claim. No dates are committed yet; each milestone is done when its acceptance criteria pass in CI and in the real browser where it has one, not when its code merely exists.

## Product in one line

An 8-track hybrid DAW for 8-bit chiptune pop: arrangement timeline, reusable clips, a loop-machine performance view, and a rhythm-machine drum track, designed so that an AI agent can compose for it through a validated JSON format.

## v1.0.0 — Works as a static page

The v1.0.0 milestone is a usable static web page. It is built in the following increments, each independently verifiable.

### M0 — Repository foundation

- pnpm monorepo: pure domain, audio-core, and project-format packages; a Next.js static-export web app; a JSON exporter/validator CLI.
- TypeScript, DDD, functional core with fp-ts, strict TDD.
- AI-agent-driven development setup: `AGENTS.md` as the canonical rules, skills, ADRs, and specifications in the repository; tool-specific rule files are thin pointers to the canonical source.
- Contributor coding conventions delivered as AI rules and skills.
- GitHub Actions CI: typecheck, lint, tests, coverage, static build, English-only guard, and documentation-comment check. Actions pinned by full SHA.
- Acceptance: a trivial static page builds and deploys, and CI is green on a clean clone.

### M1 — Domain model and project formats

- Domain: song, tempo, time signature, key, swing, sections, chord progression, 8 tracks with roles, reusable clips, arrangement placements, loop scenes, 256 preset slots, mixer settings.
- Free clip placement is the canonical arrangement ([ADR 0011](adr/0011-free-clip-placement-canonical-arrangement.md)): a placement has a unique id, track, clip, absolute tick start, offset into the clip, and played length, with no looping inside a placement, no overlap on a track, and every placement inside the song. Sections are markers (name, bars, chord lane per beat) tiling the song; inserting or removing one does not shift placements in v1. Scenes assign a clip per track.
- Time is normalized to ticks (PPQ 480) internally and expressed in bars and beats in JSON. The domain allows any tick; snapping is a UI concern.
- Custom binary project format: magic number, version, little-endian chunks, CRC, unknown chunks skipped, strict parser returning errors as data. The binary is canonical and stores placements exactly. Specified in [binary-format.md](binary-format.md) and implemented as a pure encoder and decoder with a version 1 golden file; the CLI saves and opens one, and the format is not frozen by a release until v1.0.0.
- JSON as the AI composition language: public JSON Schema, import, export, and validation with actionable error messages. JSON keeps section base clips and per-bar overrides as an authoring shorthand; import expands them into placements exactly, and export folds placements back only when representable, refusing by default otherwise and losing data only on explicit request.
- CLI: `validate`, `json-to-binary`, `binary-to-json [--lossy]`, with documented exit codes ([cli.md](cli.md)). It ships an empty factory preset catalog until M2 defines the 64, so a JSON song defines every preset it names as a custom preset, and a song naming a factory preset, this repository's examples included, is refused by name.
- Acceptance: binary and JSON round-trip property tests pass; a hand-written JSON song validates, converts, and loads back identically. Stated against the evidence: the round-trip properties are B1 to B7 and J11 to J13 in [verification.md](verification.md), and the hand-written song is `packages/cli/fixtures/hand-written.json`, custom presets only, which the CLI tests validate, convert to binary, convert back, and find the same project and a stable text (C1 to C4). What that does not establish: a song naming factory presets, which cannot pass the CLI until M2, and anything in a browser, M1 having no browser surface. Done when CI is green on the whole of it.

### M2 — Sound engine

- Chip DSP as pure functions, played through an AudioWorklet: pulse with 12.5/25/50/75% duty, stepped triangle, LFSR noise, 4-bit volume quantization.
- 64 built-in factory presets in 256 editable slots. A preset defines waveform, volume/pitch/duty envelopes, arpeggio, and vibrato.
- Two built-in drum kits on one of the eight tracks, selectable per project: a sampled acoustic kit and a synthesized electronic kit, about 12 sounds each with the same sound layout, so switching kits never changes the pattern.
- Mixer: volume, pan, mute, solo. Send delay and reverb; master limiter.
- Offline WAV export from the same DSP, so the file matches what playback sounds like.
- Acceptance: the demo song plays in the browser without dropouts, and its WAV export is sample-consistent with the offline render tests.

### M3 — Editing UI

- Arrange mode: 8-track timeline, section lane, chord lane, free clip placement at any tick with bar and beat snapping in the UI, move, trim either end, duplicate to repeat, loop range. No base-clip or override editing; those exist only in JSON.
- Edit mode: piano roll for chip tracks; step sequencer for drums with accents, swing, and pattern switching for fills.
- Preset browser and editor with graphical envelope editing.
- Mouse editing plus computer-keyboard audition and step input.
- Undo/redo and browser autosave.
- Acceptance: a song can be written from an empty project, saved as binary, reloaded identically, and exported to JSON and WAV.

### M4 — Loop machine

- Loop mode: 8 tracks by scenes, clip launching quantized to the bar, scene launch, mute and solo.
- Loop mode shares the same clips as Arrange mode; there is one project model, not two.
- Acceptance: clips and scenes launch in time while playing, with no audible glitch on switch.

### M5 — v1.0.0 release

- One original built-in demo song that shows the intended technopop direction.
- Documentation: README, user guide, JSON composition guide for AI agents, binary format specification, ADRs.
- Static deployment, release notes, and a build-completion audit (versions current, docs consistent, dependency and code-scanning alerts clean).
- Acceptance: open the static page, hear the demo song, edit clips, launch loops, save and reload a binary project, import an AI-written JSON song, and export WAV. CI is green.

## Explicitly out of v1.0.0

- User-imported samples (v2.0.0).
- Vocal or audio-recording tracks (not planned at all).
- Automation lanes; expression comes from note velocity and preset envelopes.
- Real-time recording and capturing loop performance into the arrangement.
- Tempo and time-signature changes inside a song.
- Plug-ins, external MIDI output, collaboration, cloud storage.
- MIDI keyboard input and MIDI file import/export (candidate for v1.1).

## v1.1 — Candidate

- MIDI keyboard input and MIDI file import/export.
- Additional factory drum kits and presets, if the two v1 kits prove limiting.

## v2.0.0 — Imported samples

- User-imported drum samples, embedded in the binary project file so a project stays portable.
- Kit editor: assign samples to drum sounds, trim, gain, and pan.
- The JSON format gains sample references without breaking v1 projects; the binary format version is raised with a tested migration from v1. Samples go in new chunks under the compatibility rules of [binary-format.md](binary-format.md) section 8: a project whose kit references them states them critical and requires a v2 reader, so a v1 reader refuses it by name rather than playing a different song, and only sample data a project genuinely does not need may be optional.

## Later, uncommitted

- Electron desktop build. v1 keeps this possible by isolating file I/O and platform concerns behind ports, but ships no Electron code.
- AI composition tooling beyond the format itself, such as composition skills that write validated JSON.
