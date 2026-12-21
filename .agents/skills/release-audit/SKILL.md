---
name: release-audit
description: Audit a Kvadrat milestone, release, or claimed fix before calling it complete - versions current, docs consistent, security alerts clean, and behavior verified in the real browser. Use at M5, before any release, and whenever completion is claimed.
---

# Release and completion audit

Read [AGENTS.md](../../../AGENTS.md) first; it is canonical.

A milestone is done when its acceptance criteria pass in CI and in the
real browser, not when its code exists. This audit is how that claim is
earned. Report evidence, not impressions, and name every gap.

## 1. Acceptance criteria, literally

- Take the milestone's acceptance line from
  [docs/MILESTONES.md](../../../docs/MILESTONES.md) and break it into
  checkable items. For each: the check performed, the result, and where
  the evidence is (CI run, test name, browser and version).
- An item that was not checked is listed as not checked. Partial
  verification is reported as partial, never rounded up.
- Out-of-scope items stay out: confirm nothing from the explicit
  out-of-v1 list crept in half-built.

## 2. Clean-clone reality

- Clone fresh, or use a clean worktree with no `node_modules` and no
  build output. `pnpm install` with the committed lockfile, then
  `pnpm verify` and `pnpm build`. Local state must not be load-bearing.
- CI green on the exact commit being released, including typecheck,
  lint, tests, coverage floor, static build, English-only guard, and
  documentation-comment check.
- Serve the static export as plain files and use it. The dev server
  passing proves little about the deployed page. Check asset paths,
  refresh on a deep path, and a fork-style base path where applicable.

## 3. Real browser and real sound

- Exercise the user paths in a real browser: open, hear the demo song,
  edit, undo and redo, launch loops, save and reload a binary project,
  import an AI-written JSON song, export JSON and WAV. Only the paths
  the milestone claims, but all of those.
- State browsers and versions tested, and which were not. Audio:
  dropouts, glitches on clip or scene switch, latency, and CPU,
  measured or listened to and reported honestly.
- Keyboard-only pass over the important points, focus visibility, and a
  reduced-motion check.
- Failure paths in the browser: corrupt file, invalid JSON, old
  autosave, denied storage, audio not yet unlocked. The app must explain
  and survive, not blank-screen.

## 4. Versions and supply chain

- Node, pnpm, and dependencies: current stable within the 3-day minimum
  release age, exact versions, lockfile committed and frozen in CI.
  "Latest" is checked at audit time, not remembered.
- GitHub Actions pinned by full commit SHA, and the pinned versions are
  not stale. Dependabot is on and its open pull requests are triaged.
- No bypasses: no registry overrides, hand-edited lockfile, vendored
  tarballs, or a weakened `.npmrc` or `pnpm-workspace.yaml`. Any
  maintainer-approved exception is written down with its reason.
- Dependency and code-scanning alerts clean, or each remaining alert
  listed with why it does not apply or what will fix it. A long alert
  list discovered by the reader after release is an audit failure.

## 5. Docs tell the truth

- README status matches reality: nothing planned described as existing,
  nothing shipped left described as planned. Commands in the README are
  run, not assumed.
- Specification, milestones, ADRs, skills, JSON Schema, examples, and
  fixtures agree with the code and each other. Examples validate in CI.
- Links resolve, file paths exist, and version numbers in docs match the
  release. English only, including fixtures and test names.
- Asset provenance and licenses recorded for every bundled sample,
  font, and image. Demo content is original.

## 6. Format compatibility

- Golden files from every released format version still load. Newer-file
  in older-code behavior is the documented clear error.
- Round-trip and malformed-input properties pass. Exported JSON from the
  released build validates against the released schema.
- [docs/verification/](../../../docs/verification/README.md) is audited as a
  claim list, not read as decoration: every proposition's test exists
  and passes, no obligation of a shipped slice is still listed as
  owed, no status says pending for work that landed or verified for
  work that did not, and the limits sections still tell the truth.
  Mutation testing and long fuzz campaigns are periodic audits rather
  than a release gate; if one was run, its survivors and
  counterexamples are reported as a list that was judged, and if none
  was run, that is stated instead of implied.

## 7. Release mechanics

- Version, tag, and release notes agree. Notes state what is new, what
  broke or changed in formats, known defects, and what was not tested.
- Deployment verified after publishing, on the public URL, in a browser
  with no local state. A green deploy job is not a working page.
- Rollback is possible: the previous static build or tag can be
  restored without data loss, and project files written by the new
  version are addressed in the notes.

## Report format

```text
Milestone / version:
Commit:
Acceptance items: checked (evidence) / failed / not checked
Clean clone and CI:
Browsers tested, audio observations:
Versions, alerts, supply chain:
Docs and links:
Format compatibility:
Known defects and unverified areas:
Verdict: complete / not complete, and what remains
```

Never present a build as complete with stale defaults, a dirty alert
list, or unverified browser behavior left for the reader to discover.
