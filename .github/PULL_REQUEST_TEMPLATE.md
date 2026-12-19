<!-- Read AGENTS.md first. One pull request is one verifiable change. -->

## The change

<!-- What this does, and which milestone it belongs to. Link the issue. -->

## Acceptance check

<!-- One or two sentences. How a reviewer can tell this is done. -->

## TDD

- RED: <!-- the failing test, and that it failed for the expected reason -->
- Tests added or changed: <!-- unit, property, golden, smoke; failure paths included -->

## Verification

- [ ] `pnpm verify` passes on this commit
- [ ] Checked in a real browser (state browser and version below), or
      not applicable and said so below
- [ ] Static build checked as plain files, if the web app changed

Browser and audio observations:

<!-- Browser, version, what was exercised, dropouts or glitches. Or "not checked". -->

## Consequences

- Formats: <!-- unchanged, or compatibility in both directions: old files in new code, new files in old code; version and migration decision -->
- Docs: <!-- specification, ADRs, skills, schema, fixtures, README updated, or why none needed -->
- Dependencies: <!-- none, or justification, exact version, license, size -->
- Assets: <!-- none, or provenance and license recorded -->

## Checklist

- [ ] Pure packages still import no React, Next.js, DOM, Web Audio, or Node I/O
- [ ] No domain rules in components, drawing code, the worklet, or CLI handlers
- [ ] ADTs over booleans, branded types, `Either`/`Option`, exhaustive matching
- [ ] No `let`, loops, classes, `any`, `as`, `!`, `enum`, barrel files, or rule suppressions
- [ ] Documentation comments on named functions, named arrows, components, public types
- [ ] English only, including tests and fixtures
- [ ] Nothing planned described as existing
- [ ] Conventional Commit messages

## Unverified or known-broken

<!-- State it plainly. "Nothing" is a claim; make sure it is true. -->
