# AGENTS.md — canonical rules for Kvadrat

The single source of truth for how to work here, kept short on purpose:
iron rules and an index. Detail lives in the linked files and is read
when the task touches it, not by default. Tool-specific rule files
(`CLAUDE.md`, `.github/muse-instructions.md`,
`.cursor/rules/kvadrat.mdc`) are thin pointers here. If documents
disagree, this file wins for how to work, and the disagreement is a bug
to fix in the same pull request. Do not grow this file with status
narrative or restated detail; status belongs in
[docs/MILESTONES.md](docs/MILESTONES.md), decisions in
[docs/adr/](docs/adr/README.md).

## Project in one paragraph

Kvadrat is an 8-track hybrid DAW for 8-bit chiptune pop in the browser:
four composition modes (Sounds, Clips, Sections, Song), reusable clips
and section parts, one drum track among the eight, and a validated JSON
format AI agents compose through. No vocal or audio-recording track, at
any version. Improvised performance (Loop) is a separate v2 axis beside
user-imported samples, never a fifth hierarchy mode (ADR 0030). Clips
have no sound; tracks own sound. Sections are reusable parts and the
song a sequence of instances with overrides — no real copies, the
absolute timeline a pure derived expansion (ADR 0028, 0031). Scenes are
reserved data with no editor, clearable from the page. Formats: exact
chunked binary (`.kvadrat`), JSON with a public schema, WAV export.
Static first: Next.js static export, no server, a future desktop build
kept possible through ports, no desktop code in v1. MIT code and demos;
bundled assets CC0 in principle, provenance per asset. Current status,
evidence, and what is unverified: [docs/MILESTONES.md](docs/MILESTONES.md)
and README. Never describe planned work as existing, anywhere.

## Read what, when

Read the row that matches; search large files for the relevant section
instead of reading them whole.

| Task | Read first |
| --- | --- |
| Any code | [docs/conventions.md](docs/conventions.md), [docs/testing.md](docs/testing.md) |
| Domain feature | [domain-feature-tdd](.agents/skills/domain-feature-tdd/SKILL.md) |
| Binary or JSON | [project-formats](.agents/skills/project-formats/SKILL.md), the format doc it names |
| DSP, worklet, WAV | [audio-core](.agents/skills/audio-core/SKILL.md) |
| `apps/web`, UI | [web-ui](.agents/skills/web-ui/SKILL.md), touched parts of [docs/ui-design.md](docs/ui-design.md) |
| Release or audit | [release-audit](.agents/skills/release-audit/SKILL.md), [release-notes](.agents/skills/release-notes/SKILL.md) for the notes themselves, [docs/releasing.md](docs/releasing.md) |
| Deploy, PWA hosting | [docs/deployment.md](docs/deployment.md) |
| Scope or status | [docs/MILESTONES.md](docs/MILESTONES.md), [docs/specification.md](docs/specification.md) (search) |
| A past decision | [docs/adr/](docs/adr/README.md) index, then that ADR only |
| Claims and tests | [docs/verification/](docs/verification/README.md), matching category only |
| Docs only | This file and the document being changed |

## Iron rules

- Functional core, imperative shell. Pure packages (`domain`,
  `audio-core`, `project-format`) import no React, DOM, Web Audio, or
  Node I/O; time, IDs, and randomness are passed in. Shells are
  `apps/web` and `packages/cli`; domain rules never live in components,
  Canvas, the worklet shell, or CLI handlers. One immutable project
  model; every edit a command through pure `applyCommand` returning
  `Either`; undo/redo snapshots. No state library, no per-frame values
  in React state, no `SharedArrayBuffer`.
- Strict TDD with a verified RED. Never change a test to make broken
  code pass unless the specification explicitly changed, said in the
  pull request. A bug fix starts with a failing regression test.
- Illegal states unrepresentable: discriminated unions, branded types,
  parse don't validate, errors as `Either` data, absence as `Option`,
  exhaustive matching. No boolean blindness beyond an immediate
  predicate.
- Forbidden, zero tolerance: `any`, `as Type`, non-null `!`,
  `@ts-ignore` and kin, `eslint-disable`, `enum`, `namespace`, internal
  barrels, classes, `let`, loops, mutation (a hot-code exception is an
  ADR first, small, tested, marked, pure outside), coverage gaming.
  Never weaken types, lint, tests, coverage, or guards to pass.
- Regular expressions are a last resort: ready-made functions, then
  structural decomposition; a pattern only when genuinely regular,
  bounded, and clearer, its input bound stated.
- Documentation comments required as the linter enforces; meaning,
  invariants, units, failure — not the signature restated.
- American English only, everywhere, allowlist-guarded (ADR 0008):
  printable ASCII, tab, line feed, em dash. Non-English test data is a
  `\u` escape.
- pnpm only; exact versions, committed lockfile, frozen CI installs,
  3-day minimum release age, settings in `.npmrc` authoritative. Never
  bypass a too-new package or hand-edit the lockfile; a security patch
  is a maintainer decision. Prefer no new dependency; justify one in
  the pull request. Actions pinned by full SHA.
- JSON is a public composition language, never a dump of internals: no
  raw ticks or placements to make export always succeed, no section
  base clips back into the domain. Snapping is UI behavior, never a
  domain restriction. Format changes need a version decision and a
  tested migration or explicit documented rejection; in 0.x every
  format or preset change is stated in that release's notes.
- Out of scope by decision: server, accounts, cloud, collaboration,
  plug-ins, vocal/audio tracks, styled component library, utility CSS,
  effect system. Radix unstyled primitives and Lucide are the one
  exception, in ADR 0027's scope. Do not implement ahead of the current
  milestone without discussion.
- No asset without recorded provenance and license; imitate no specific
  artist, song, or commercial product. No secrets, personal data, local
  paths, or reproducible generated artifacts committed.

## Workflow

- One pull request, one verifiable change, on a branch; `main` is
  protected, CI required. Conventional Commits.
- Behavior, its documents, its skill, and its
  [verification propositions](docs/verification/README.md) change in
  the same pull request; a document made false makes the change
  incomplete. Hard-to-reverse or surprising decisions get an ADR.
- `pnpm verify` passes before done is claimed. Browser behavior is
  verified in a real browser, audio stated as listened to or measured;
  partial verification is reported as partial, defects named, honest
  limits up front. Never claim a feature, check, or browser that was
  not actually done.
- Before finishing, run the self-review at the end of
  [docs/conventions.md](docs/conventions.md).
