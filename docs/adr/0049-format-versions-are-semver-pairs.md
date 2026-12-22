# ADR 0049: Format versions are semver pairs - independent per format, no guarantee before 1.0

- Status: Accepted
- Date: 2026-12-22
- Supersedes: the shared integer version of
  [docs/json-format.md](../json-format.md) section 12 (old text) and
  [docs/binary-format.md](../binary-format.md) section 8 (old text),
  and the required-reader rule of
  [ADR 0013](0013-binary-layout-versioning-and-strings.md) in the part
  that states it

## Context

Both formats carried one shared integer version: JSON stated
`version: 1`, and the binary header stated that version plus a
required reader version. Three things pressed on it at once. The
expressiveness change of
[ADR 0048](0048-fraction-durations-and-velocity-suffixes.md) needed a
version decision that says what it is. A single shared number forced
the two formats to move together when only one changed. And the
integer said nothing about what a reader may assume: "version 2"
could mean anything, so every reader hard-coded the one version it
knew and refused the rest as "too new", which is a compatibility
policy pretending not to be one.

## Decision

Each format carries its own version as a Semantic Versioning pair,
`x.y` (major, minor):

- **JSON** states it as the required string field `formatVersion`.
  The current version is **0.2**; the integer documents are
  retrospectively format **0.1**.
- **Binary** states it as two u16 header fields, major and minor,
  with header flag bit 0 set to say the fields are a semver pair. The
  current version is **0.1**: the chunk payloads are the integer
  version 1 content unchanged, only the header's version statement
  changed. Per-chunk payload versions stay small integers; they are a
  within-format mechanism, not a format version.
- The two versions are **independent**: they need not match, and each
  evolves on its own timeline. JSON is 0.2 and binary is 0.1 today,
  and neither number says anything about the other.

The reader's judgment is one shared rule, implemented once
(`format-version.ts`) and enforced by both readers:

- Same major, major 1 or more: **compatible**, any minor.
- Different major: **incompatible** - refused, naming both versions.
- Major 0, different minor: **not guaranteed**. Until 1.0,
  compatibility between minors is not guaranteed. The reader refuses
  with a distinct error (`json-format-version-not-guaranteed`,
  `version-not-guaranteed`) that says exactly that. The wording is
  the decision: not "incompatible" (a claim nobody has established)
  and not "unknown" (a shrug), but the absence of a guarantee, which
  is the true statement about 0.x.
- A version that is not an `x.y` pair is invalid, its own error.

Legacy shapes are refused by name, not migrated silently. A JSON
document with the integer `version` field earns
`json-format-version-legacy`, which calls that shape format 0.1 and
names the migration (re-export from a build that writes 0.2). A
binary file whose semver flag is unset is judged as the integer pair
it states: an invalid pair is `invalid-version`; a valid pair is
`version-legacy`, with the same migration named. The integer-era
golden file stays in the fixtures as the legacy evidence, and its
test now asserts the refusal - the one deliberate exception to the
project-formats rule that golden files load forever, recorded here
because the refusal is the user's explicit decision, not drift.

In 0.x, the release notes are where format compatibility is made
knowable: the version number alone does not tell it, and that is
accepted and intentional. The release-notes skill makes every release
state it, per format, as Breaking, Compatible, or No format change
([docs/releasing.md](../releasing.md)).

## Consequences

- The binary header's required-reader field is retired. From 1.0 on,
  the same-major rule is what lets a newer minor file reach an older
  reader, and chunk criticality plus payload versions judge what the
  reader meets inside a compatible file; section 8 of the binary
  specification is rewritten to say so, and the v2 samples example
  with it.
- `CURRENT_FORMAT_VERSION` and the integer `version` field are gone
  from both formats. CLI `validate` and every other reader surfaces
  the same distinct errors, so an author learns which of invalid,
  incompatible, not guaranteed, or legacy their file earned.
- A future 1.0 freezes this rule set with the formats: from then on
  the number alone does tell compatibility, which is what the
  guarantee means.
