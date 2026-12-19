# Kvadrat CLI

`kvadrat` validates and converts Kvadrat project files headlessly: the
thin shell over the pure formats that makes the AI composition loop of
[specification.md](specification.md) section 9 practical. It exists as
of M1, in `packages/cli`. The pure DSP core and offline renderer exist
since the M2 first slice, but there is no browser playback and no
editing UI, and the CLI has no render or WAV command, so a song it
converts still cannot be heard through Kvadrat's own surfaces yet.

## Running it

From a checkout, after `pnpm install`:

```sh
pnpm kvadrat --help
pnpm kvadrat validate song.json
pnpm kvadrat json-to-binary song.json song.kvadrat
pnpm kvadrat binary-to-json song.kvadrat song.json
pnpm kvadrat binary-to-json --lossy song.kvadrat song.json
```

The workspace packages publish TypeScript source and Node 24 strips
types natively, so `packages/cli/bin/kvadrat.mjs` runs the sources
directly; its one job besides starting is rewriting the `.js` import
specifiers TypeScript states to the `.ts` files that stand there, only
where no `.js` file stands. That is a runner for a checkout, not
packaging. A published CLI, an installable binary, and a version beyond
the workspace `0.0.0` are release decisions not yet taken, and nothing
here should be read as having taken them.

## Commands

```text
kvadrat --help
kvadrat --version
kvadrat validate <input>
kvadrat json-to-binary <input.json> <output.kvadrat>
kvadrat binary-to-json [--lossy] <input.kvadrat> <output.json>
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

`--help` and `--version` stand alone, `-h` and `-v` are their short
spellings, a command asked for `--help` alone prints the usage, and a
bare invocation prints it too. `--lossy` belongs to `binary-to-json`
only, may stand anywhere among its arguments, and at most once. `--`
ends options, so a file may be named like a flag. Unknown commands,
unknown options, and wrong file counts are usage errors, never guesses.

## Files, streams, and exit codes

Files are the output. There is no stdin, no stdout data mode, no
inferred file name, and no format guessed from an extension: each
conversion judges the format its name states, whatever the paths are
called. Both paths are always stated.

- A conversion computes its whole output before writing. A refusal
  writes no file and leaves an earlier file at the output path
  untouched. The write itself is atomic, a whole file beside the
  destination renamed over it, so a failed write leaves no partial
  output either.
- An output may overwrite an earlier file, never the input. Identity is
  judged by resolved path and by device and inode, so another spelling,
  a symlink, or a hard link to the input is still the input, and the
  refusal comes before the file is read.
- Stdout carries help, the version, a `valid` verdict, and a `written`
  line per conversion. Stderr carries every refusal, every usage and
  I/O error, and the whole lossy report, where none of it can be
  mistaken for file content. The lossy report is printed only once the
  file it describes stands.

| Exit code | Meaning |
| --- | --- |
| 0 | Success, a lossy export that reported its changes included |
| 1 | A file was judged and refused: invalid JSON, a corrupt or newer binary, an unrepresentable project, or what loss cannot repair |
| 2 | A usage error, the same file stated as input and output, or a file that could not be read or written |

The distinction a script relies on: 1 is the song's fault and the
stderr lines say how to correct it; 2 is the invocation's or the file
system's.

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
- The presets are a draft for audition. Names and slot order are the
  part meant to last; levels and decays may move before v1.0.0, and a
  binary project converted today carries the preset data it was
  converted with, because presets are data in the project.

The catalog is still an injected port: `project-format` never knows
the names, M2 changed what the shell supplies and no command behavior,
and a test that injects an empty catalog still gets a factory name
refused.

## Shape

Arguments parse to a request or a usage error, both data; a file command
and the bytes it read plan to either a finished invocation or one whole
file to write. Reading, writing, path identity, output, and the catalog
are injected ports, so the tests run the whole CLI in process against an
in-memory file system. `main.ts` wires the real process and file system
and owns only what a real file system can state: the atomic write and
inode identity. Format and domain rules are never restated in the CLI;
its messages around a refusal are its own, and the reasons are the
formats' renderers verbatim. Propositions and their limits:
[verification/cli.md](verification/cli.md), C1 to C4.
