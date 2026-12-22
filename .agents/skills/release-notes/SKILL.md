---
name: release-notes
description: Write a Kvadrat release's notes - what changed, what is fixed, known issues, and the required Format compatibility section stating Breaking, Compatible, or No format change for each format. Use for every release, before the tag.
---

# Release notes

Read [AGENTS.md](../../../AGENTS.md) first; it is canonical. The
process these notes belong to is
[docs/releasing.md](../../../docs/releasing.md); the version rules
they state are [ADR 0049](../../../docs/adr/0049-format-versions-are-semver-pairs.md).

Release notes are the compatibility record. In 0.x the version number
alone does not tell whether files carry across releases - before 1.0,
format minors carry no compatibility guarantee - so the notes are
where a format change is made knowable. That is accepted and
intentional, and it makes this document load-bearing: a release whose
notes omit the format section is not ready.

## File and shape

One file per release, `docs/release-notes-v<version>.md`, written
before the tag, in this order:

1. **Title and one-line summary**: the version and what the release
   is, in one sentence a reader can repeat.
2. **What is new**: behavior a user or an agent can now do, named by
   the surface it lands on (a mode, a command, a format spelling).
3. **What changed**: behavior that existed and now works differently,
   including preset changes, preset by preset.
4. **What is fixed**: defects, each with the symptom a user would have
   seen, not the internal cause alone.
5. **Format compatibility** (required, below).
6. **Known issues and unverified areas**: stated as plainly as the
   features; what was not tested is listed, never implied.
7. **Verification**: what was actually run and seen - CI, the deployed
   check (`pnpm check:deployed`), the browser evidence - with links
   or run identifiers, not adjectives.

## Format compatibility (required section)

The section is titled exactly `## Format compatibility` and states
**each format separately** - the JSON format and the binary format
evolve independently and their versions need not match (ADR 0049).
For each format, exactly one of:

- **Breaking** - files written by an earlier release are refused or
  read differently. State the format versions on both sides, what an
  older file does in this release (a tested migration, or the exact
  refusal and its error), and what a file written by this release
  does in an older one.
- **Compatible** - the format version moved and older files still
  read, or a change landed that the rules judge compatible. State
  both versions and the evidence (the round-trip and golden tests
  that hold it).
- **No format change** - the format is byte-for-byte the same
  contract as the previous release. Say so in one line; silence is
  never allowed to mean this by itself.

A preset change is stated in this section too, beside the formats:
which factory presets moved and how, because a JSON song naming a
factory preset plays the numbers of the release that reads it
([docs/releasing.md](../../../docs/releasing.md)).

## Rules

- Write for the person deciding whether to upgrade and the agent
  reading on their behalf: file names, command names, and error
  wordings as they actually appear, never paraphrased into vagueness.
- Nothing planned is written as shipped; nothing shipped is left out
  because it is small. A defect fixed in passing is still listed.
- Write paragraphs and list items as single unwrapped lines, unlike
  the rest of the repository's prose: the notes file is published
  onto the GitHub release page as written, and the release page
  renders the file's line breaks as-is, so hard-wrapped lines show
  as broken lines there.
- American English, like everything in the repository.
- The notes are published with the release and are immutable with
  it: a correction is a new release's notes, never an edit after the
  tag.
