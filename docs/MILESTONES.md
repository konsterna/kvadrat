# Kvadrat — Milestones

Status: adopted plan, 2026-12-19. M1 is implemented: the domain model, the JSON import parser, JSON export, the binary project format, and the CLI exist and are tested. M2 is in progress: the pure DSP core, the offline renderer, the synthesized electronic drum kit, the 64 factory presets, WAV encoding and decoding, the acoustic kit's contract and assembly, and the CLI render command exist and are tested headlessly with synthetic samples; the acoustic sample binaries are committed with provenance per asset and read by the asset-presence test (verification A20: exactly the twelve files, the manifest's SHA-256 each, the contract whole), the AudioWorklet shell plays the example song on the page, headless-verified (ADR 0017, A14), and the M3 arrange screen exists and was driven in headless Chromium (W8) - timeline, lanes, placement editing, undo and redo, autosave, files - the piano roll exists and was driven in headless Chromium (W10), and the drum step sequencer exists and was driven in headless Chromium (W12), the preset browser and editor exist and were driven in headless Chromium (W14), the loop machine's core exists and its screen was built and headless-checked, then taken out of the v1 interface (ADR 0022 to 0024, ADR 0030: four modes, scenes reserved, M4 deferred to v2) and the two built-in demo songs exist ahead of M5 (original JSON in `demos/`, Soda Pop Heart the first run and Square Heart beside it, ADR 0025, W17 and W18, headless-checked) while the maintainer has confirmed playback in Chrome on a Mac, auditioned both demos, made one complete song end to end, verified a preview deployment (<https://kvadrat-5fo.pages.dev>, a preview address whose URL will change when a custom domain or subdomain is put in place) in a real browser, and used the page on a real phone, where a tap defect was found, fixed, and the phone improvements deployed; deployment from CI works, its production approval gate intentionally off during the preview. Releases start at v0.1.0 and increment through 0.x, immutable once published ([releasing.md](releasing.md)), which claims none of the acceptance below: Safari, dropouts under load, latency, and a real MIDI device are still unverified, so neither M2 nor M3 is claimed done on that evidence alone, and M4 is deferred to v2 rather than done or claimed. M1 is done when CI is green on it; it has no browser surface beyond the M0 landing page, so there is no M1 browser check to claim. No dates are committed yet; each milestone is done when its acceptance criteria pass in CI and in the real browser where it has one, not when its code merely exists.

## Product in one line

An 8-track hybrid DAW for 8-bit chiptune pop: four modes in hierarchy order (Sounds, Clips, Sections, Song), reusable clips and section parts, and a rhythm-machine drum track, designed so that an AI agent can compose for it through a validated JSON format.

## v1.0.0 — Works as a static page

The v1.0.0 milestone is a usable static web page, and its goal is one
thing whole: **one complete song can be properly made end to end with
the four composition modes alone** - Sounds, Clips, Sections, Song -
from an empty project or an AI-written JSON song to a saved binary
project and exported JSON and WAV, with no performance surface needed
or promised (ADR 0030; performance is v2). It is built in the
following increments, each independently verifiable.

### M0 — Repository foundation

- pnpm monorepo: pure domain, audio-core, and project-format packages; a Next.js static-export web app; a JSON exporter/validator CLI.
- TypeScript, DDD, functional core with fp-ts, strict TDD.
- AI-agent-driven development setup: `AGENTS.md` as the canonical rules, skills, ADRs, and specifications in the repository; tool-specific rule files are thin pointers to the canonical source.
- Contributor coding conventions delivered as AI rules and skills.
- GitHub Actions CI: typecheck, lint, tests, coverage, static build, English-only guard, and documentation-comment check. Actions pinned by full SHA.
- Acceptance: a trivial static page builds and deploys, and CI is green on a clean clone.

### M1 — Domain model and project formats

- Domain: song, tempo, time signature, key, swing, sections, chord progression, 8 tracks with roles, reusable clips, arrangement placements, loop scenes, 256 preset slots, mixer settings.
- Sections are reusable parts and the song is a sequence of instances ([ADR 0028](adr/0028-sections-are-reusable-parts.md), superseding ADR 0011 before the format froze): placements at relative ticks closed inside a part, per-appearance overrides and silenced tracks, no real copies, the absolute timeline derived. Scenes assign a clip per track and stay reserved performance data: kept in the model and both formats, round-tripped, with no v1 interface (ADR 0030). The parts and sequence modes interface is the slice after the model.
- Time is normalized to ticks (PPQ 480) internally and expressed in bars and beats in JSON. The domain allows any tick; snapping is a UI concern.
- Custom binary project format: magic number, version, little-endian chunks, CRC, unknown chunks skipped, strict parser returning errors as data. The binary is canonical and stores placements exactly. Specified in [binary-format.md](binary-format.md) and implemented as a pure encoder and decoder; the format is versioned as a semver pair (binary 0.1, JSON 0.2, independent - ADR 0049) and the integer version 1 golden file is kept as the legacy refusal evidence. The CLI saves and opens one, and the format is not frozen until v1.0.0: it may change during 0.x, every change stated in that release's notes with a tested migration or an explicit documented rejection ([releasing.md](releasing.md)).
- JSON as the AI composition language: public JSON Schema, import, export, and validation with actionable error messages. JSON keeps section base clips and per-bar overrides as an authoring shorthand; import expands them into placements exactly, and export folds placements back only when representable, refusing by default otherwise and losing data only on explicit request.
- CLI: `validate`, `json-to-binary`, `binary-to-json [--lossy]`, with documented exit codes ([cli.md](cli.md)). It shipped an empty factory preset catalog until the M2 first slice defined the 64; it now ships that catalog, so a JSON song may name a factory preset, this repository's examples included, or define custom presets, and a name that is neither is refused by name.
- Acceptance: binary and JSON round-trip property tests pass; a hand-written JSON song validates, converts, and loads back identically. Stated against the evidence: the round-trip properties are B1 to B7 and J11 to J13 in [verification/binary.md](verification/binary.md) and [verification/json.md](verification/json.md), and the hand-written song is `packages/cli/fixtures/hand-written.json`, custom presets only, which the CLI tests validate, convert to binary, convert back, and find the same project and a stable text (C1 to C4). A song naming factory presets could not pass the CLI in M1; the M2 first slice closed that (verification C4: the shipped catalog is the 64 and every repository example validates). What none of it establishes: anything in a browser, M1 having no browser surface. Done when CI is green on the whole of it.

### M2 — Sound engine

In progress. The pure core, the kit contract, and the CLI render
surface exist and are tested headlessly
(verification A1 to A13, C4, and C5, the ADR 0016 block engine
included), the worklet shell plays on the page (ADR 0017, A14), and
the two demo songs it now opens on exist (ADR 0025, W17 and W18);
the maintainer has confirmed playback in Chrome on a Mac and
auditioned both demos; dropouts under load, latency, and Safari
are still unverified, and acceptance has not been met or claimed.

- Chip DSP as pure functions: pulse with 12.5/25/50/75% duty, stepped triangle, LFSR noise, 4-bit volume quantization, in the adopted middle character (ADR 0015), with character as typed render data and one default. **Done in the pure core, and played through an AudioWorklet** — live blocks ([ADR 0016](adr/0016-audioworklet-block-engine.md): one block kernel for playback and export, sample-exact at any block size, no `SharedArrayBuffer`, edits at a block boundary) and the shell around them ([ADR 0017](adr/0017-audioworklet-shell-and-esbuild-prebundle.md)), verified in headless Chromium (A14) and since heard in Chrome on the maintainer's Mac, with dropouts under load and latency still unchecked.
- 64 built-in factory presets in 256 editable slots ([factory-presets.md](factory-presets.md)), heard in use (both demos auditioned, one complete song made end to end) with no systematic tuning pass over all 64: names and slot order meant to last, numbers free to move during 0.x, any change stated in the release notes that makes it. The CLI ships them as its catalog. A preset defines waveform, volume/pitch/duty envelopes, arpeggio, and vibrato. Open: the version 1 preset has no noise-mode field, so long or short LFSR mode is render-wide character for now; a per-preset mode is a format decision, not a field quietly added.
- Two built-in drum kits on one of the eight tracks, selectable per project, 12 sounds each with the same sound layout, so switching kits never changes the pattern. **The synthesized electronic kit exists, and so does the sampled acoustic kit's code**: twelve asset names in `packages/audio-core/assets/acoustic-kit`, a strict contract (stereo 16-bit PCM at 48000 hertz, audible), a pure WAV decoder and assembly, and shells that read the files. The binaries are committed, provenance recorded per asset with them, and the asset-presence test owed with them exists (verification A20: exactly the twelve files, the manifest's SHA-256 each, the contract whole), so CI reads the real samples and a missing or replaced one fails the suite; the rest of the suite stays synthetic on purpose, and a checkout without them still refuses an acoustic render by name rather than playing a different kit quietly.
- Mixer: volume, pan, mute, solo. Send delay and reverb; master limiter. Done in the offline renderer.
- Offline WAV export from the same DSP: the pure core renders a project and encodes 16-bit PCM WAV, sample-consistent in tests, and `kvadrat render` exposes it headlessly at a fixed 48000 hertz with no options yet. The page exposes it too (a synchronous render, stated on the screen); it is the same engine playback runs, sample-exact in tests (A10), and the browser plays that engine live (A14). The page's WAV download was not itself driven in the W8 browser check.
- Acceptance: the demo song plays in the browser without dropouts, and its WAV export is sample-consistent with the offline render tests. **Not met**: both demo songs now exist and played non-silently over their opening bars in headless Chromium (W18, after the example song in A14), and WAV export is the same kernel playback runs, sample-exact in tests (A10) - and the maintainer has confirmed playback in Chrome on a Mac and auditioned both demos - but that is one person on one machine, and dropouts under load, latency, and Safari are unchecked, so this acceptance is not claimed on it alone.

### M3 — Editing UI

In progress. The arrange slice exists: the timeline with section and
chord lanes, ruler seek and bar loop, free placement with bar, beat,
or no snapping, move, trim either end, duplicate (button, keyboard,
option drag), delete, a clip palette, mute and solo as project data,
undo and redo, browser autosave (ADR 0018), and open, binary save,
exact or explicitly lossy JSON export, and WAV export, checked once
in headless Chromium over the static export (verification W1 to W8),
with no committed browser smoke test yet. The piano roll slice
exists beside it: a chip clip on Canvas with draw and select tools,
move, resize, duplicate, delete, quantize, snap without triplets,
zoom, a velocity lane, computer-keyboard audition (a rendered
buffer, ADR 0019) and step input, track preset selection over all
256 slots, a new clip added and placed from an empty project whose
first 64 slots carry the factory presets, and a placed clip looped
through the one transport with the prior loop restored on close,
checked once in headless Chromium (W9, W10). The drum slice
exists beside them: a pattern as twelve rows of DOM buttons,
sixteenths or thirty-seconds two bars a page, normal, accent, and
ghost painted or erased by drag as one command a gesture, off-grid,
custom, and stacked hits kept and stated (ADR 0020), pattern
switching by clip, the kit switched per project then (temporary in
the editor now, ADR 0031 addendum) with the sampled
kit refused by name, the song's swing, audition through the core's
own hit, a new pattern added and placed from an empty project, and
a placed pattern looped through the one transport, checked once in
headless Chromium (W11, W12). The preset slice exists beside them:
all 256 slots searched and filed, a category only while a slot
holds a factory preset whole, stepped SVG envelopes over the exact
frames painted as one command a gesture with a numeric route to the
same frames, waveform, duty, arpeggio, and vibrato, duplicate,
rename, a referenced clear warned about, and
audition alone (ADR 0021; assignment moved to the track header in
Song, ADR 0031), checked once in headless Chromium (W13,
W14). A committed browser smoke test now repeats headless checks in
CI, and the maintainer has made one complete song end to end and
verified the preview deployment in a real browser. Acceptance is
still not claimed whole: Safari, dropouts under load, latency, and a
real MIDI device are unverified.

- Sections and Song: reusable parts on relative timelines (per-beat chords, free clip placement at any tick inside a part with bar and beat snapping in the UI, move, trim either end, duplicate, part loop), sequenced as instances with labels, dropped tracks, and per-bar overrides over a display-only expanded timeline with ruler seek and bar loop (ADR 0028, ADR 0029). Base clips are JSON shorthand inside a part, never domain or UI data.
- Clips: the library, piano roll for notes and step sequencer for drums in a frame stating a temporary unsaved sound, the clip looped alone placed or not; accents and swing with the drums.
- Sounds: preset browser and editor with graphical envelope editing and save-as, making sounds alone; a track's sound is chosen on its header in Song, and enabling a loop range enters it (ADR 0031, verification W30 to W32; the pattern editor's kit is temporary, and the dialog groups the sounds in use first).
- Four modes only, mode selection at the far left, the song transport
  (play, stop, position, BPM) in Song only and leaving Song stopping
  song playback, each other level auditioning alone; selection as a
  segmented control, toggles as LED buttons (ADR 0030, verification
  W27 to W29).
- Mouse editing plus computer-keyboard audition and step input.
- Undo/redo and browser autosave.
- Acceptance: a song can be written from an empty project, saved as binary, reloaded identically, and exported to JSON and WAV.

### M4 — Loop machine (v2)

Deferred to v2 by [ADR 0030](adr/0030-four-modes-transport-ownership-selection-vs-toggle.md),
and stated here whole so the deferral is a decision, not a quiet
drop. The code exists and is tested: a pure bar-quantized scheduler,
a grid plan over the scenes' clips, launches, scenes, and edits
landing on the exact bar boundary sample at any block size,
performance mute and solo as a ramped gain stage, and the worklet
core in loop mode (ADR 0022 and 0023, verification A16 to A19). A
screen was built and driven once in headless Chromium (ADR 0024,
W15 and W16), and its screen code has since been removed, git
history preserving it (ADR 0030, addendum 2026-12-21). None of it
ships in the v1 interface: v1 has four
modes, Sounds, Clips, Sections, and Song, because Loop is not
parallel to Song in that hierarchy at all: Sounds to Song is
composition, writing a fixed song level by level, and Loop is
improvised performance, a separate axis. Standing it fifth claimed
the two axes were one stack, which is why its role was unclear in
use, and a part looped alone in Sections covers checking a
combination, the composition question it was being reached for. Scenes stay in the project model and in binary and
JSON as reserved data - the demos keep theirs, files round-trip
unchanged - so a later performance view is an interface, not a
format break. Acceptance is not claimed and cannot be: there is no v1 surface to
listen through, whatever the composition modes have established on
real hardware.

- Scope, in v2: 8 tracks by scenes, clip launching quantized
  to the bar, scene launch, mute and solo, over the same clips and
  the one project model.
- Acceptance, in v2: clips and scenes launch in time while playing,
  with no audible glitch on switch, heard on real hardware. It
  returns as a separate axis - compose versus perform - never
  appended to the hierarchy tabs as a fifth mode (ADR 0030), and it
  joins v2.0.0 beside user-imported samples below, not instead of
  them.

### M5 — v1.0.0 release

- Two original built-in demo songs that show the intended technopop direction, one per drum kit. **Done ahead of M5**: Soda Pop Heart (acoustic, 148 BPM, the first run) and Square Heart (electronic, 138 BPM), ordinary Kvadrat JSON in `demos/` with provenance and an MIT license beside them, a toolbar picker that asks before replacing edited or stored work (ADR 0025, verification W17 and W18). Both demos have since been auditioned by the maintainer in Chrome on a Mac; dropouts under load, latency, and Safari remain M2's open evidence.
- Documentation: README, user guide, JSON composition guide for AI agents, binary format specification, ADRs.
- Static deployment, release notes, and a build-completion audit (versions current, docs consistent, dependency and code-scanning alerts clean). A preview deployment stands at <https://kvadrat-5fo.pages.dev>, verified by the maintainer in a real browser and on a real phone; deployment from CI to Cloudflare Pages works (not a Git-connected host build), its production approval gate intentionally off during the preview and to be enabled before the page is called production ([deployment.md](deployment.md)). The URL will change when a custom domain or subdomain is put in place. 0.x ships first, from v0.1.0, immutable ([releasing.md](releasing.md)); M5 acceptance below is v1.0.0's and is not claimed by any 0.x release.
- Acceptance: one complete song made properly end to end with the four composition modes alone (ADR 0030) - open the static page, hear the demo song, set sounds, write clips, build parts, sequence the song with its exceptions, save and reload a binary project identically, import an AI-written JSON song, and export JSON and WAV. CI is green. Launching loops is not in it: performance is v2, beside imported samples.

## Explicitly out of v1.0.0

- User-imported samples (v2.0.0).
- Vocal or audio-recording tracks (not planned at all).
- Automation lanes; expression comes from note velocity and preset envelopes.
- The loop machine and any scene interface (M4, deferred to v2, ADR 0030; scenes reserved in the model and formats).
- Real-time recording and capturing loop performance into the arrangement.
- Tempo and time-signature changes inside a song.
- Plug-ins, external MIDI output, collaboration, cloud storage.
- MIDI file import/export (candidate for v1.1). MIDI keyboard input
  landed in v1 (ADR 0035), no real device tested yet.

## v1.1 — Candidate

- MIDI file import/export. (MIDI keyboard input landed in v1, ADR 0035.)
- Additional factory drum kits and presets, if the two v1 kits prove limiting.

## v2.0.0 — Imported samples and the performance axis

Two things, neither displacing the other: user-imported samples, as
decided first, and the performance axis (M4 above, ADR 0030) - Loop,
improvised launching of clips and scenes, framed as compose versus
perform and never as a fifth hierarchy tab. Its domain and audio code
and the reserved scenes already stand; v2 owes it an interface on its
own axis, a scene editor, and acceptance heard on real hardware.

- User-imported drum samples, embedded in the binary project file so a project stays portable.
- Kit editor: assign samples to drum sounds, trim, gain, and pan.
- The JSON format gains sample references without breaking v1 projects; the binary format version is raised with a tested migration from v1. Samples go in new chunks under the compatibility rules of [binary-format.md](binary-format.md) section 8: a project whose kit references them states them critical and requires a v2 reader, so a v1 reader refuses it by name rather than playing a different song, and only sample data a project genuinely does not need may be optional.

## Later, uncommitted

The direction after the DAW itself is finished - making a finished
song exist faster, from chord-lane drafts to structure templates -
is recorded in [future.md](future.md), as direction rather than plan.

- Electron desktop build. v1 keeps this possible by isolating file I/O and platform concerns behind ports, but ships no Electron code.
- AI composition tooling beyond the format itself, such as composition skills that write validated JSON.
