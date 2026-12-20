# Kvadrat v1.0.0 release notes - DRAFT, UNRELEASED

**This is a draft. v1.0.0 has not been released, has no date, has no
tag, and has no public deployment.** Nothing below is an announcement,
and the blockers in the next section are the reason. The draft exists
so the release, when its acceptance is actually met, is described from
evidence gathered along the way rather than reconstructed afterward -
and so what is still missing is stated in one place, in the same words
a release would have to answer.

Do not publish, quote, or link this file as release notes while this
heading stands. When v1.0.0 is released, this file is rewritten
against what was verified, the blockers section is replaced by the
evidence that closed each one, and anything that did not make it moves
to known limits.

## Blockers: what stands between this draft and v1.0.0

From [MILESTONES.md](MILESTONES.md). A milestone is done when its
acceptance passes in CI and in the real browser, not when its code
exists, and by that rule M2, M3, and M4 are not done.

1. **Real-hardware listening (M2 acceptance).** Both demo songs exist
   and played non-silently over their opening bars in headless
   Chromium, and WAV export is the same kernel playback runs,
   sample-exact in tests. No demo has been listened to whole, in a
   real browser or anywhere else. Audible sound, dropouts under load,
   and latency are unchecked on real hardware. Headless non-silence is
   not this acceptance.
2. **Loop switches heard (M4 acceptance).** Launches, scenes, and
   edits land on the exact bar boundary sample at any block size in
   tests, and the screen was driven headless. Whether a switch is
   inaudible is listening still owed.
3. **Safari.** Unchecked. `AudioWorklet` behavior, latency, and file
   download there are unknown, and a WebKit build that is not Safari
   would not establish it.
4. **A static deployment, checked on its real URL.** None exists.
   [deployment.md](deployment.md) states what the build needs and the
   checks a first deployment owes, including one real defect for
   forks: the export references `/_next/...` from the origin root, so
   a GitHub Pages project site under a subpath does not work as the
   build stands. Either that is fixed and verified under a subpath, or
   v1.0.0 states root-of-origin hosting as its requirement.
5. **The build-completion audit (M5).** Versions current, docs
   consistent with the code, dependency and code-scanning alerts
   clean, CI green on a clean clone, and the acoustic sample binaries
   present with their provenance and the asset-presence test owed with
   them. The test suite reads no bundled binary on purpose, so CI does
   not verify the real samples at all until that lands.
6. **M5 acceptance, whole, by a person.** Open the static page, hear
   the demo song, edit clips, launch loops, save and reload a binary
   project, import an AI-written JSON song, and export WAV. CI green.
7. **Decisions a release freezes.** The binary format is version 1 and
   is not frozen until v1.0.0; releasing promises migrations from it.
   The 64 factory presets are a draft for audition whose numbers are
   expected to move once heard, so listening (blocker 1) may change
   them, and a binary project carries the preset data it was made
   with. Version numbers in the workspace are `0.0.0`, the CLI runs
   from a checkout with no published binary, and whether v1.0.0 ships
   one is a decision not yet taken.
8. **Known product gaps to accept or close, explicitly.** The song
   and mixer settings slice closed the largest: the **Song** and
   **Mixer** panels, clip duplicate, rename, and delete, **Open**
   asking before replacing edited or stored work, the credits
   surface, and the asset-presence test (verification W20, W21, A20),
   headless-checked and not yet listened to. What remains to accept:
   WAV export blocks the page while it renders, the song timeline
   displays only and there is no per-instance chord override, a meter change under written music is refused whole,
   and there is no master volume, metronome, or count-in. v1.0.0
   either closes these or ships them as stated limits. Silence about
   them is the one option this project does not take.

## What v1.0.0 is meant to be

A usable static web page: an 8-track hybrid DAW for 8-bit chiptune pop
in the browser, designed so that AI agents can compose for it through
a validated JSON format. Seven chip tracks and one drum track, one
project model, no account, no server, no upload. No vocal or
audio-recording track, at any version.

The sections below describe what is built and how it was checked, with
the limits of that checking stated beside each claim. Propositions,
methods, and honest limits are in [verification/](verification/README.md);
decisions are in [adr/](adr/README.md).

## Sound

- Chip DSP as pure functions: pulse with 12.5, 25, 50, and 75 percent
  duty, stepped triangle, LFSR noise, 4-bit volume quantization, in
  the adopted middle character (waveform and 4-bit steps kept, harsh
  aliasing suppressed), with character as typed render data
  (ADR 0015).
- One block kernel for playback and export, sample-exact at any block
  size, driven live by an AudioWorklet with no `SharedArrayBuffer` and
  no hosting-specific headers (ADR 0016, ADR 0017). What you export is
  what playback renders, in tests; what it sounds like on real
  hardware is blocker 1.
- 64 factory presets in 256 editable slots: lead, arp, bass, pad,
  pluck, FX, percussion. A preset is a waveform, volume, pitch, and
  duty envelopes over exact 1/60-second frames, an arpeggio, and
  vibrato. Draft for audition; names and slot order meant to last,
  numbers expected to move.
- Two drum kits with identical twelve-sound layouts, so switching kits
  never changes the pattern: a synthesized electronic kit, and a
  sampled acoustic kit of CC0 recordings with provenance per sample.
  A missing sample is refused by name, never replaced quietly.
- Mixer and effects in the engine: per-track volume, pan, mute, solo,
  and sends; send delay in beat divisions, send reverb, and a
  stereo-linked master limiter, always on. Swing delays odd sixteenths
  identically in playback and export. The page exposes mute, solo,
  swing, and kit; the rest is song data set in JSON (blocker 8).
- WAV export: stereo 16-bit PCM at 48000 hertz, two-second tail, no
  options, the same file from the page and the CLI.

## Editing

- **Five modes, one project** (ADR 0029): Sounds, Clips, Sections,
  Song, Loop, in hierarchy order, edits saved immediately.
- **Sections and Song.** A chorus defined once as a part - per-beat
  chords picked, clips placed at any tick inside it, moved, trimmed
  either end, duplicated, deleted, usage stated, the part looped
  alone - sequenced with labels, badges, dropped tracks, and per-bar
  overrides and silences, never copied (ADR 0028). The expanded song
  timeline displays only: ruler seek and bar loop, mute and solo as
  project data, provenance badges, a double-click into the part.
- **Clips.** The library whole, and one clip's editor stating a
  temporary track and preset, not saved, because a clip holds no
  sound; the clip loops alone, placed or not, and closing cannot lose
  work.
- **Piano roll.** One note clip on Canvas: draw and select tools,
  marquee, move, resize, duplicate, delete, quantize, snap without
  triplets, zoom, a velocity lane, computer-keyboard audition by
  physical key position, and step input (ADR 0019).
- **Drum step sequencer.** Twelve rows of real buttons, sixteenths or
  thirty-seconds, two bars a page, normal, accent, and ghost painted
  or erased by drag as one command a gesture, the kit switched per
  project, the song's swing, and hits off the stated grid kept, marked,
  and listed rather than lost (ADR 0020).
- **Sounds.** The eight tracks and the sound each owns over all 256
  slots, searched and filed, stepped SVG envelopes over the exact
  frames painted by drag with a numeric route to the same frames, loop
  starts, waveform and duty, arpeggio and vibrato, save-as a named
  copy, rename, a referenced clear warned about, track assignment, and
  audition through the core's own chip voice alone (ADR 0021).
- **Loop machine.** Eight tracks by scenes as real buttons, clip and
  scene launching quantized to the bar, queued, armed, and playing
  stated in words, scene launch by button or digit, performance mute
  and solo never written to the project, a waiting edit stated while it
  waits, and scene editing as domain commands on the grid's other face
  (ADR 0022 to 0024).
- One gesture is one undoable command. Undo and redo are immutable
  snapshots; autosave is the canonical binary project in
  `localStorage`, exact, and unable to prevent the app opening
  (ADR 0018).

Each screen was driven in headless Chromium over the static export.
None of that is a person using it, and the release notes will not say
it was.

## Formats and AI composition

- **`.kvadrat`**, canonical and exact: a custom chunked binary with a
  magic number, version, CRC checks, unknown chunks skipped, and a
  strict parser returning errors as data, with a version 1 golden file
  ([binary-format.md](binary-format.md)).
- **JSON**, the composition language: a public JSON Schema, import,
  export, and validation in three layers, notes and drums as compact
  strings, sections with base clips and per-bar overrides, per-beat
  chords, scenes, custom presets, and error messages that name the
  path in the author's own names, what was found, what was expected,
  the size of the difference, and the fix
  ([json-format.md](json-format.md),
  [ai-composition-guide.md](ai-composition-guide.md)). Import expands
  the shorthand into placements exactly. Export folds a project back
  only where it is exactly representable, refuses by default listing
  every unrepresentable item, and loses data only on explicit request,
  reporting every change (ADR 0014). Nothing is ever lost silently.
- **The CLI**, from a checkout: `validate`, `json-to-binary`,
  `binary-to-json [--lossy]`, and `render`, with documented exit codes
  and the 64 factory presets as its catalog ([cli.md](cli.md)). An
  agent writes a song, validates it, corrects it from the messages,
  renders a WAV, and hands over a project the page opens.
- **Two demo songs**, original Kvadrat JSON in
  [`demos/`](../demos/README.md), MIT like the code: Soda Pop Heart
  (acoustic drums, 148 BPM, C major, the first run) and Square Heart
  (electronic, 138 BPM, D major), 60 bars and five scenes each, picked
  from the toolbar with edited or stored work asked about first
  (ADR 0025).

## Requirements

A current browser with Web Audio and `AudioWorklet`, and the page in a
secure context: HTTPS, or `http://localhost`. A `file://` page or
plain HTTP at another host loads and edits and refuses playback in
words. No plug-in, no account, no cross-origin isolation headers.
Building from source needs Node 26.15.1 (or the stated 24 line), pnpm
12, and the acoustic sample binaries; see [deployment.md](deployment.md).

Safari is unchecked (blocker 3), and this section is rewritten from
what was actually run before it is published.

## Known limits, as drafted

- The song timeline displays only, by decision (ADR 0029): a block is
  moved in its part or excepted on its instance. No per-instance chord
  override, a meter change under music written to the old bar line is
  refused whole, a chord cannot be auditioned from inside its picker,
  and there is no master volume, metronome, or count-in.
- **Open** asks before replacing edited or stored work; a confirmed
  open is final for the song it replaced. Autosave is one song, one
  browser origin, no history.
- WAV export is synchronous and blocks the page for a long song; no
  render options.
- No triplet snap in the piano roll. Triplets from JSON play and are
  kept; quantize moves them.
- No per-preset noise mode, no envelope release stage, factory preset
  numbers a draft until heard.
- A subpath deployment does not work as the export stands; root of an
  origin does.
- Out of v1 by decision: user-imported samples (v2.0.0), automation
  lanes, real-time recording, capturing a loop performance, tempo and
  meter changes inside a song, plug-ins, external MIDI output,
  collaboration, cloud storage, and MIDI keyboard input and MIDI files
  (a v1.1 candidate).

## License

Code and the two demo songs are MIT. The acoustic drum recordings are
CC0 1.0 Universal source recordings from Virtuosity Drums and the
Versilian Community Sample Library, not MIT and not relicensed, with
per-sample provenance, processing, and checksums in the kit manifest.
CC0 requires no credit, including in music made with Kvadrat.

## To finish this file

Close the blockers, replace each with its evidence, state the browsers
and hardware actually run, the deployment URL, the version and tag,
what changed in the factory presets after listening, whether the
binary format froze as written, and the test and CI state at the tag.
Delete this section and the draft heading last, in the same change that
makes them false.
