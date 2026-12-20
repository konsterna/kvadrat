# ADR 0018 - Autosave is the canonical binary in localStorage

Status: Accepted, 2026-12-20

## Context

M3 owes browser autosave that can never prevent the app opening.
The stored form could be JSON, the canonical binary, or a dump of
internal structures; the store could be `localStorage` or
IndexedDB. JSON cannot represent every project the editor can make
(ADR 0014), so an autosave in JSON would refuse or lose exactly
the free placements Arrange mode exists for. A structure dump
would be a third format to version and judge. User samples do not
exist until a later version, so a project is small: notes, clips,
and presets, not audio.

## Decision

Autosave is the canonical chunked binary (ADR 0003), base64 inside
a small envelope stating its kind, version, and encoding, under
one `localStorage` key behind a narrow port. The binary parser's
CRC and version checks judge corruption; the envelope is parsed
field by field and refused by name (not text, not an autosave,
unsupported version, malformed, broken base64, binary refused).
Opening is a pure decision whose every case carries a project:
restored, first run on a fallback, or refused beside that same
fallback, so corruption cannot block opening by construction.
The stored text is left untouched until the user edits or loads
something, and a write refusal (quota, storage refused) is
returned to the screen, never swallowed.

## Consequences

No async database, no migration machinery, and autosave is exact
by reusing the format that already is. The costs, plainly:
`localStorage` is synchronous and commonly capped near five
megabytes, and base64 adds a third, so a pathological project
near the binary format's own limits could exceed quota; the
refusal is stated and file save still works. One slot only - no
project library, no autosave history. When user samples arrive,
projects stop being small and this decision is revisited, with
IndexedDB the obvious candidate and the envelope version the
seam.
