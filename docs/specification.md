# Kvadrat — product specification

Status: planned product, adopted 2026-12-19. **Nothing in this document
exists yet except the M0 repository foundation and a minimal static
landing page.** This specification describes what v1.0.0 will do, so that
milestones, formats, and tests have a target. Where a detail is not yet
decided, this document says so rather than inventing it.

Milestones and acceptance criteria: [MILESTONES.md](MILESTONES.md).
Decisions and reasoning: [adr/](adr/README.md). How to work:
[../AGENTS.md](../AGENTS.md).

## 1. Goals

1. A person can open a static web page, hear an original demo song, and
   write an 8-bit chiptune pop song of their own: structured, with
   sections and chords, chip instruments, and drums that can sound real
   or electronic.
2. An AI agent can compose a song as JSON from the public schema and
   guide alone, validate it headlessly, correct it from the error
   messages, and hand over a file the page imports and plays.
3. A project is a portable file the user owns. No account, no server, no
   cloud storage, no lock-in: binary for the native project, JSON for
   text and interchange, WAV for listening and sharing.
4. The tool is a small, legible instrument, not a general DAW. Eight
   tracks, reusable clips, and preset-driven expression are constraints
   chosen to keep songs finishable and the screen understandable.
5. The codebase is a reference for functional, test-driven TypeScript:
   pure packages, immutable data, errors as data, and rules an AI agent
   can follow without tribal knowledge.

Non-goals: recording audio, hosting plug-ins, replacing a full DAW,
emulating any specific historical hardware or product, and imitating any
specific artist or song.

## 2. v1.0.0 scope

### In scope

- Arrange, Edit, and Loop modes over one project model.
- 8 tracks, drums on one of them; sections, chord progression, tempo,
  time signature, key, swing.
- Chip DSP: pulse, stepped triangle, LFSR noise, 4-bit volume
  quantization.
- 256 instrument preset slots, 64 built-in factory presets, preset
  browser and graphical envelope editor.
- Two built-in drum kits, sampled acoustic and synthesized electronic,
  identical layouts, selectable per project.
- Mixer volume, pan, mute, solo; send delay and reverb; master limiter.
- Mouse editing, computer-keyboard audition and step input, undo/redo,
  browser autosave.
- Binary project format, JSON with public schema, import, export, and
  validation, a validator and converter CLI, and WAV export.
- One original built-in demo song.
- Documentation: README, user guide, JSON composition guide for AI
  agents, binary format specification, ADRs.
- Static deployment, planned on Cloudflare Pages, with a build that
  also works on GitHub Pages and other plain static hosting for forks.

### Out of scope for v1.0.0

- User-imported samples (v2.0.0).
- Vocal or audio-recording tracks (not planned at all).
- Automation lanes; expression comes from note velocity and preset
  envelopes.
- Real-time recording and capturing loop performance into the
  arrangement.
- Tempo and time-signature changes inside a song.
- Plug-ins, external MIDI output, collaboration, cloud storage,
  accounts.
- MIDI keyboard input and MIDI file import/export (v1.1 candidate).
- A desktop build. Ports keep it possible; v1 ships no desktop code.

## 3. Song and track model

- A project holds title and metadata, tempo, time signature, key, swing,
  sections, a chord progression, 8 tracks, clips, arrangement
  placements, loop scenes, 256 preset slots, the selected drum kit, and
  mixer and effect settings.
- Time is normalized to ticks internally at PPQ 480 and expressed in
  bars and beats in JSON and in the UI where musicians expect them.
- Exactly 8 tracks, each with a role. Exactly one track is the drum
  track. Chip tracks play notes through a preset; the drum track plays
  drum sounds through the selected kit.
- Clips are reusable musical material belonging to a track kind. Editing
  a clip changes every placement and scene that uses it. A variation is
  a new clip, typically by duplication.
- Placements put clips on the arrangement timeline. Scenes group clips
  across tracks for Loop mode. Sections name spans of the song, such as
  an intro or chorus, and the chord lane records the progression as
  guidance for people and agents; chords do not silently rewrite notes.
- Notes carry position, length, pitch, and velocity. Drum hits carry
  position, sound, and accent. Swing is a project-level timing rule
  applied identically in playback and export.
- Invariants hold for every project the domain will produce: track count
  and drum track, references resolve, slots and values in range, no
  placement outside the song. Illegal projects are unrepresentable or
  rejected at the parse and command boundaries, never repaired silently.
- Exact ranges (tempo, song length, clip and note counts, title length)
  are settled in M1 with the domain types and recorded here and in the
  schema in the same change. Limits exist and are enforced; they are not
  yet final numbers.

## 4. Instruments and presets

- 256 preset slots per project, 64 of them built-in factory presets in a
  new project. Slots are editable; factory presets are a starting point,
  not protected content.
- A preset defines waveform, volume, pitch, and duty envelopes,
  arpeggio, and vibrato.
- Waveforms: pulse with 12.5, 25, 50, and 75 percent duty, stepped
  triangle, and LFSR noise, with 4-bit volume quantization as part of
  the sound.
- Presets are data in the project, carried identically by binary and
  JSON, so a song sounds the same wherever it is opened and an agent can
  design sounds, not only notes.
- The preset browser and editor, with graphical envelope editing and
  audition, arrive in M3. Preset naming is original and descriptive.

## 5. Drums

- One drum track, edited as a rhythm machine: step sequencer, accents,
  swing, and pattern switching for fills.
- Two built-in kits, sampled acoustic and synthesized electronic, about
  12 sounds each with identical layouts and names. Patterns reference
  sounds, so switching kits never changes the pattern. See
  [ADR 0009](adr/0009-two-drum-kits-identical-layout.md).
- The selected kit is stored in binary and JSON.
- Bundled samples are CC0 in principle, provenance and license recorded
  individually. The exact sample source is an M2 decision and is not
  claimed here.
- v2.0.0 adds user-imported samples embedded in the binary project and a
  kit editor, with a tested format migration.

## 6. Mixer and effects

- Per track: volume, pan, mute, solo, and sends.
- Send delay and send reverb, with musical parameters (for example delay
  in beat divisions) where that serves the user better than raw units.
- A master limiter, so a dense arrangement does not clip on export.
- Effects are part of the pure DSP. Playback and WAV export run the same
  rendering code, including effect tails, whose handling on export is
  documented in M2.
- No per-track plug-in chains, no automation lanes in v1.

## 7. Modes

### Arrange

8-track timeline, section lane, chord lane, clip placement, move,
duplicate, and loop range. The whole song's structure is visible and
editable without opening clips.

### Edit

Piano roll for chip tracks on Canvas; step sequencer for drums; preset
browser and editor. Mouse editing plus computer-keyboard audition and
step input. One gesture is one undoable command.

### Loop

8 tracks by scenes, clip launching quantized to the bar, scene launch,
mute and solo, while playing, with no audible glitch on switch. Loop
mode uses the same clips as Arrange mode. Capturing a loop performance
into the arrangement is out of v1.

### Common

Transport with play, stop, loop range, tempo, and position; undo/redo;
browser autosave that can never prevent the app opening; file open,
save, import, and export through ports. Keyboard operation at the
important points, visible focus, and track colors chosen for
color-vision diversity, with color never the only carrier of meaning.

Visual direction: dark hardware panel with constructivist red, cream,
and black; readability first; minimal explanatory text, because the UI
expresses its own state.

## 8. Formats

### Binary: `.kvadrat`

Magic number, version, little-endian chunks, CRC, unknown chunks skipped
by length, strict parser returning errors as data, explicit limits,
deterministic writing, golden files per released version, and tested
migrations. See
[ADR 0003](adr/0003-custom-chunked-binary-format.md). The byte-level
specification is written in M1 and published with v1.0.0.

### JSON

The AI composition language and the text interchange format: public JSON
Schema with descriptions and examples, bars and beats, named tracks,
clips, and presets, strict parsing, actionable errors, deterministic
diff-friendly export. Schema, parser, specification, and fixtures move
together. See
[ADR 0002](adr/0002-json-as-ai-composition-language.md). The field-level
design is specified in [json-format.md](json-format.md) with its JSON
Schema and fixtures, per
[ADR 0010](adr/0010-json-composition-notation.md): structure in JSON,
notes and drums as compact strings, section-level arrangement with
per-bar overrides. JSON is composition-level; the binary project is
canonical and exact, and export refuses unrepresentable data by default
rather than losing it silently. The parser and CLI are still M1 work
and do not exist yet.

### CLI

`kvadrat validate`, `kvadrat json-to-binary`, and
`kvadrat binary-to-json`, as a thin shell over the pure packages, with
documented exit codes and errors on stderr. Headless validation is what
makes the AI loop below practical.

### WAV

Offline export from the same DSP as playback, so the file matches what
playback sounds like. Sample rate, bit depth, channel count, limiter,
and effect-tail handling are documented in M2 and tested for exact frame
counts and sample consistency with the offline render.

## 9. The AI composition loop

The intended loop, and a v1 acceptance path rather than a slogan:

1. An agent reads the JSON composition guide and the public schema.
2. It writes a song as JSON: structure, chords, clips, drums, presets,
   mixer.
3. It runs `kvadrat validate` and receives either success or actionable
   errors with paths and expected values.
4. It fixes the file from those messages alone and repeats.
5. A person imports the JSON into the page, hears it, edits clips,
   launches loops, saves a binary project, and exports WAV.
6. Exported JSON goes back to an agent for revision, with stable,
   diff-friendly formatting so changes are reviewable.

Consequences for design: error messages are user interface, examples are
validated fixtures, defaults are documented, and nothing essential may
be expressible only through the UI. Composition tooling beyond the
format itself, such as skills that write validated JSON, is later and
uncommitted.

## 10. Non-functional requirements

- **Static.** Next.js static export, no server, no accounts, no special
  hosting headers, no `SharedArrayBuffer`. Works on plain static hosting
  for forks. Audio starts after a user gesture and the UI says so.
- **Performance.** The demo song plays without dropouts on ordinary
  hardware; clip and scene switches are glitch-free; editing stays
  responsive at song scale. Numbers are measured and recorded at M2 and
  M4 rather than asserted now.
- **Timing.** Ticks to samples in one place, computed from absolute
  position, no drift over a long song, identical swing in playback and
  export.
- **Determinism.** Same project, sample rate, and seed give the same
  samples and the same file bytes.
- **Robustness.** Corrupt, truncated, hostile, or newer-version files
  produce clear errors, never a blank page, a hang, or a partial
  project. A bad autosave never blocks opening the app.
- **Accessibility.** Real controls with labels, keyboard operation at
  the important points, visible focus, reduced-motion respect, and an
  honest statement of Canvas gaps where they remain.
- **Privacy.** Projects stay on the user's machine. No analytics or
  network calls are required to compose, play, save, or export.
- **Quality gates.** TypeScript strict, strict TDD, Vitest, fast-check
  properties, Playwright smoke tests, coverage floor 80%, English-only
  guard, documentation-comment check, CI on every pull request, actions
  pinned by full SHA, exact dependency versions with a 7-day minimum
  release age.
- **Licensing.** MIT code, CC0 assets in principle, provenance recorded
  per asset, original demo content.

## 11. Acceptance for v1.0.0

v1.0.0 is done when all of the following are verified in CI and in a
real browser, on the released static build:

1. Open the static page and hear the original demo song, without
   dropouts.
2. Write a song from an empty project in Arrange and Edit modes, with
   undo/redo and autosave.
3. Switch drum kits without the pattern changing; use mixer, delay,
   reverb, and the master limiter.
4. Launch clips and scenes in Loop mode, in time, with no audible
   glitch on switch.
5. Save a binary project and reload it identically.
6. Import an AI-written JSON song that was validated headlessly with the
   CLI, and export JSON that validates against the public schema.
7. Export WAV that is sample-consistent with the offline render.
8. Corrupt and invalid files fail with clear, actionable errors.
9. Documentation is complete and true: README, user guide, JSON
   composition guide, binary format specification, ADRs.
10. CI is green on a clean clone, and a build-completion audit passes:
    versions current, docs consistent, dependency and code-scanning
    alerts clean, behavior verified in the real browser.

Until then, Kvadrat is pre-release, and the README says which milestone
is actually done.
