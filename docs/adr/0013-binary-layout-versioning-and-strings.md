# ADR 0013: Binary layout, required reader version, and WTF-8 strings

- Status: Accepted
- Date: 2026-12-20
- Note: [ADR 0028](0028-sections-are-reusable-parts.md) changed the unfrozen version 1 arrangement chunks (`SECT` definitions, `SEQU` for `PLAC`) before v1.0.0; the layout rules here stand.

## Context

ADR 0003 chose a custom chunked binary format with a magic, a version,
little-endian chunks, a CRC, unknown chunks skipped by length, limits
before allocation, and deterministic writing. Implementing it forced
decisions that are hard to reverse once a file exists in the wild, and
two of them are in tension in the earlier documents.

The first tension: unknown chunks are skipped so additive features do
not break older readers, and a newer file in older code fails with a
clear message. With one version number those cannot both be true of
the same file. User samples in v2.0.0 make it concrete. Samples in new
chunks are exactly what skipping is for, and a project whose kit
references them does not sound correctly without them, so a reader
that skipped them silently would play a different song, which this
project refuses everywhere else.

The second: the binary is exact, and a JSON title can state an unpaired
surrogate escape. The domain can therefore hold a string UTF-8 cannot
state, and encoding it as UTF-8 would replace a character silently.
The domain also bounds every count except the notes and hits inside a
clip, so no finite file limit is exact for every project the domain
can state.

## Decision

The layout in `docs/binary-format.md`. The parts that are decisions
rather than field lists:

- The header states a format version and a required reader version.
  A reader refuses a file requiring a newer reader, by name, and reads
  a newer format that requires only itself. The format version is
  still shared with JSON; the required version is binary-only, because
  chunks can be skipped and JSON fields cannot.
- A chunk flag states criticality. An unknown optional chunk is
  skipped by length; an unknown critical chunk is refused by name.
  Optional means ignoring and dropping it leaves the same song, not
  merely that this build does not recognize it. Data that changes the
  song is critical and raises the required version. Known chunks carry
  a payload version, and bytes past the last field are an error, so
  fields are never appended to a version a reader knows.
- CRC-32/ISO-HDLC per chunk and over the header, checked whole file
  before any payload is interpreted, implemented in the package with
  no dependency. One error, not a collected list: past a bad length or
  CRC there is no trustworthy offset for a second error.
- Strings are WTF-8, strictly decoded. Well-formed Unicode is UTF-8
  byte for byte; an unpaired surrogate keeps its three-byte spelling.
- Counts, lengths, and ticks are u32; code tables are stated in full in
  the format, never derived from a domain list's order; nothing is
  sorted, timestamped, or compressed in version 1.
- Encoding is an `Either`. A clip past 8192 notes or hits is refused by
  name rather than written as a file the reader would refuse. The file
  limit, 32 MiB, is coherent with the count limits, so that is the only
  encoding refusal.

## Consequences

- A future writer must classify every new chunk, and classify it
  honestly: marking song-changing data optional to keep old readers
  opening the file is the silent loss this decision exists to prevent.
  Review, not the format, catches that.
- Two version numbers are one more thing a writer can state wrongly.
  The reader judges them together, and criticality refuses a file whose
  header understates what its chunks need.
- WTF-8 is not UTF-8, and a strict UTF-8 tool will refuse a title with
  an unpaired surrogate. That title was already not well-formed
  Unicode; ordinary projects are ordinary UTF-8. The alternative was
  losing a character or refusing a project the domain accepts.
- A shell that saves must handle an encoding refusal, and a clip limit
  the domain does not have may one day belong in the domain instead, so
  an editor refuses the 8193rd note when it is written rather than
  when the project is saved. That is an M3 decision; the format bound
  stands either way.
- No compression means a maximum project is about 21 MiB of mostly
  notes. If that becomes a measured problem, compression is a new
  version with its own limits, not a flag day inside version 1.
