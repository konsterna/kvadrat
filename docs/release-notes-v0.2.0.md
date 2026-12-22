# Kvadrat v0.2.0

Making songs faster: accompaniment, structure, and drum patterns are
now generated from the chords you already wrote - as ordinary,
editable clips - and the JSON format can say everything the
generator produces.

**Try it: <https://kvadrat-5fo.pages.dev>**

That is still a preview address, not the final home. **The URL will
change** when a custom domain or subdomain is put in place, and a
browser autosave belongs to an origin, so a song autosaved on the
preview will not follow you to the final address. Save `.kvadrat`
files - and a JSON export - of anything you care about. Until 1.0.0
the file formats carry no compatibility guarantee; see
**Format compatibility** below before you upgrade a song you cannot
afford to lose.

## What is new

- **Draft generation from the chord lane** (Sections, and the CLI as
  `kvadrat draft`). A section's chords become a draft band - bass,
  arpeggio, pad, and drums - in one command and one undo, in three
  styles: `technopop`, `chiptune`, and `lullaby`. The result is
  ordinary clips placed in the section, not a generated object: edit,
  move, or delete them like anything you wrote by hand. Generation is
  deterministic (the same chords and style always give the same
  clips; there is no seed and no slot machine), it never writes a
  melody - the top line stays yours - and it refuses whole rather
  than overwriting a part a track already has, unless you choose
  Replace. A part with no track to land on is refused by name.
- **Structure templates** (Song, and the CLI as `kvadrat template`).
  A new song can start from a shape instead of an empty sequence:
  `pop-form` (intro, verse, pre, chorus, verse, pre, chorus, bridge,
  dropped chorus, final chorus), `aaba` (the 32-bar standard form),
  and `technopop-form`. Parts are defined once and reused - the
  dropped chorus is the chorus instance with tracks silenced by
  override, not a new part - and the harmony is either left empty or
  filled with a suggested progression read from the project key.
  Applying a template over a song whose parts already hold placed
  clips is refused whole, by name; nothing is quietly discarded.
- **Chord tones in the piano roll.** When the clip being edited is
  placed in a part, the ruler names the chord at each beat, the rows
  that are chord tones at the note's start light up, and a note that
  starts outside the chord is shown dimmed - information, never a
  prohibition. The page and the draft generator now read harmony
  through one shared resolution in the domain, so what the roll shows
  is what generation would write.
- **A drum pattern library** (Clips, and the CLI as
  `kvadrat pattern`). Seven original patterns - four-on-the-floor,
  eight-beat, sixteen-beat, half-time, and double-time grooves, and
  one-bar and two-bar fills - insert as ordinary, unplaced drum
  clips. Patterns are stated in the twelve-sound layout shared by
  both kits, so the same clip sounds on the acoustic and the
  electronic kit, and inserting one never changes the project's kit.
  A fill is described from the end of its last bar; a meter too short
  to hold it is refused with `pattern-does-not-fit` instead of being
  truncated.
- **Paste JSON** (File menu). *Paste JSON...* opens a song from JSON
  text on the clipboard or in an agent's reply, judged by exactly the
  path a file is judged by - same size limit, same duplicate-key
  refusal, same errors, printed in the dialog one per line so the
  text can be fixed where it stands. *Copy JSON* puts the current
  song's exact JSON on the clipboard. The AI composition guide now
  carries a prompt template to hand an agent: the format essentials,
  the schema, and the instruction to return one document and take
  refusals verbatim.
- **A build stamp.** The header's right end states the version and
  the deployed commit's short revision beside it in parentheses - the
  version read from `package.json`, the revision supplied by CI from
  the commit it built. What is live is now something the page itself
  says, which the release process reads back before tagging.

## What changed

- **The Song bar states its two levels.** The song title stands on
  its own row as `Song - <title>` (it left the header; see the build
  stamp above). Below it, a labelled **Structure** strip whose blocks
  stand about half again as tall, so the shape of the song reads as
  blocks; below that, a labelled **Timeline** heading over the
  detailed timeline. Adding a section instance is a tool button that
  opens a dialog listing the parts - there is no select-plus-Add pair
  any more - and Song Settings is its icon alone.
- **Notices stand by weight.** Outcomes and refusals - *Autosave
  restored.*, a copied song, a command refused - appear as snackbars
  at the bottom of the screen and dismiss themselves. Failures that
  need action before work can continue - an autosave that could not
  be written or read, a song that cannot open, an engine failure -
  open a blocking dialog instead. The old status line carries only
  the breadcrumb and the clip being placed.
- **The tutorial teaches the 0.2.0 way.** *Twinkle Twinkle Little
  Star* still starts by making a sound from nothing, but the
  accompaniment is now drafted from the chord lane, the fill comes
  from the pattern library, and the second-song path starts from a
  structure template; Copy JSON and Paste JSON close the loop.
- **JSON can spell fine durations and velocities** - see
  **Format compatibility**. This is why the format version moved.

## What is fixed

No defect that shipped in v0.1.0 is fixed by this release. The
defects found during this cycle were in the test tooling, not in the
shipped page - a browser-smoke key event that never selected text, a
web test fixture still stating the legacy JSON version, and a lint
failure in the new format-version code - and each was fixed before
this release was cut. The small-screen Song timeline briefly lost
lanes to the taller Song bar during development; that regression was
caught by the smoke test and fixed inside the same change, and never
reached a release.

## Format compatibility

The JSON format and the binary format are versioned independently,
as Semantic Versioning pairs (`x.y`); their numbers need not match
(ADR 0049). Before 1.0, a format's minors carry **no compatibility
guarantee**: in 0.x these notes, not the version number, are where
compatibility is stated.

- **JSON format: Breaking.** Format **0.1 -> 0.2**. A document now
  states its version as the required string field `formatVersion`;
  the integer `version: 1` documents of v0.1.0 are retrospectively
  format 0.1 and are **refused, not migrated**, with
  `json-format-version-legacy`, which names the migration: re-export
  from a build that writes 0.2. To carry a 0.1 song across, open it
  in v0.1.0 and export, or add the field by hand - the content
  spelling did not change except by addition. What was added
  (ADR 0048): a duration may be a fraction of a whole note,
  `<a>/<b>n`, so lengths the generator writes - 210 ticks is
  `7/64n` - are exact JSON instead of export refusals; and a drum hit
  may carry an exact velocity suffix, `x!118`, beside the three
  plain levels. Export no longer refuses those songs, and lossy
  export no longer snaps velocities. A file written by this release
  does not open in v0.1.0: its reader refuses the `formatVersion`
  field it does not know.
- **Binary format: Breaking.** Format **integer 1 -> 0.1**. The
  header now states a semver pair (major and minor fields, with the
  semver flag set); the chunk payloads are the integer version 1
  content unchanged. A `.kvadrat` file written by v0.1.0 has the flag
  unset and is **refused, not migrated**, with `version-legacy`,
  naming the same migration: re-export from a build that writes 0.1.
  In practice: open the song in v0.1.0, export JSON, and open that
  JSON here - after giving it a `formatVersion` as above - or keep
  the v0.1.0 build for the old files. A file written by this release
  is refused by v0.1.0's reader as a version it does not know. The
  integer-era golden file is kept in the fixtures as legacy evidence,
  and its test asserts the refusal.
- **Presets: no change.** No factory preset moved in this release.

## Known issues and unverified areas

- **Safari is still unverified**: audio playback, file download, PWA
  install, and behavior with the silent switch have not been checked
  in a real Safari. Nothing in this release changes that evidence
  either way.
- **No real MIDI device has been tested.** Web MIDI input is tested
  as data; hardware, latency, and hot-plug behavior on a real device
  are unverified.
- **Dropouts and latency in long sessions are unverified.** Playback
  stability under load has not been measured.
- **The phone feel is only partly judged.** The maintainer has used
  the page on a real phone, but mode-icon learnability, Snap
  tap-cycling, the 10-pixel tap threshold, the 550 ms long-press,
  mute taking two taps through the track sheet, and the eight-lane
  fit are each still open questions with an issue of their own.
- **Generated music is a first draft, by design and by ear.** The
  maintainer auditioned draft generation and kept it; a systematic
  listening pass over every draft style and every library pattern
  has not been done, and voicings and velocities are first-pass
  choices awaiting ears. The acoustic drum kit still sits roughly
  3 dB below the electronic kit; whether to raise it is undecided.
- **The preview terms stand.** The URL will change with the custom
  domain, autosaves do not move across origins, and the production
  approval gate for deployment is intentionally off during the
  preview and is turned on before the page is called production.
- The tutorial still has no real-device screenshots.
- The CLI runs from a checkout only, as in v0.1.0.

## Verification

What was run for this release prep, stated as it happened: the
version-manifest test that holds every workspace `package.json` to
one version, with `pnpm kvadrat --version` answering
`kvadrat 0.2.0`; the targeted suites for draft generation, structure
templates, drum patterns, and paste JSON - 65 tests passing; the
English-only guard (442 files); the static build; and the browser
smoke test run locally before the pull request - all 126 checks
passing, including the paste-JSON checks and a clean console for the
whole run. The full suite with coverage, and CI on the exact commit, are
the judge per the release checklist in
[docs/releasing.md](https://github.com/konsterna/kvadrat/blob/v0.2.0/docs/releasing.md);
the deployed check (`pnpm check:deployed`) and the real-browser read
of the live page happen after merge, before the tag, and the tag is
cut only from the commit those checks pass on.

## Documentation

- Tutorial: <https://github.com/konsterna/kvadrat/blob/v0.2.0/docs/tutorial.md>
- User guide: <https://github.com/konsterna/kvadrat/blob/v0.2.0/docs/user-guide.md>
- AI composition guide: <https://github.com/konsterna/kvadrat/blob/v0.2.0/docs/ai-composition-guide.md>
- JSON format: <https://github.com/konsterna/kvadrat/blob/v0.2.0/docs/json-format.md>
- Binary format: <https://github.com/konsterna/kvadrat/blob/v0.2.0/docs/binary-format.md>
- CLI: <https://github.com/konsterna/kvadrat/blob/v0.2.0/docs/cli.md>
- Verification, and what none of it establishes:
  <https://github.com/konsterna/kvadrat/blob/v0.2.0/docs/verification/README.md>

## License

Code and the two demo songs are MIT. The acoustic drum recordings are
CC0 1.0 Universal source recordings from Virtuosity Drums and the
Versilian Community Sample Library, not MIT and not relicensed, with
per-sample provenance, processing, and checksums in the kit manifest.
CC0 requires no credit, including in music made with Kvadrat.
