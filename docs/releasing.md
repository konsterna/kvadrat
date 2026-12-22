# Releasing Kvadrat

How a version is chosen, checked, and published. This is the process,
not a record of one release; each release's own notes stand beside it
(`docs/release-notes-v0.1.0.md` and its successors).

## Versioning

- Releases start at **v0.1.0** and increment through **0.x**.
  `0.Y.0` is a release with new behavior, a format change, or a preset
  change; `0.Y.Z` with Z above 0 is fixes alone, with no format or
  preset change in it. A fix that turns out to need a format change is
  the next `0.Y.0`, said plainly, not a patch with a surprise in it.
- **1.0.0 is earned by acceptance, not by a date.** Its criteria stand
  in [MILESTONES.md](MILESTONES.md) and its draft notes in
  [release-notes-v1.0.0.md](release-notes-v1.0.0.md): the blockers
  there closed with evidence, Safari and dropouts under load among
  them, and the binary format frozen by that release. Shipping 0.x
  does not lower that bar and does not claim any of it.
- During 0.x the formats and the factory presets may change. **Every
  such change is stated in the release notes that makes it**, in its
  own section, never only in a commit message or a diff:
  - a format change states the version decision, what an older file
    does in the new release (a tested migration, or an explicit
    documented rejection naming the reason), and what a new file does
    in an older release. No silent break, and no file quietly read as a
    different song, at any version.
  - a factory preset change states which presets moved and how. A
    binary project carries the preset data it was made with, so saved
    songs keep their sounds; a JSON song naming a factory preset plays
    the numbers of the release that reads it, which is exactly why the
    change is announced.
  - a release with neither says so in one line, so silence is never
    ambiguous.
- **In 0.x, the version number alone does not tell format
  compatibility, and that is allowed.** The two format versions are
  semver pairs independent of the release version and of each other
  ([ADR 0049](adr/0049-format-versions-are-semver-pairs.md)), and
  before 1.0 a format's minors carry no compatibility guarantee, so
  no reader can promise what `0.2` means against `0.3` from the
  numbers alone. What makes a change knowable is the release notes:
  every release's notes carry the **Format compatibility** section
  the release-notes skill requires, stating **Breaking**,
  **Compatible**, or **No format change** for each format separately.
  From 1.0.0 the guarantee exists and the number speaks; until then
  the notes speak, and a release whose notes omit the section is not
  ready.
- The CLI runs from a checkout only until a release decides otherwise
  and says so. No published package or binary is implied by a tag.

## Immutable releases

GitHub immutable releases are enabled for this repository, and enabling
them comes **before** the first release is published, because
immutability applies to releases published while the setting is on.

- A published release's tag and assets cannot be changed, replaced, or
  deleted - not by the maintainer either. The notes are therefore
  finished before publishing, and anything meant to be an asset is
  attached before publication, not after.
- A defect in a published release is fixed in a new version. A tag is
  never moved, deleted and recreated, or reused, and a version number
  once published means that commit forever.
- If a release must be withdrawn from recommendation, the remedy is a
  new release and a plain statement in its notes and the README, not
  editing history.

Repository settings are not in the workflow files, so they are stated
here and checked by reading them back:

```sh
gh api repos/konsterna/kvadrat/immutable-releases
# must answer {"enabled":true,...} - a disabled repository answers
# 200 with "enabled":false, not an error, so read the field.
gh api --method PUT repos/konsterna/kvadrat/immutable-releases
```

An optional tag ruleset over `refs/tags/v*` (restrict updates, restrict
deletions, block force pushes, creations left open so a release can
create its tag) is defense in depth for tags that have no published
release yet; immutability alone already locks a published one.

## One version, everywhere

The version in `package.json`, the version the application shows (the
About surface), the CLI's `--version`, the release notes file name and
heading, the git tag, and the GitHub release title **must all be the
same version**. No shell restates a literal: the page and the CLI
both read the root `package.json` by JSON import, the one place the
version is stated, and every other workspace manifest carries a
meaningless `0.0.0` because its package is private and never
released separately. `scripts/tests/version.test.mts` holds the
shells to the root version and the other manifests to `0.0.0`, so a
partial bump fails the suite. The checklist below still greps for
the old version in prose.
A page that says a different version than its tag is a defect, and
under immutable releases it costs a whole version number to fix.

## Deployed before tagged, always

**A release is cut only from a commit already deployed and verified
live.** No exceptions, and no tagging first on the strength of green
CI: CI proves the commit builds and passes, not that the host serves
it, and under immutable releases a tag on a commit that never
arrived - or arrived broken, as the service worker once did on a
clean-URL host - costs a whole version number and leaves the tag
pointing at a page nobody could open.

The order is therefore fixed. The version bump and its notes merge to
`main`; the Deploy workflow deploys that exact commit and its run is
green, read by commit SHA, not by recency - a stale waiting run once
deployed the previous commit while the new one sat cancelled, so
"a deployment succeeded" is not the claim, "this SHA deployed" is.
Then the live page is checked, both ways:

- `pnpm check:deployed` - the document, `manifest.webmanifest`, and
  `sw.js` each at 200, and a script the worker precaches carrying the
  exact version in `package.json`. An older bundle still live fails
  here, by name.
- A real browser on the real URL: Credits states the version being
  released, the header's build stamp states that version with the
  deployed commit's short hash beside it, the demo plays, a reload
  still opens the page (the service worker's second visit, not only
  its first), no console errors. The script proves what the host serves; it does not hear
  anything, and never stands in for this.

Only then is the tag created, at that same SHA. If anything merges to
`main` between the deployment and the tag, the release is either the
deployed commit, targeted by its SHA in the command below, or the
newer commit goes through deployment and both checks again. There is
no third shape where the tag and the live page are different commits
and nobody said so.

## Repository description

The GitHub repository description states the product as it ships, and
is checked at each release against what the release actually is:

> 8-track chiptune DAW in the browser - compose 8-bit pop by hand or
> as validated JSON. No account, no server.

Not a loop machine: improvised performance is a separate axis planned
for v2 (ADR 0030), no Loop mode ships, and a description promising one
would be the first false sentence a visitor reads. The homepage field
may point at the preview site while it stands, and changes with the
custom domain, together with the README and
[deployment.md](deployment.md).

## Checklist

In order. A step that fails stops the release; none is skipped because
the previous release passed it.

1. **Scope and version.** The change set is on `main`, CI green on the
   exact commit to be tagged. Choose the version by the rules above,
   and confirm no tag or release of that name exists.
2. **Audit.** The build-completion audit
   ([.agents/skills/release-audit](../.agents/skills/release-audit/SKILL.md)):
   versions current within the 3-day minimum release age, dependency
   and code-scanning alerts clean or each remaining one listed with its
   reason, docs consistent with the code, and no document claiming a
   check that did not happen.
3. **Verify.** `pnpm verify` (typecheck, lint, tests with coverage,
   English-only guard, static build) and `pnpm smoke:browser` after the
   build, on a clean clone or in CI on the exact commit. The
   asset-presence test (verification A20) is part of the suite, so a
   missing or replaced acoustic sample fails here rather than for a
   listener.
4. **Real browser.** The deployment checks in
   [deployment.md](deployment.md) that this release can honestly make,
   on the real URL, and the ones it cannot make stated in the notes as
   unverified. Audio changes state how they were listened to.
5. **Version bump.** Set the version in the root `package.json` —
   the only manifest that carries one; the page and the CLI read it
   there — confirm the About surface and
   `pnpm kvadrat --version` state it, and grep the repository for the
   previous version string: every remaining hit is history (past notes,
   an ADR) or a defect to fix now.
6. **Notes.** Write `docs/release-notes-vX.Y.Z.md` in the same pull
   request as the bump: what changed, the format and preset section
   (or the one line saying neither changed), evidence stated whole,
   known limits, and anything unverified. Links in the notes are
   absolute, at the tag being released, because the same file is the
   GitHub release body, where a relative link resolves against the
   release page and breaks. No date or claim the evidence does not
   establish.
7. **Description and links.** Repository description and homepage as
   above; README status, preview URL, and documentation table true for
   this release.
8. **Immutability, read back.**
   `gh api repos/konsterna/kvadrat/immutable-releases` answers
   `"enabled":true`. Check the field, not the status code.
9. **Deploy, and verify it live.** Mandatory, in the shape stated
   above. Merge, let CI deploy that exact commit (see
   [deployment.md](deployment.md); the production approval gate is
   intentionally off during the preview and is enabled before the page
   is called production), and read the Deploy run green **at that
   SHA**. `pnpm check:deployed` passes, and a real browser confirms
   Credits states the version being released, the header's build
   stamp states it with that SHA's short hash, the demo plays, a reload
   still opens the page, and the console is clean. A failed, cancelled,
   waiting, or merely older deployment stops the release here; tagging
   a commit whose deployment is not live and checked is not a release,
   however green CI was.
10. **Publish, once.** From a checkout of the exact deployed commit -
    `HEAD` below is that SHA, confirmed, not whatever `main` has since
    become:

    ```sh
    gh release create vX.Y.Z \
      --repo konsterna/kvadrat \
      --target "$(git rev-parse HEAD)" \
      --title "Kvadrat vX.Y.Z" \
      --notes-file docs/release-notes-vX.Y.Z.md
    ```

    Assets, if a release ever has them, are named on this command or
    attached to a draft first and the draft then published; nothing is
    added after publication, because immutability refuses it.
11. **Read it back.** The release page shows the tag at the intended
    commit, the notes whole, and the immutable mark;
    `gh release verify vX.Y.Z` where the installed `gh` offers it. Open
    the deployed page once more and confirm its version still matches.
12. **Afterward.** Anything found wrong now is the next version's first
    item, stated in its notes. The tag does not move.
