# ADR 0007: Static first, Electron later via ports

- Status: Accepted
- Date: 2026-12-19

## Context

Kvadrat v1.0.0 must work as a static page: open a URL, hear the demo,
edit, save a file. No accounts, no server, no install. A desktop build
may be wanted later for file handling, latency, or offline use, but
building for desktop now would slow v1 and guess at requirements.
Ignoring desktop entirely would scatter browser file, storage, and
download APIs through the app until a port means a rewrite.

## Decision

Static first, with platform concerns behind ports.

- Next.js static export. No API routes, Server Actions, middleware, or
  runtime server features. The build works on plain static hosting,
  including forks, with no special headers.
- No `SharedArrayBuffer` dependency, to avoid cross-origin isolation
  header constraints on static hosts.
- File open and save, autosave storage, download, and similar concerns
  are narrow port types injected into the shell. The browser adapter is
  the v1 implementation.
- v1 ships no Electron code, no desktop configuration, and no unused
  abstraction beyond those ports. Electron is a later, uncommitted
  decision that would get its own ADR.

## Consequences

- Hosting is trivial and cheap, forks can deploy themselves, and there
  is no server to secure or pay for.
- Browser limits are v1 limits: file handling, storage quotas, audio
  latency, and autoplay rules. The UI states them plainly instead of
  failing silently.
- Ports cost a little indirection now and keep a desktop build a matter
  of new adapters rather than domain surgery.
- "Later via ports" is not a promise of a desktop build, and must not be
  described as one.
