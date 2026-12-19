# ADR 0006: No state-management library: immutable project and command ADT

- Status: Accepted
- Date: 2026-12-19

## Context

A DAW looks like a state-management problem: a large project, many
views, undo, autosave, playback. The usual answer is a store library.
But the hard parts here are not subscription plumbing. They are that
every edit must be valid, undoable, testable without a browser,
reproducible in the CLI, and safe to apply during playback. A store
library answers none of those, and it tempts domain rules into reducers
and components where only the web app can reach them. Per-frame values
such as the playhead must never go through UI state at all.

## Decision

No state-management library.

- The project is immutable domain data. Every edit is a variant of a
  command algebraic data type, applied by a pure `applyCommand`
  returning `Either<DomainError, Project>`.
- Undo/redo is a history of immutable snapshots, one entry per user
  gesture.
- React holds the current project, history, and view state, and renders.
  View state (selection, zoom, mode) is separate from the project.
- The audio engine lives outside React. The playhead and meters are read
  directly by drawing code per frame, never stored in React state.
- Failed commands surface their domain error; controls are not
  pre-disabled to hide the domain's answers.

## Consequences

- Edits are testable as pure functions, replayable in tests and the CLI,
  and identical whoever issues them: mouse, keyboard, or an AI agent
  importing JSON.
- Undo is correct by construction, at the cost of snapshot memory.
  Structural sharing from immutable updates keeps that acceptable for
  song-sized data; if measurement ever says otherwise, that is a new ADR.
- No library devtools, middleware, or ecosystem. Debugging is reading
  commands and snapshots, which the design makes easy.
- Re-render discipline is ours to keep: coarse state in React, frames
  outside it.
