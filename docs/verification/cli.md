# Verification — CLI

Overview and methods: [verification README](README.md).

## CLI

The shell of [docs/cli.md](../cli.md), judged thinly on purpose: the formats it
wraps carry B1 to B7 and J1 to J13, so what is owed here is that the
shell agrees with them, states its codes and messages as data, and
never leaves a file behind a refusal. The whole CLI runs in process
against an injected in-memory file system; no test shells out, and no
property is claimed where examples over a small stated space are the
honest check.

### C1

The hand-written song (`packages/cli/fixtures/hand-written.json`, custom
presets only) validates, converts to binary, validates as binary, converts
back to JSON that validates, and converts again to the same project, decoded
and compared whole, with the second JSON text identical to the first. This
is the M1 acceptance sentence executed at the shell, not only in the pure
packages. Limits: one song, 4/4, two sections, a `null` override, drums, and
custom presets; the generated space is J11 and B1, and a song naming factory
presets is C4, not this

**Method:** Examples

**Where:** `packages/cli/tests/cli.test.ts`

### C2

Exit codes and streams are the documented ones in every stated case: 0 with
help, version, a valid verdict, and a written line on stdout; 1 for invalid
JSON at the syntax and semantic layers, a corrupt binary, the wrong format
for a command, an unrepresentable project, and what loss cannot repair, with
the formats' renderer lines verbatim on stderr and nothing on stdout; 2 for
an unknown command, wrong file counts, an unknown or duplicated option,
`--lossy` on a command that does not state it, a flag with other arguments,
the input stated as the output, and a file that cannot be read or written.
Argument parsing is also stated as data: `--` ends options and `--lossy`
stands anywhere. Limits: messages asserted by their stated sentences and the
musical content in them, not every usage line exact, and the argument space
is enumerated by case rather than generated

**Method:** Examples

**Where:** `cli.test.ts`

### C3

No refusal writes a file, and no earlier output is touched by one: an
invalid song, the wrong format, an unrepresentable project by default, an
empty project even with `--lossy`, and a failed write each leave either no
file or the earlier bytes themselves. `--lossy` on a nudged placement writes
a song that validates and reports the one quantized placement on stderr, and
on a representable project reports no changes. The input is refused as the
output under another spelling, before it is read. Limits, stated plainly:
the in-memory port judges identity by spelling and its write cannot fail
partway, so atomicity (a whole file beside the destination, renamed) and
inode identity (symlinks and hard links) live in `main.ts`, outside the
suite; they were exercised by hand against a real file system when the CLI
landed, and CI smoke-tests the runner and a successful round trip on a real
file system, neither of which is a check of the failure cases

**Method:** Examples

**Where:** `cli.test.ts`; `packages/cli/src/main.ts` for the contract

### C4

The shipped factory catalog is the 64 factory presets in slot order, the
four names the repository examples use (`square-lead`, `pulse-arp`,
`soft-pad`, `triangle-bass`) are in it, every valid repository JSON example
(`minimal.json`, `neon-commute.json`, `odd-meter.json`) validates through
the shipped catalog with exit 0, a name that is neither factory nor custom
is refused by name as an unknown preset, and an injected empty catalog still
refuses `square-lead`, so the catalog stayed a port and M2 changed what the
shell supplies and no command behavior. This replaces the M1 C4, which
stated the empty catalog and the same example refused; the specification
changed because the set now exists, and the injected-empty case keeps the
old refusal checked. Limits: the examples are three songs, not every factory
name named in a song; the set itself (exactly 64, no name twice, slots,
categories, domain-valid) is judged in
`packages/audio-core/tests/factory-presets.test.ts`, and nothing here judges
how any preset sounds

**Method:** Examples

**Where:** `cli.test.ts`



### C5

`render` writes the offline render and states its limits as behavior:
an electronic JSON song renders to stereo 16-bit PCM at a fixed 48000
hertz with the exact song-plus-two-second-tail frame count, reading no
assets at all; the same song on the acoustic kit renders from twelve
supplied synthetic samples and is not the electronic file; a binary
project is judged by its magic whatever it is called; an acoustic
project whose drums never sound needs no assets and renders silence,
because the renderer states the need and the shell never restates
audibility. Twelve missing samples are one exit-2 message naming
every file, with an earlier output untouched; a wrong-rate and an
undecodable sample are refused together by name and reason, exit 2,
no file; the kit directory is taken as the shell states it, trailing
slash or not. An invalid song and a corrupt binary are exit 1 in the
formats' words, the input is never the output, `--lossy` and a guessed
rate flag are usage errors, a failed write is exit 2, and the usage
states the command and the fixed rate. Limits, plainly: the samples
are synthetic and the file system is memory, so nothing here verifies
the real binaries, their presence, or the process shell's directory
resolution against a real package layout - `main.ts` resolves the
assets from the audio-core entry point, and that resolution was checked
by hand against the real package, not by CI, whose smoke song sounds the acoustic
kit and would need the binaries. No render option exists to test;
fixed rate, character, seed, and tail are the stated decision

**Method:** Examples

**Where:** `cli.test.ts`; `packages/cli/src/main.ts` for the directory

CI runs the repository runner (`bin/kvadrat.mts`, Node type stripping
plus one import-specifier rewrite) over the hand-written song on a real
file system, validate and both conversions, which is a smoke test of the
runner and the shell and not the refusal and identity cases above. It
does not render: the smoke song sounds the acoustic kit, and a CI
render waits for the sample binaries rather than passing by skipping.
Nothing here verifies a published or
installed CLI, Windows paths or rename behavior, a file system that
fills or dies mid-write, or permissions and ownership of a replaced
output, which the atomic rename does not preserve. Those are stated
limits of an M1 checkout tool, and packaging owes its own propositions.

### C6

**Proposition:** `kvadrat draft` states the domain command and no
rule of its own: the whole band or the stated parts into a binary
project that decodes and revalidates, the same invocation writing the
same bytes, an occupied track exit 1 with `--replace` named and no
file, `--replace` writing, a chordless section refused by name, and
unknown styles, parts, options, duplicates, and a missing section as
usage errors.

**Method:** Examples, in process over the pure plan

**Where:** `packages/cli/tests/draft.test.ts`

Limits: the input judged here is binary; JSON input takes the same
`judgedProject` path `render` and `validate` already prove, and is not
re-proven for draft. Nothing here hears the draft (domain D1, D2).

### C7

**Proposition:** `kvadrat pattern` states the domain command and
no rule of its own: the named pattern into a binary project that
decodes and revalidates as one drum clip of the pattern's stated
bars, the same invocation writing the same bytes, `--name`
stating the clip's identifier with the pattern's own as its
default, a name already taken exit 1 by name with no file, a fill
the meter cannot hold exit 1 by name, and unknown patterns, names,
options, duplicates, and a missing pattern as usage errors.

**Method:** Examples, in process over the pure plan

**Where:** `packages/cli/tests/pattern.test.ts`

Limits: the input judged here is binary; JSON input takes the
same `judgedProject` path `render` and `validate` already prove,
and is not re-proven for pattern. Nothing here hears the pattern
(domain D6, D7).
