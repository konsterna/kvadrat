# Kvadrat v0.1.0

The first Kvadrat release. Kvadrat is an 8-track hybrid DAW for 8-bit
chiptune pop in the browser, designed so that AI agents can compose
for it through a validated JSON format: seven chip tracks and one drum
track, one project, one static page, no account, no server, no upload.
No vocal or audio-recording track, at any version.

**Try it: <https://kvadrat-5fo.pages.dev>**

That is a preview address, not the final home. **The URL will change**
when a custom domain or subdomain is put in place, and a browser
autosave belongs to an origin, so a song autosaved on the preview will
not follow you to the final address. Save `.kvadrat` files of anything
you care about.

## What 0.1.0 means

Releases start at 0.1.0 and increment through 0.x. This is a working
instrument released before 1.0.0, not a promise that nothing will move:

- **The formats may change during 0.x.** The binary project format is
  version 1 as written here, and 0.x does not freeze it. Any format
  change in a later release will be stated in that release's notes,
  with a version decision and either a tested migration or an explicit
  documented rejection - never a silent break, and never a file quietly
  read as a different song. Until 1.0.0, keep the JSON or WAV export
  beside a `.kvadrat` file you cannot afford to lose.
- **The factory presets may change during 0.x**, and any change will be
  stated in the release notes that makes it. The 64 presets have been
  heard in use - both demo songs auditioned, one complete song made end
  to end - but no systematic tuning pass over all 64 has been done, so
  levels and decays may still move. Names and slot order are the part
  meant to last. A binary project carries the preset data it was made
  with, so a saved song keeps its sounds either way.
- **This release is immutable.** Its tag and assets cannot be changed
  or deleted after publication. A defect found here is fixed in a new
  version, never by moving this one.
- **The CLI runs from a checkout only.** There is no published package,
  installable binary, or download in this release: clone the
  repository, `pnpm install`, then `pnpm kvadrat`. The web page is the
  product surface; the CLI is the headless path beside it.

## What is in it

- **Four composition modes, one project** - Sounds, Clips, Sections,
  Song, in hierarchy order. Tracks own sound; clips hold notes or steps
  and no sound of their own; sections are reusable parts defined once;
  the song sequences instances of those parts with labels, per-bar
  overrides and silences, and dropped tracks. No real copies: editing a
  part changes every appearance. The song transport stands in Song
  only, and each other level auditions alone.
- **Editing** - a piano roll (draw, select, marquee, move, resize,
  duplicate, delete, quantize, velocity lane, computer-keyboard
  audition and step input), a twelve-sound drum step sequencer
  (sixteenths or thirty-seconds, normal, accent, and ghost, swing,
  off-grid hits kept and listed), a synth panel over 256 preset slots
  with stepped envelopes over the exact 1/60-second frames the project
  stores, chords picked per beat, context menus, one typed clipboard,
  drag and drop, scrubbing, playhead following by page, undo and redo,
  and browser autosave as the canonical binary project.
- **Sound** - pure chip DSP (pulse with selectable duty, stepped
  triangle, LFSR noise, 4-bit volume quantization), 64 factory
  presets, two drum kits on one identical layout (sampled acoustic CC0
  recordings, synthesized electronic), per-track volume, pan, mute,
  solo, and sends, send delay and reverb, and a stereo-linked master
  limiter. One block kernel serves AudioWorklet playback and WAV
  export, sample-exact at any block size in tests, with no
  `SharedArrayBuffer` and no hosting-specific headers.
- **Held notes and a MIDI keyboard** - held voices in the worklet, and
  Web MIDI step input: plain, split (duration low, velocity in the
  middle, pitch high), or compressed for twenty-five keys, with the
  split points set on a drawn keyboard in the application settings.
  Absence is stated rather than hidden: Safari has no Web MIDI. **No
  real MIDI device has been tested yet** - the message handling is
  tested as data, and a device that misbehaves is a bug report worth
  filing. Real-time recording, MIDI files, sustain, and bend are out.
- **A phone window** - playback, browsing, and basic edits in a small
  layout, not parity with the desktop. Layout is decided by width and
  density and operations by the pointer the platform reports, never by
  a user-agent string: track headers above a small timeline, bottom
  sheets, long press for a surface's own menu, pinch zoom, and a tap
  answered on its release so a swipe that starts on a block selects
  nothing. The maintainer has used the page on a real phone; a tap
  defect found there was fixed and the phone improvements deployed.
  That is one phone, not a device matrix.
- **Installable and offline** - a manifest, icons, and a service worker
  that caches one release whole, samples beside it, so the page opens
  and plays offline after a first visit. An update is offered and never
  taken unasked; declining keeps the release you have until every tab
  closes. An installed window on a real phone is still unverified.
- **Three formats** - `.kvadrat`, a chunked binary with CRC checks,
  canonical and exact; JSON with a public JSON Schema as the AI
  composition language, error messages naming the path, the difference,
  and the fix, export refusing what JSON cannot say and losing data
  only on explicit request with every change reported; and WAV, stereo
  16-bit PCM at 48000 hertz, from the same DSP as playback.
- **Two demo songs**, original Kvadrat JSON, MIT like the code: Soda Pop
  Heart (acoustic drums, 148 BPM, the first run) and Square Heart
  (electronic, 138 BPM), 60 bars each.
- **Reserved scenes can be cleared.** Scenes are performance data kept
  in the model and both formats for a later performance view, with no
  scene editor in this release; a song carrying them is no longer stuck
  with them, because the reserved scenes can be cleared from the page,
  so a clip only a scene used can then be deleted.

## Evidence, stated whole

Verified: playback in Chrome on a Mac; both demo songs auditioned; one
complete song made end to end with the four modes; the preview site in
a real browser; the page on a real phone, with the tap defect found
there fixed; deployment from CI to Cloudflare Pages; and the test
suite, browser smoke test, and English-only guard in CI, including an
asset-presence test that reads the twelve committed acoustic samples
against their manifest hashes and contract (verification A20).

Unverified: **Safari** (AudioWorklet behavior, latency, downloads, and
iOS install and audio rules), **a real MIDI device**, **dropouts under
load**, and **latency** as a measurement. One maintainer, one Mac, one
phone is the whole of the real-hardware evidence. If playback fails in
Safari, that is an open item, not something you did wrong.

## Known limits

- The preview URL will change (above), and autosaves do not move with
  it. Autosave is one song, one browser origin, no history.
- Playback needs a secure context: HTTPS or `http://localhost`. A
  `file://` page or plain HTTP at another host loads and edits and
  refuses playback in words.
- The expanded song timeline displays only, by decision: a block is
  moved in its part or excepted on its instance. No per-instance chord
  override; a meter change under music written to the old bar line is
  refused whole; no master volume, metronome, or count-in.
- WAV export is synchronous and blocks the page for a long song, with
  no render options.
- No triplet snap in the piano roll. Triplets from JSON play and are
  kept; quantize moves them.
- No per-preset noise mode and no envelope release stage.
- A phone is for playback, browsing, and basic edits. Fine drags are on
  the page and not promised under a finger.
- A subpath deployment does not work as the export stands; the root of
  an origin does.
- The CLI is checkout-only (above).
- Out by decision: the loop machine and any scene editor (improvised
  performance is a separate axis, planned for v2 beside user-imported
  samples; the code and the reserved data stay), user-imported samples,
  automation lanes, real-time recording, tempo and meter changes inside
  a song, plug-ins, external MIDI output, collaboration, cloud storage,
  accounts, and MIDI files.

## Documentation

- Tutorial: <https://github.com/konsterna/kvadrat/blob/v0.1.0/docs/tutorial.md>
- User guide: <https://github.com/konsterna/kvadrat/blob/v0.1.0/docs/user-guide.md>
- AI composition guide: <https://github.com/konsterna/kvadrat/blob/v0.1.0/docs/ai-composition-guide.md>
- JSON format: <https://github.com/konsterna/kvadrat/blob/v0.1.0/docs/json-format.md>
- Binary format: <https://github.com/konsterna/kvadrat/blob/v0.1.0/docs/binary-format.md>
- CLI: <https://github.com/konsterna/kvadrat/blob/v0.1.0/docs/cli.md>
- Verification, and what none of it establishes:
  <https://github.com/konsterna/kvadrat/blob/v0.1.0/docs/verification/README.md>

## License

Code and the two demo songs are MIT. The acoustic drum recordings are
CC0 1.0 Universal source recordings from Virtuosity Drums and the
Versilian Community Sample Library, not MIT and not relicensed, with
per-sample provenance, processing, and checksums in the kit manifest.
CC0 requires no credit, including in music made with Kvadrat.
