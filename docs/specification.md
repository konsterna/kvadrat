# Kvadrat — product specification

Status: planned product, adopted 2026-12-19. **M1 is implemented and
done when CI is green on it, on the M0 repository foundation and a
The domain model, the JSON import parser,
the binary project format, JSON export, and the CLI exist and are
tested, and the M2 sound core exists beside them: the pure DSP core,
the offline renderer, the synthesized electronic drum kit, the 64
factory presets, WAV encoding and decoding, the acoustic kit's
contract and assembly, and a CLI `render` command. The acoustic
sample binaries are committed by the maintainer separately from the
code that reads them and are not claimed here. The pure block engine a worklet will drive exists too
(ADR 0016) with its AudioWorklet shell and a page playing the example
song (ADR 0017, headless-verified). The M3 arrange screen exists: the page is the timeline - sections, chord lane, ruler seek and bar loop, eight tracks with mute and solo, clip placement, move, trim, duplicate, delete, snap and zoom, undo and redo, autosave, and open, binary save, JSON and WAV export - checked in headless Chromium (verification W8), with no committed browser smoke test yet. The piano roll exists too: a chip clip opens from the arrangement on Canvas - draw, select, move, resize, duplicate, delete, quantize, snap, zoom, a velocity lane, computer-keyboard audition and step input, track preset selection over all 256 slots, a new clip added and placed from an empty project (factory presets in the first 64 slots), and a placed clip looped through the one transport (ADR 0019, verification W9 and W10). The drum step sequencer exists too: a pattern opens from the arrangement as twelve rows of real buttons - sixteenths or thirty-seconds, two bars a page, normal, accent, and ghost painted or erased by drag as one command a gesture, hits off the stated grid kept, marked, and listed rather than lost, the kit switched per project then (temporary in the editor now, ADR 0031 addendum) with the sampled kit refused by name where a sample did not arrive, the song's swing, a sound auditioned through the core's own hit, a new pattern added and placed from an empty project, and a placed pattern looped through the one transport (ADR 0020, verification W11 and W12). The preset browser and editor exist too: all 256 slots as real buttons - search, factory categories only while a slot holds a factory preset whole, custom and empty filings, stepped SVG envelopes over the domain's exact 1/60-second frames painted by drag as one command a gesture with a numeric route to the same frames, loop starts, waveform and base duty, arpeggio and vibrato, duplicate, rename, a referenced clear warned about, and audition through the core's own chip voice alone (ADR 0021, verification W13 and W14; the track assignment that stood there moved to the track header in Song, ADR 0031). The loop machine's domain and audio code exist too - a pure bar-quantized scheduler, a grid plan, an engine landing launches, scenes, and edits on the exact boundary sample (ADR 0022 and 0023, verification A16 to A19), and a screen was built and headless-checked (ADR 0024, W15 and W16) - and none of it is in the v1 interface: Loop is improvised performance, a separate axis from the composition hierarchy, deferred to v2 with scenes reserved in the model and formats (ADR 0030). The two built-in demo songs exist too: original Kvadrat JSON in `demos/` - Soda Pop Heart (acoustic drums, 148 BPM, the first run) and Square Heart (electronic, 138 BPM), MIT like the code - picked from the File menu, switching freely while untouched and asking before replacing edited or stored work, a load replacing the autosave at once (ADR 0025, verification W17 and W18). The four modes exist (ADR 0029 as amended by ADR 0030, verification W25 to W29): Sounds making sounds alone, with save-as and no assignment (ADR 0031: a track's sound is chosen on its header in Song, and enabling a loop range enters it), Clips with a temporary unsaved sound and clip-only playback, Sections as parts on relative timelines with usage and part loop, and Song as the sequence with instance exceptions over a display-only expanded timeline, mode selection at the far left and the song transport in Song only; the arrange block gestures and clip dock are retired. Real-hardware evidence, stated whole: the maintainer has confirmed playback in Chrome on a Mac, auditioned both demos, made one complete song end to end, verified a preview deployment (<https://kvadrat-5fo.pages.dev>, a preview address whose URL will change when a custom domain or subdomain is put in place) in a real browser, and used the page on a real phone, where a tap defect was found, fixed, and the phone improvements deployed; deployment from CI works. Releases start at v0.1.0 and increment through 0.x, immutable ([releasing.md](releasing.md)); Safari, dropouts under load, latency, and a real MIDI device are still unverified, so M3 and v1.0.0 are not claimed done on that alone; M4 is deferred to v2, not claimed. M2 is not done
either.** This
specification describes what
v1.0.0 will do, so that milestones, formats, and tests have a target.
Where a detail is not yet
decided, this document says so rather than inventing it.

Milestones and acceptance criteria: [MILESTONES.md](MILESTONES.md).
Decisions and reasoning: [adr/](adr/README.md). How to work:
[../AGENTS.md](../AGENTS.md).

## 1. Goals

1. A person can open a static web page, hear an original demo song, and
   write an 8-bit chiptune pop song of their own: structured, with
   sections and chords, chip instruments, and drums that can sound real
   or electronic. For v1 that goal is exact: **one complete song
   properly made end to end with the four composition modes alone**
   (Sounds, Clips, Sections, Song; ADR 0030). Improvised performance
   is v2, beside user-imported samples, and v1 promises no part of
   it.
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

- Sounds, Clips, Sections, and Song modes over one project model: the
  composition hierarchy, mode selection at the far left, the song
  transport in Song only (ADR 0029, ADR 0030). Improvised performance
  (Loop) is a separate axis, deferred to v2; scenes are reserved
  data in the model and formats.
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
- Two original built-in demo songs, one per drum kit, as ordinary
  Kvadrat JSON: Soda Pop Heart opens a first run, Square Heart
  stands beside it in the picker, and a load asks before replacing
  edited or stored work (ADR 0025).
- Documentation: README, user guide, JSON composition guide for AI
  agents, binary format specification, ADRs.
- Static deployment, planned on Cloudflare Pages, with a build that
  also works on GitHub Pages and other plain static hosting for forks.

### Out of scope for v1.0.0

- User-imported samples (v2.0.0).
- Vocal or audio-recording tracks (not planned at all).
- Automation lanes; expression comes from note velocity and preset
  envelopes.
- The loop machine and any scene interface: performance, a separate
  axis from composition, deferred to v2 (ADR 0030).
- Real-time recording and capturing loop performance into the
  arrangement.
- Tempo and time-signature changes inside a song.
- Plug-ins, external MIDI output, collaboration, cloud storage,
  accounts.
- MIDI file import/export and external MIDI output (v1.1 candidate). MIDI
  keyboard input exists (ADR 0035): held audition in Sounds and the roll,
  and step input plain, split, or compressed for twenty-five keys, with
  the application's settings drawn as the keyboard; no real device has
  been tested, and real-time recording stays out.
- A desktop build. Ports keep it possible; v1 ships no desktop code.

## 3. Song and track model

- A project holds title and metadata, tempo, time signature, key, swing,
  sections, a chord progression, 8 tracks, clips, arrangement
  placements, scenes (reserved in v1), 256 preset slots, the selected drum kit, and
  mixer and effect settings.
- Time is normalized to ticks internally at PPQ 480 and expressed in
  bars and beats in JSON and in the UI where musicians expect them.
- Exactly 8 tracks, each with a role. At most one track is the drum
  track; a project may have none. Chip tracks play notes through a preset; the drum track plays
  drum sounds through the selected kit.
- Clips are reusable musical material belonging to a track kind. Editing
  a clip changes every placement and scene that uses it. A variation is
  a new clip, typically by duplication.
- Clips have no sound; tracks own sound (preset or kit) and belong to
  the song. Sections are reusable parts and the song is a sequence of
  their instances, per
  [ADR 0028](adr/0028-sections-are-reusable-parts.md), which supersedes
  ADR 0011. A section definition is a name, a length in bars, a
  self-contained chord lane (its first stated slot is never a
  continuation), and placements at ticks relative to the part. A
  placement has a unique id, a track, a clip, a relative start, an
  `offset` into the clip, and a played `length`. The domain allows any
  tick inside the part; snapping is UI behavior. `offset + length` is
  at most the clip length, there is no looping inside a placement, both
  ends trim, placements on one track never overlap, and a placement is
  closed inside its part: it never crosses a section boundary, though
  ring-out and effect tails may sound past one.
- An instance names a definition, an optional label, per-instance
  overrides (one track, one 1-based bar, a clip in full or silence),
  and silenced tracks, the dropped chorus. There are no real copies:
  editing a definition changes every instance. The song length is the
  sum of the sequenced parts; inserting, removing, or reordering an
  instance shifts later instances whole. At most 64 definitions, 512
  instances, 512 song bars, and 4096 definition placements; an unused
  definition is allowed and a sequenced one cannot be removed. The
  absolute timeline is a pure derived expansion (silences dropped,
  overrides cutting and resuming exactly), never stored, and the
  renderer consumes it (the deferred loop engine reads the same
  project). Section base clips exist only
  in JSON, as authoring shorthand inside a part. Chords record the
  progression as guidance; they do not silently rewrite notes, and
  there is no per-instance chord override.
- The timeline derived from placements has fixed boundary rules, the
  same in playback and in every export: a note or drum hit sounds if
  and only if its clip-relative start lies in the half-open window
  `[offset, offset + length)`; a sounding note is truncated at the
  placement end; a drum hit inside the window rings out past it; a
  note starting before `offset` is silent, even if it would have
  sustained into the window.
- Scenes group clips across tracks, at most one clip per track, and
  never affect the arrangement. In v1 they are reserved data: kept in
  the model, binary, and JSON, round-tripped unchanged, and neither
  shown, edited, nor played by the interface (ADR 0030). A clip a
  scene uses is still used, so deleting it is refused naming that
  use - and the reserved scenes can be cleared from the page, so a
  song carrying them is never stuck with a clip only a scene used.
- Notes carry position, length, pitch, and velocity. Drum hits carry
  position, sound, and accent. Swing is a project-level timing rule
  applied identically in playback and export.
- Invariants hold for every project the domain will produce: track count
  and drum track, references resolve, slots and values in range, unique
  placement, definition, and instance ids, no overlapping placements
  or overrides on a track, no placement outside its clip or its part,
  every instance naming a definition that exists.
  Illegal projects are unrepresentable or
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
- The character is the adopted middle ([ADR 0015](adr/0015-marked-dsp-kernel-and-middle-chip-character.md)):
  authentic waveforms, duties, 4-bit steps, and LFSR noise, with
  band-limited (polyBLEP) pulse edges instead of harsh high-note
  aliasing, centered pulses, a millisecond of volume smoothing
  instead of clicks, a gentle per-voice lowpass, and very high notes
  eased back. Character is typed data in the DSP with one default;
  version 1 stores none of it in the project or the formats, so a song
  sounds the same everywhere, and making it editable is a later format
  decision. All expression updates on 60 Hz frame boundaries with no
  invented interpolation. Noise pitch is an LFSR clock at sixteen
  times the note frequency; the version 1 preset has no noise-mode
  field, so long or short LFSR mode is a render character choice for
  now. There is no voice limit in the offline render: every written
  note sounds, and the limiter is the guard.
- Presets are data in the project, carried identically by binary and
  JSON, so a song sounds the same wherever it is opened and an agent can
  design sounds, not only notes.
- The preset browser and editor are built in M3: all 256 slots,
  search, and filings (a factory category only while a slot holds a
  factory preset whole, because category is catalog metadata, not
  song data; custom and empty beside them), graphical envelope
  editing as stepped SVG frames over the exact frame arrays - a drag
  paints frames as one command, pitch to ten cents, and numeric
  fields state any frame exactly, with insert, delete, and the loop
  start - waveform and base duty, arpeggio and vibrato, duplicate
  into the first empty slot, rename judged by the domain (identifier
  shape, no name twice), a clear a track references warned about
  rather than refused, and audition as the preset
  alone (ADR 0019, ADR 0021). It assigns nothing: SONG stands over
  TRACK stands over SOUND, so a track's sound is chosen on the track,
  in Song (ADR 0031), and which tracks name a slot stays stated here
  as information. No envelope zoom, multi-frame
  selection, or curve tools yet. Preset naming is original and
  descriptive.

## 5. Drums

- One drum track, edited as a rhythm machine: step sequencer, accents,
  swing, and pattern switching for fills. Built in M3 as twelve rows of
  DOM buttons: sixteenths or thirty-seconds, two bars a page, normal,
  accent, and ghost at the JSON velocities (100, 127, 55) painted or
  erased by drag, one gesture one command, patterns switched by clip,
  the song's swing as a domain command, and a sound
  auditioned through the core's own hit. The kit in the editor is the
  clip's temporary sound (ADR 0031 addendum, ADR 0054): a pattern
  opens at the project kit, through its drum track, and choosing
  the other kit in the clip frame's sound dialog states no
  command - no undo step, no autosave - hit audition and clip-only
  playback follow it, and the sampled kit is fetched and refused by
  name even where the project is electronic. The project's kit
  changes only on the drum track, in Song. The grid is a reading over a
  domain that allows any tick: a hit off the stated resolution is
  marked and listed, a custom velocity states its number, a stack its
  count, and no gesture touches a hit it did not name (ADR 0020).
  Off-grid hits are deletable but not movable there, and the page never
  follows playback under a hand.
- Two built-in kits, sampled acoustic and synthesized electronic, about
  12 sounds each with identical layouts and names. Patterns reference
  sounds, so switching kits never changes the pattern. See
  [ADR 0009](adr/0009-two-drum-kits-identical-layout.md).
- The selected kit is stored in binary and JSON.
- Bundled samples are CC0 in principle, provenance and license recorded
  individually. The kit's code exists: twelve files in
  `packages/audio-core/assets/acoustic-kit`, one stereo 16-bit PCM WAV
  at 48000 hertz per sound, named for the sound, with the names, the
  contract, and the pure assembly in the audio core and file reading in
  each shell. The binaries are prepared and committed by the maintainer
  as binary assets separately, and their source and provenance are
  recorded with them, not claimed here. A checkout without them refuses
  an acoustic render naming every missing file; a sample at the wrong
  rate, mono, empty, silent, or undecodable is refused by name rather
  than repaired quietly. The committed binaries are read by an
  asset-presence test (verification A20): exactly the twelve files,
  the manifest's SHA-256 for each, and the contract whole, so a clean
  clone with a missing or replaced sample fails there; how they sound
  is listening, not a test.
- The electronic kit is analog drum machine style synthesis, twelve
  sounds as recipe data: a pitch-enveloped sine kick with a beater
  click, a shell-and-noise snare, a clap of repeated noise bursts,
  inharmonic square clusters for hats and cymbals, rim, three toms,
  and a shaker. Drum noise is seeded white noise, not the chip LFSR,
  which chip tracks keep. A kit sound is a recipe or decoded sample
  data behind one type, so the sampled kit slots in without the
  renderer or the pattern knowing; reading files is shell work, and the
  WAV bytes parse in the pure core beside the encoder.
- v2.0.0 adds user-imported samples embedded in the binary project and a
  kit editor, with a tested format migration, beside the performance
  axis (section 7).

## 6. Mixer and effects

- Per track: volume, pan, mute, solo, and sends.
- Send delay and send reverb, with musical parameters (for example delay
  in beat divisions) where that serves the user better than raw units.
- A master limiter, so a dense arrangement does not clip on export.
- Effects are part of the pure DSP. Playback and WAV export run the same
  rendering code, including effect tails. Decided in the core: the
  delay darkens in its feedback path and 100 percent feedback maps to
  a long stable tail rather than an unstable loop; the reverb is four
  damped combs into two allpasses, size scaling length and feedback
  together; the limiter is stereo-linked, always on, ceiling 0.98,
  and a mix already under it is untouched. Swing delays an event that
  starts exactly on an odd sixteenth and touches nothing else, so
  triplets and off-grid notes stay where their author put them.
- No per-track plug-in chains, no automation lanes in v1.

## 7. Modes

Four modes in hierarchy order, small material first (ADR 0029 as
amended by ADR 0030), over one project, edits saved immediately as
commands. This hierarchy is composition: writing a fixed song, level
by level. Improvised performance - launching material live - is a
different axis, not a fifth mode and not parallel to Song, and it is
deferred to v2 (the Loop note below). Mode selection stands at
the far left of the shell's control row. The song transport (play,
stop, position, BPM) stands in Song only; Sounds, Clips, and
Sections audition their own level alone, and leaving Song stops song
playback, so nothing ever sounds invisibly. Built and
headless-checked (verification W25 to W31); nothing has been
listened to on real hardware. Two stacks meet at the song (ADR 0031):
SONG over SECTION over CLIP, and SONG over TRACK over SOUND. No screen
reaches up a stack to re-point what stands over it.

### Sounds

The 256 preset slots, where sounds are made: browser and graphical
envelope editor, save-as a named copy in an empty slot, preview of the
preset alone, which tracks name a slot stated as information. It
assigns nothing (ADR 0031).

### Clips

The clip library whole, and one clip's editor - piano roll on Canvas
for notes, step sequencer for drums - in a frame stating a temporary
sound, not saved: one source, a track, a preset, or a kit, chosen in
the frame's dialog (ADR 0054), because a clip holds no sound. The clip
loops alone, placed or not. Mouse editing plus computer-keyboard
audition and step input. One gesture is one undoable command.

### Sections

Reusable parts, each with its usage, and one part open on its relative
timeline: per-beat chords picked, clips placed at any tick inside the
part, moved, trimmed either end, duplicated, deleted, snap and zoom in
the UI where the domain allows any tick, the part looped alone. A
placement never crosses a section boundary; tails ring past it.
Editing a part changes every instance, and the screen says so.

### Song

The sequence of instances with labels and badges, and one instance's
exceptions: dropped tracks, per-bar replacements and silences, each
clearing alone. The expanded timeline displays only - section and
chord lanes, ruler seek and bar loop, mute and solo, provenance
badges, a double-click into the part. A track header is a button beside
mute and solo opening that track's sound - in a small window the
headers are two rows of chips above the timeline over a slim gutter,
a chip opening its track's sheet of mute, solo, and that same sound
(ADR 0041, docs/ui-design.md): a preset slot searched,
auditioned alone, and used as one command, empty included - the
sounds the song already plays grouped first, each stating its tracks
and the current marked, the rest under their own heading, under the
search and the filing alike - or the drum
kit, stated as the project's one kit, the one in use marked, and
auditioned by hit (ADR 0031).
Enabling a loop range brings a playhead outside it to its start; an
explicit seek past the range is never dragged back. Blocks do not drag there: an
expanded block is derived, and no gesture may guess which level it
edits. No per-instance chord override; a reharmonized final chorus is
its own part. The whole song's structure is visible without opening
clips, and editable at the level it belongs to.

### Loop: the performance axis, v2

Not a v1 mode, and not a level of the hierarchy above. Song is
composition, a fixed sequence written level by level; Loop is
improvised performance, clips and scenes launched live at the bar
while no song is being written. Two axes - compose versus perform -
and v1 ships the first; performance is v2.0.0 work, joining
user-imported samples there and displacing neither (ADR 0030). The code behind the second exists
and is tested, kept rather than deleted: a pure bar-quantized
scheduler, a grid plan, an engine landing launches, scenes, and
edits on the exact boundary sample, performance mute and solo as a
ramped gain stage never written to the project (ADR 0022 and 0023,
verification A16 to A19), and a screen that was built and
headless-checked before the deferral (ADR 0024, W15 and W16, true of
that run, not of the v1 interface). Scenes stay reserved in the model
and both formats, the demos keeping theirs, so performance returning
in v2 is an interface framed as its own axis - never a fifth tab
appended to the hierarchy - and not a format break. Its acceptance,
switches heard glitch-free on real hardware, is not claimed, and
checking a combination of clips in v1 is a part looped alone in
Sections.

### Common

The song transport - play, stop, position, BPM, and the bar loop
range - in Song only, leaving Song stopping song playback; each
other level's own audition; undo/redo;
browser autosave that can never prevent the app opening; file open,
save, import, and export through ports. Keyboard operation at the
important points, visible focus, and track colors chosen for
color-vision diversity, with color never the only carrier of meaning.

The basic editing operations a hand expects at every level
(ADR 0032): a right-click stands the surface's own menu - note, step,
clip, block, track, part, instance, ruler - fields keeping the native
one; one typed clipboard inside the song holding notes, drum hits, a
clip, blocks, an instance, or a part, cut, copy, and paste by menu and
keyboard, one gesture one command one undo, a fragment that does not
fit refused whole in words rather than pasted in part; a clip dragged
from a part's dock onto its tracks under a ghost the domain itself
judges, the sequence reordered by dragging its chips, notes and blocks
copied under Alt; and the playhead grabbable in the Song ruler,
scrubbing playing or stopped while the ruler beside it still drags the
loop range, a part and a clip cued and scrubbed by their own rulers.
No domain command or format change stands under any of it. The levels
keep their meanings throughout: a block in Song answers for its
instance, blocks paste in Sections, and the expanded timeline still
displays only.

Visual direction: dark hardware panel with constructivist red, cream,
and black; readability first; minimal explanatory text, because the UI
expresses its own state. The shell is an application, not a toolbar of
every verb (ADR 0027): a menubar (File, Edit, Song, View, Help) with
shortcuts stated in its items, and a control row with mode selection
at the far left, then that mode's controls: in Song the transport
icon buttons with tooltips, position, tempo, and loop range, beside
history, snap, and zoom. Song settings and Mixer stand in Song alone, behind that screen's own Settings button beside the sequence, one selection under it; no global menu or control-row route carries them, and leaving Song closes them (ADR 0030 addendum). One visual
language for state (ADR 0030): selection, one of many, is a connected
segmented control in an inset track with the standing choice filled;
a toggle, an independent on or off, is a standalone button with an
LED indicator, lit when on and stating `aria-pressed` - the
transport's loop and follow alone state by their icons' color, dim
or lit, in the same fixed square (ADR 0055); a plain action
is neither. The shape is the explanation, and no text in the
interface narrates it. Editing is docked; modal is for reading and for one short
question about one thing (ADR 0027). Radix unstyled primitives and Lucide icons supply the
behavior, the design tokens the whole appearance; no styled library,
no utility CSS, no state-management library.

## 8. Formats

### Binary: `.kvadrat`

Magic number, version, little-endian chunks, CRC, unknown chunks skipped
by length, strict parser returning errors as data, explicit limits,
deterministic writing, golden files per released version, and tested
migrations. The binary is canonical and exact, so it stores placements
as they are, tick starts, offsets, and lengths included. See
[ADR 0003](adr/0003-custom-chunked-binary-format.md) and
[ADR 0013](adr/0013-binary-layout-versioning-and-strings.md). The
byte-level specification is [binary-format.md](binary-format.md),
implemented in M1 as a pure encoder and decoder and published with
v1.0.0; a header states a format version and a required reader
version, and a chunk states whether the song can be read without it,
so an old reader skips what is safely ignorable and refuses what is
not, by name.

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
notes and drums as compact strings, and an arrangement stated as
section parts, base clips, and a sequence. Base clips are JSON
only. The domain's canonical arrangement is parts plus a sequence
([ADR 0028](adr/0028-sections-are-reusable-parts.md)),
so import expands base clips into a part's placements exactly,
and export folds placements back only when they are representable
that way. JSON is composition-level; the binary project is canonical
and exact, export refuses unrepresentable data by default rather
than losing it silently, and loss happens only on explicit request.
The parser, import, and export exist (export folding, refusal, and
explicit lossy export, ADR 0014), and so does the CLI below.

### CLI

`kvadrat validate`, `kvadrat json-to-binary`,
`kvadrat binary-to-json [--lossy]`, and `kvadrat render`, as a thin
shell over the pure
packages, with documented exit codes and errors on stderr. Headless
validation is what makes the AI loop below practical. It exists as of
M1 and is specified in [cli.md](cli.md): files are the output, no file
is written on refusal, a conversion never overwrites its input, loss is
explicit and reported whole, and since the M2 first slice the factory
catalog it ships is the 64 factory presets, so a JSON song may name
one or define custom presets. `render` judges JSON or binary by
content and writes WAV at a fixed 48000 hertz with no options yet,
reading the acoustic samples only where a song sounds them.

### WAV

Offline export from the same DSP as playback, so the file matches what
playback sounds like. The core renders stereo at a stated sample rate
with the limiter applied and a stated tail - two seconds by default,
for delays, reverb, and the last cymbal, or none for the song exactly -
and encodes 16-bit PCM with the canonical header. Exact frame counts
and sample consistency with the offline render are tested
([verification/audio.md](verification/audio.md), A7), the decoder that
reads kit samples is A8, and the CLI surface a user can reach today is
`kvadrat render` ([cli.md](cli.md), C5): fixed 48000 hertz, default
character, seed, and tail, no options yet. The page exports
the same WAV through the same renderer, synchronously and stated on
the screen; its download was not driven in the W8 browser check.

## 9. The AI composition loop

The intended loop, and a v1 acceptance path rather than a slogan:

1. An agent reads the JSON composition guide and the public schema.
2. It writes a song as JSON: structure, chords, clips, drums, presets,
   mixer.
3. It runs `kvadrat validate` and receives either success or actionable
   errors with paths and expected values.
4. It fixes the file from those messages alone and repeats.
5. A person imports the JSON into the page, where its section base
   clips and overrides become ordinary placements, hears it, edits
   clips, parts, and the sequence freely, saves a binary
   project, and exports WAV.
6. Exported JSON goes back to an agent for revision, with stable,
   diff-friendly formatting so changes are reviewable, when the
   project is still representable in JSON. Free editing can take it
   past that, and then export refuses by default and says why,
   instead of handing the agent a similar song.

Consequences for design: error messages are user interface, examples are
validated fixtures, defaults are documented, and a whole song must be
composable in JSON alone, even though the timeline can then edit it
into arrangements JSON cannot state. Composition tooling beyond the
format itself, such as skills that write validated JSON, is later and
uncommitted.

## 10. Non-functional requirements

- **Static.** Next.js static export, no server, no accounts, no special
  hosting headers, no `SharedArrayBuffer`. Works on plain static hosting
  for forks. Audio starts after a user gesture and the UI says so.
- **Performance.** The demo song plays without dropouts on ordinary
  hardware and editing stays responsive at song scale. Numbers are
  measured and recorded at M2 rather than asserted now. (Clip and
  scene switches belong to the deferred performance axis, ADR 0030.)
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
  properties, a committed DevTools-protocol browser smoke test (ADR 0026), coverage floor 80%, English-only
  guard, documentation-comment check, CI on every pull request, actions
  pinned by full SHA, exact dependency versions with a 3-day minimum
  release age.
- **Licensing.** MIT code and demo songs, CC0 third-party assets in
  principle, provenance recorded per asset, original demo content
  (`demos/README.md`: AI-composed for this project, nothing copied,
  MIT, so a remix may be used and sold). The acoustic kit recordings are
  CC0-1.0 (Virtuosity Drums and VCSL), not MIT, with the manifest in
  `packages/audio-core/assets/acoustic-kit/README.md`. CC0 requires no
  credit, but the v1.0.0 page still carries an about or credits
  surface naming the code license, the sample sources and their CC0
  dedication, and the modifications, so users of the static build -
  who may never see the repository - can check what they may do with
  the sounds in their own music.

## 11. Acceptance for v1.0.0

v1.0.0 is done when all of the following are verified in CI and in a
real browser, on the released static build:

1. Open the static page and hear the original demo song, without
   dropouts.
2. Make one complete song end to end with the four composition modes
   alone - sounds set, clips written, parts built, the sequence with
   its exceptions - from an empty project, with undo/redo and
   autosave. This is the v1 goal the rest of the list serves.
3. Switch drum kits without the pattern changing; use mixer, delay,
   reverb, and the master limiter.
4. Work the four modes as levels: a preset, a clip, and a part each
   auditioned alone, the song transport in Song only, and leaving
   Song stopping song playback. (Launching clips and scenes is the
   performance axis, v2 beside imported samples, ADR 0030, and no part of
   this acceptance.)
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

Until then, Kvadrat is 0.x - released from v0.1.0, immutable, formats
and factory presets free to change with every change stated in the
notes ([releasing.md](releasing.md)) - and the README says which
milestone is actually done.
