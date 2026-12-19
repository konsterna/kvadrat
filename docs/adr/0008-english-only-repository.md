# ADR 0008: English-only repository

- Status: Accepted
- Date: 2026-12-19

## Context

Kvadrat is a public open-source project that expects contributors and
AI agents who do not share a first language. Mixed-language code,
comments, fixtures, and issues raise the cost of every review and make
search unreliable. The product name comes from the Russian word for a
square, which raises the specific question of script: a name that
cannot be typed, searched, or used in a package name and file extension
would be a daily friction.

## Decision

Everything in the repository is American English (American spelling): code, identifiers, comments,
documentation, test names, fixtures, commit messages, and UI strings.

- The Latin spelling Kvadrat is canonical for the product, repository,
  CLI, and `.kvadrat` extension. No other script in repository text.
- Artwork inside a logo image is the only possible exception, and it is
  not text in the repository.
- CI runs an English-only guard so this does not depend on reviewers
  noticing.
- This is a repository rule, not a statement about users. Localizing the
  UI, if it ever happens, is a new decision with its own ADR, and would
  keep code and documentation English.

## Consequences

- Any contributor or agent can read the whole repository, and search,
  lint, and documentation tooling behave predictably.
- Contributors writing in a second language carry a real cost. Plain,
  direct English in docs and reviews is part of the deal, and language
  polish is never a reason to reject a sound change.
- The name's origin is explained in words rather than shown in its
  original script. That is an accepted loss.
- Demo songs, preset names, and fixtures are English too, which the
  guard enforces without exceptions to argue about.
