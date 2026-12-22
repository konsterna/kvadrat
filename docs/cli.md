# Kvadrat CLI

`kvadrat` validates and converts Kvadrat project files headlessly: the
thin shell over the pure formats that makes the AI composition loop of
[specification.md](specification.md) section 9 practical. It exists as
of M1, in `packages/cli`, and `render` has since joined it: a song the
CLI validates can be heard as a WAV file, through the same pure DSP
playback uses. The page opens on a built-in demo song (`demos/`,
which the CLI validates and renders like any song), and the
acoustic kit's sample binaries are committed by the
maintainer separately from the code that reads them, so a checkout
without them refuses an acoustic render by name (below) rather than
playing a different kit quietly.

## Running it

From a checkout, after `pnpm install`:

```sh
pnpm kvadrat --help
pnpm kvadrat validate song.json
pnpm kvadrat json-to-binary song.json song.kvadrat
pnpm kvadrat binary-to-json song.kvadrat song.json
pnpm kvadrat binary-to-json --lossy song.kvadrat song.json
pnpm kvadrat render song.json song.wav
pnpm kvadrat draft --section=chorus --style=chiptune song.json song.kvadrat
pnpm kvadrat template --template=pop-form --harmony=suggested song.kvadrat song2.kvadrat
```

The workspace packages publish TypeScript source and Node 24 strips
types natively, so `packages/cli/bin/kvadrat.mts` runs the sources
directly; its one job besides starting is rewriting the `.js` import
specifiers TypeScript states to the `.ts` files that stand there, only
where no `.js` file stands. That is a runner for a checkout, not
packaging. **The CLI is checkout-only in 0.x**: no published package,
no installable binary, no download in a release. Its version is the
release's version, the same one `package.json`, the application, and
the tag state ([releasing.md](releasing.md)); packaging is a decision
a later release would take and announce, not one a tag implies.

## Commands

```text
kvadrat --help
kvadrat --version
kvadrat validate <input>
kvadrat json-to-binary <input.json> <output.kvadrat>
kvadrat binary-to-json [--lossy] <input.kvadrat> <output.json>
kvadrat render <input> <output.wav>
kvadrat draft --section=<id> [--style=<style>] [--parts=<list>] [--replace] <input> <output.kvadrat>
```

- `validate` judges one file by content: a `.kvadrat` project by its
  magic bytes, a JSON song otherwise. A JSON document cannot begin with
  the magic, so the judgment is never ambiguous, and the extension is
  never consulted. Success is one line on stdout, `song.json: valid`.
- `json-to-binary` judges JSON and writes the canonical binary project.
  Every import error is reported together, in the format's own words
  ([json-format.md](json-format.md) section 10): path in the author's
  names, layer, what was found, what was expected, and the fix where one
  is obvious. An agent corrects its file from those lines alone.
- `binary-to-json` judges binary and writes JSON only where the project
  is exactly representable ([json-format.md](json-format.md) section
  11, [ADR 0014](adr/0014-json-export-exact-placement-equivalence.md)).
  Otherwise it refuses, writes no file, and lists every unrepresentable
  item. `--lossy` is the explicit request to lose data instead, never
  the default and never implied by a file name; every change it made is
  reported on stderr, and a representable project is reported as
  changed in no way. What loss cannot repair (no clips, no preset
  anywhere to name, a document past the file limit) is still refused.
- `render` judges one file by content, as `validate` does - a
  `.kvadrat` project by its magic bytes, a JSON song otherwise,
  whatever the paths are called - and writes the offline render as
  stereo 16-bit PCM WAV. It states no options, on purpose: a fixed
  48000 hertz, the default DSP character and seed, the master limiter,
  and the default two-second tail for delays, reverb, and the last
  cymbal, so the same song renders the same file everywhere. Options
  arrive when a surface needs them, as a stated decision, not as flags
  guessed now; an unknown option is a usage error today. A song that
  sounds the acoustic kit reads its twelve bundled samples (below);
  an electronic song, and an acoustic one whose drums never sound,
  read no assets at all, because the renderer itself states the need
  by refusing the unsupplied kit by name, and the shell never restates
  audibility to guess at it.

- `draft` judges one file by content and writes a draft band from one
  section's chord lane ([ADR 0043](adr/0043-a-draft-band-from-the-chord-lane.md)):
  the domain's one `generate-draft` command, so the CLI and the
  Sections dialog cannot drift. `--section=<id>` is required, because
  drafting a section nobody named would be a guess. `--style` is
  `technopop` (the default), `chiptune`, or `lullaby`; `--parts` is a
  comma list of `bass`, `arpeggio`, `pad`, and `drums`, all four by
  default. Without `--replace`, a track already holding material in
  that section refuses the whole draft by name; `--replace` replaces
  only the stated tracks' placements there and keeps the old clips.
  The output is always the canonical binary project, whatever the
  input was: the draft is ordinary clips, and a JSON representability
  question must never lose it - `binary-to-json` asks that after. The
  same input and options always write the same file; there is no seed,
  and an unknown style, part, or option is a usage error. A section
  with no chords, a voice with no track of its role, and a part past
  32 bars are exit 1, no file written.

- `pattern` judges one file by content and adds one named drum
  pattern from the library ([ADR 0046](adr/0046-a-drum-pattern-library-of-ordinary-clips.md)):
  the domain's one `add-drum-pattern` command, so the CLI and the
  Clips dialog cannot drift. `--pattern` is required - `four-on-the-floor`,
  `eight-beat`, `sixteen-beat`, `half-time`, `double-time`,
  `fill-one-bar`, or `fill-two-bars` - because adding a pattern
  nobody named would be a guess. `--name` states the clip's
  identifier, the pattern's own name by default. What lands is one
  ordinary drum clip, unplaced, in either kit: the kits share one
  layout, and the pattern names sounds, never samples. A name
  already taken, and a fill the song's meter cannot hold, are exit
  1 by name, no file written. The output is always the canonical
  binary project, for the draft's reason. The same input and
  options always write the same file; there is no seed, and an
  unknown pattern, name, or option is a usage error.

- `template` judges one file by content and writes one named
  structure template ([ADR 0044](adr/0044-structure-templates-and-visible-harmony.md)):
  the domain's one `apply-structure-template` command, so the CLI
  and the Song dialog cannot drift. `--template` is `pop-form`
  (the default), `aaba`, or `technopop-form`; `--harmony` is
  `empty` (the default) or `suggested`, the template's progression
  stated as scale degrees in the song's key, C major where it
  states none. A template writes parts and a sequence only, no
  clips; the pop form's dropped chorus is the chorus instance with
  the drum, bass, and arpeggio tracks silenced. A part already
  holding placed clips refuses the whole template by name, exit 1,
  no file written. The output is always the canonical binary
  project, for the draft's reason.

`--help` and `--version` stand alone, `-h` and `-v` are their short
spellings, a command asked for `--help` alone prints the usage, and a
bare invocation prints it too. `--lossy` belongs to `binary-to-json`
only, may stand anywhere among its arguments, and at most once. `--`
ends options, so a file may be named like a flag. Unknown commands,
unknown options, and wrong file counts are usage errors, never guesses.

## Files, streams, and exit codes

Files are the output. There is no stdin, no stdout data mode, no
inferred file name, and no format guessed from an extension: each
conversion judges the format its name states, and `validate` and
`render` judge by content, whatever the paths are
called. Both paths are always stated.

- A conversion and a render compute the whole output before writing. A refusal
  writes no file and leaves an earlier file at the output path
  untouched. The write itself is atomic, a whole file beside the
  destination renamed over it, so a failed write leaves no partial
  output either.
- An output may overwrite an earlier file, never the input. Identity is
  judged by resolved path and by device and inode, so another spelling,
  a symlink, or a hard link to the input is still the input, and the
  refusal comes before the file is read.
- Stdout carries help, the version, a `valid` verdict, and a `written`
  line per conversion or render. Stderr carries every refusal, every usage and
  I/O error, and the whole lossy report, where none of it can be
  mistaken for file content. The lossy report is printed only once the
  file it describes stands.

| Exit code | Meaning |
| --- | --- |
| 0 | Success, a lossy export that reported its changes included |
| 1 | A file was judged and refused: invalid JSON, a corrupt or newer binary, an unrepresentable project, or what loss cannot repair |
| 2 | A usage error, the same file stated as input and output, a file that could not be read or written, or acoustic kit samples missing or refused |

The distinction a script relies on: 1 is the song's fault and the
stderr lines say how to correct it; 2 is the invocation's or the file
system's. Missing kit samples are 2 for exactly that reason: the song
is not at fault for a checkout whose binaries have not landed.

## Factory presets

The CLI ships **the 64 factory presets** from `packages/audio-core`
([factory-presets.md](factory-presets.md)) as its catalog, in slot
order, since the M2 first slice. In M1 the catalog was honestly empty,
because the set did not exist and placeholder definitions would have
written fake instruments into real project files; that limit is closed.

- A JSON song may name any factory preset without defining it, this
  repository's own examples (`square-lead`, `pulse-arp`, `soft-pad`,
  `triangle-bass`) included: every valid example in
  `packages/project-format/fixtures/json/valid` validates through the
  shipped catalog, and the CLI tests state it. Import places the whole
  set in slots 0 to 63, so a track naming a factory preset plays it
  and export can name it back.
- A song may still define custom presets in `presets`, which occupy
  slots beyond the factory set and must not shadow a factory name.
  `packages/cli/fixtures/hand-written.json` is such a song, and the CLI
  tests round-trip it.
- A name that is neither factory nor custom is refused by name as an
  unknown preset, with the closest known names.
- The presets have been heard in use, with no systematic tuning pass
  over all 64. Names and slot order are the part meant to last; levels
  and decays may move during 0.x, stated in that release's notes, and a
  binary project converted today carries the preset data it was
  converted with, because presets are data in the project.

The catalog is still an injected port: `project-format` never knows
the names, M2 changed what the shell supplies and no command behavior,
and a test that injects an empty catalog still gets a factory name
refused.

## The acoustic kit samples

The twelve samples stand in `packages/audio-core/assets/acoustic-kit`,
one stereo 16-bit PCM WAV at 48000 hertz per sound, each named for its
sound (`kick.wav`, `snare.wav`, `clap.wav`, `rim.wav`, `hat.wav`,
`open-hat.wav`, `tom-high.wav`, `tom-mid.wav`, `tom-low.wav`,
`crash.wav`, `ride.wav`, `shaker.wav`). The names and the contract are
the audio core's data (`ACOUSTIC_KIT_ASSETS`), never restated in a
shell. The process shell resolves the directory from the audio-core
package itself - its entry point states where the package is, and the
assets stand beside its sources - not from the working directory, so
the CLI renders the same kit wherever it is run from; a package that
cannot be resolved falls back to the checkout layout beside the CLI,
and neither case crashes a command that needs no kit.

The binaries are prepared and committed by the maintainer as binary
assets, with provenance recorded per asset, separately from the code
that reads them; this document does not claim they have landed in any
given checkout. What a checkout without them does is stated behavior,
not an accident:

- Every unreadable sample is named at once, with the system's reason,
  and no file is written. Twelve missing samples are one message, not
  twelve runs.
- A sample that stands but breaks the contract is refused by the pure
  assembly in its own words: undecodable, recorded at a rate that is
  not 48000, mono, empty, or all silence. The renderer could resample
  a 44.1 kHz file; a bundled asset at the wrong rate is a preparation
  mistake, and refusing it at load is how it is caught before anyone
  hears a kit that is quietly not the kit that was auditioned.
- The test suite reads no bundled binary. Synthetic WAV bytes prove
  the decoder, the assembly, and the CLI wiring, so CI is green
  before and after the binaries land - and, stated plainly, CI
  therefore does not verify the real samples at all. Their contract
  is checked at every render that sounds them, their provenance is
  recorded with them, and how they sound is an audition. An
  asset-presence test is owed once the binaries are in the repository
  ([verification/obligations.md](verification/obligations.md)); a
  conditional test that passes by skipping was refused on purpose.

## Shape

Arguments parse to a request or a usage error, both data; a file command
and the bytes it read plan to a finished invocation, one whole file to
write, or the one need a pure plan cannot meet itself, the acoustic
kit a sounding song states. Reading, writing, path identity, output,
the catalog, and the kit directory are injected ports, so the tests run
the whole CLI in process against an in-memory file system, synthetic
samples included. `main.ts` wires the real process and file system and
owns only what a real file system can state: the atomic write, inode
identity, and where the package's assets stand. Format, domain, and
kit rules are never restated in the CLI; its messages around a refusal
are its own, and the reasons are the pure packages' renderers verbatim.
Propositions and their limits:
[verification/cli.md](verification/cli.md), C1 to C6.
