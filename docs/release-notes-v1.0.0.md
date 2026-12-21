# Kvadrat v1.0.0 release notes - DRAFT, UNRELEASED

**This is a draft. v1.0.0 has not been released, has no date, and has no
tag.** It is not the next release either: releases start at v0.1.0 and
increment through 0.x, immutable once published
([release-notes-v0.1.0.md](release-notes-v0.1.0.md),
[releasing.md](releasing.md)), and this file stands as the criteria
1.0.0 must earn, kept true as 0.x moves so the bar is never quietly
lowered to whatever shipped last. A preview site stands at <https://kvadrat-5fo.pages.dev>, a
preview address whose URL will change when a custom domain or
subdomain is put in place; it is not a release. Nothing below is an announcement,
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
exists, and by that rule M2 and M3 are not done. M4, the loop machine, is
not a v1 blocker at all: improvised performance is a separate axis
from composition, v2 work beside user-imported samples (ADR 0030),
its code tested and its scenes reserved, with no v1 interface.

1. **Real-hardware listening (M2 acceptance), partly evidenced.**
   The maintainer has confirmed playback in Chrome on a Mac and
   auditioned both demo songs, and WAV export is the same kernel
   playback runs, sample-exact in tests. That is one person on one
   machine: dropouts under load and latency are still unchecked, so
   M2 acceptance - the demo playing without dropouts - is not claimed
   on it alone.
2. **Safari.** Unchecked. `AudioWorklet` behavior, latency, and file
   download there are unknown, and a WebKit build that is not Safari
   would not establish it.
3. **A static deployment, checked on its real URL, at its final
   address.** A preview exists at <https://kvadrat-5fo.pages.dev>,
   verified by the maintainer in a real browser and on a real phone,
   and deployment from CI to Cloudflare Pages works - deliberately not
   a Git-connected host build, which stays unchecked and unneeded. What
   is owed is the final address: the preview URL will change when a
   custom domain or subdomain is put in place, the production approval
   gate is intentionally off during the preview and is enabled before
   the page is called production, and
   [deployment.md](deployment.md) states what the build needs and the
   checks a deployment owes, including one real defect for
   forks: the export references `/_next/...` from the origin root, so
   a GitHub Pages project site under a subpath does not work as the
   build stands. Either that is fixed and verified under a subpath, or
   v1.0.0 states root-of-origin hosting as its requirement.
4. **The build-completion audit (M5).** Versions current, docs
   consistent with the code, dependency and code-scanning alerts
   clean, and CI green on a clean clone. The acoustic sample binaries
   are committed with their provenance and the asset-presence test
   exists (verification A20: exactly the twelve files, the manifest's
   SHA-256 each, the contract whole), so CI does read the real samples;
   the rest of the suite stays synthetic on purpose. The audit whole,
   at the v1.0.0 commit, is what remains.
5. **M5 acceptance, whole, by a person.** The maintainer has made one
   complete song end to end and verified the preview; the acceptance
   whole, stated against a final address, is still owed. Open the static page, hear
   the demo song, and make one complete song properly end to end with
   the four composition modes alone - sounds, clips, parts, sequence -
   save and reload a binary project, import an AI-written JSON song,
   and export JSON and WAV. CI green. That end-to-end song is the v1
   goal (ADR 0030); launching loops is v2 and no part of it.
6. **Decisions v1.0.0 freezes.** The binary format is version 1 and
   is not frozen until v1.0.0: it may change during 0.x, every change
   stated in that release's notes with a tested migration or an
   explicit documented rejection ([releasing.md](releasing.md)), and
   v1.0.0 is where migrations from it are promised. The 64 factory
   presets have been heard in use with no systematic tuning pass over
   all 64, so that pass may still move numbers during 0.x, stated in
   the notes; a binary project carries the preset data it was made
   with either way. Versions run from v0.1.0 through 0.x, one version
   in `package.json`, the application, the CLI, the tag, and the title;
   the CLI is checkout-only in 0.x, and whether v1.0.0 ships a
   published binary is a decision not yet taken.
7. **Known product gaps to accept or close, explicitly.** The song
   and mixer settings slice closed the largest: the **Song** and
   **Mixer** panels, clip duplicate, rename, and delete, **Open**
   asking before replacing edited or stored work, the credits
   surface, and the asset-presence test (verification W20, W21, A20);
   the page has since been played on a Mac and a real phone, with
   Safari, dropouts under load, and latency still unchecked. What remains to accept:
   WAV export blocks the page while it renders, the song timeline
   displays only and there is no per-instance chord override, a meter change under written music is refused whole,
   and there is no master volume, metronome, or count-in. v1.0.0
   either closes these or ships them as stated limits. Silence about
   them is the one option this project does not take.

## What v1.0.0 is meant to be

A usable static web page: an 8-track hybrid DAW for 8-bit chiptune pop
in the browser, designed so that AI agents can compose for it through
a validated JSON format. Its goal is exact: one complete song properly
made end to end with the four composition modes alone - Sounds, Clips,
Sections, Song (ADR 0030). Improvised performance is a separate axis,
v2 beside user-imported samples. Seven chip tracks and one drum track, one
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
  vibrato. Heard in use, no systematic tuning pass yet; names and slot
  order meant to last,
  numbers free to move in 0.x, stated in the notes, and settled by a
  tuning pass before v1.0.0 freezes the expectation.
- Two drum kits with identical twelve-sound layouts, so switching kits
  never changes the pattern: a synthesized electronic kit, and a
  sampled acoustic kit of CC0 recordings with provenance per sample.
  A missing sample is refused by name, never replaced quietly.
- Mixer and effects in the engine: per-track volume, pan, mute, solo,
  and sends; send delay in beat divisions, send reverb, and a
  stereo-linked master limiter, always on. Swing delays odd sixteenths
  identically in playback and export. The page exposes mute, solo,
  swing, and kit; the rest is song data set in JSON (blocker 7).
- WAV export: stereo 16-bit PCM at 48000 hertz, two-second tail, no
  options, the same file from the page and the CLI.

## Editing

- **Four modes, one project** (ADR 0029, ADR 0030): Sounds, Clips,
  Sections, Song, in hierarchy order, mode selection at the far left,
  edits saved immediately. The song transport (play, stop, position,
  BPM) stands in Song only; each other level auditions alone, and
  leaving Song stops song playback. Selection is a connected segmented
  control with the standing choice filled, a toggle a standalone LED
  button, a plain action neither.
- **Sections and Song.** A chorus defined once as a part - per-beat
  chords picked, clips placed at any tick inside it, moved, trimmed
  either end, duplicated, deleted, usage stated, the part looped
  alone - sequenced with labels, badges, dropped tracks, and per-bar
  overrides and silences, never copied (ADR 0028). The expanded song
  timeline displays only: ruler seek and bar loop, mute and solo as
  project data, provenance badges, a double-click into the part.
- **Clips.** The library whole, and one clip's editor stating a
  temporary sound, not saved - a track and preset, or a kit -
  because a clip holds no
  sound; the clip loops alone, placed or not, and closing cannot lose
  work.
- **Piano roll.** One note clip on Canvas: draw and select tools,
  marquee, move, resize, duplicate, delete, quantize, snap without
  triplets, zoom, a velocity lane, computer-keyboard audition by
  physical key position, and step input (ADR 0019).
- **Drum step sequencer.** Twelve rows of real buttons, sixteenths or
  thirty-seconds, two bars a page, normal, accent, and ghost painted
  or erased by drag as one command a gesture, the kit switched as the
  clip's temporary sound alone - the project's changes only on the
  drum track, in Song - the song's swing, and hits off the stated grid
  kept, marked, and listed rather than lost (ADR 0020, ADR 0031).
- **Sounds.** All 256 slots, searched and filed, stepped SVG envelopes
  over the exact frames painted by drag with a numeric route to the
  same frames, loop starts, waveform and duty, arpeggio and vibrato,
  save-as a named copy, rename, a referenced clear warned about, and
  audition through the core's own chip voice alone (ADR 0021). Sounds
  makes sounds and assigns nothing: SONG over SECTION over CLIP, and
  SONG over TRACK over SOUND, so a track's sound is chosen on its
  header in Song - the sounds the song already plays grouped first,
  with their tracks - and enabling a loop range enters it (ADR 0031).
- **No Loop mode.** Performance is not a fifth hierarchy mode and not
  parallel to Song; it is v2, beside imported samples, to be framed
  as compose versus perform (ADR 0030). The loop domain and audio code
  stay tested in the core and scenes stay reserved in the model and
  formats, round-tripped unchanged and never shown, edited, or played
  in v1. A clip a reserved scene uses is still used, and the reserved
  scenes can be cleared from the page, so such a clip can then be
  deleted.

- One gesture is one undoable command. Undo and redo are immutable
  snapshots; autosave is the canonical binary project in
  `localStorage`, exact, and unable to prevent the app opening
  (ADR 0018).

Each screen was driven in headless Chromium over the static export,
and a person has since used the page on a Mac and a real phone. One
maintainer's hardware is not Safari, a device matrix, or a dropout
measurement, and the release notes will not say it was.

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
  (electronic, 138 BPM, D major), 60 bars each, their five scenes kept
  as reserved data, picked from the File menu with edited or stored
  work asked about first
  (ADR 0025).

## Requirements

A current browser with Web Audio and `AudioWorklet`, and the page in a
secure context: HTTPS, or `http://localhost`. A `file://` page or
plain HTTP at another host loads and edits and refuses playback in
words. No plug-in, no account, no cross-origin isolation headers.
Building from source needs Node 26.15.1 (or the stated 24 line), pnpm
12, and the acoustic sample binaries; see [deployment.md](deployment.md).

Safari is unchecked (blocker 2), and this section is rewritten from
what was actually run before it is published.

## Known limits, as drafted

- The song timeline displays only, by decision (ADR 0029, ADR 0030), and
  the song transport is in Song only, leaving Song stopping playback: a block is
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
  numbers heard in use but not yet through a systematic tuning pass.
- A subpath deployment does not work as the export stands; root of an
  origin does.
- Out of v1 by decision: the loop machine and any scene interface and
  user-imported samples (both v2.0.0, ADR 0030), automation
  lanes, real-time recording, capturing a loop performance, tempo and
  meter changes inside a song, plug-ins, external MIDI output,
  collaboration, cloud storage, and MIDI files (a MIDI keyboard plays
  and writes step input, ADR 0035, no real device tested yet; files
  are a v1.1 candidate).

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
