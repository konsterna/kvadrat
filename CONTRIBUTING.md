# Contributing to Kvadrat

Thank you for considering it. Kvadrat is pre-release, finishing v1.0.0
([docs/MILESTONES.md](docs/MILESTONES.md) states what remains), so the most useful contributions are small,
well-scoped, and inside the current milestone.

## Read first

1. [AGENTS.md](AGENTS.md) — the canonical rules, for humans and AI agents
   alike. This file does not repeat them.
2. [docs/MILESTONES.md](docs/MILESTONES.md) — what is current, what is
   planned, and what is explicitly out of v1.0.0.
3. [docs/specification.md](docs/specification.md) and the
   [ADRs](docs/adr/README.md) — what is being built and why.
4. The matching skill in [.agents/skills/](.agents/skills/domain-feature-tdd/SKILL.md),
   indexed from AGENTS.md.

## Before you build something

- Check the current milestone. Work ahead of it, however good, guesses at
  a model that is not settled. Open an issue with the proposal first.
- For anything larger than a small fix, open an issue describing the
  problem, the proposed change, and how it will be verified. That saves
  you building the wrong thing well.
- Out of scope by decision, not by omission: vocal and audio-recording
  tracks, plug-ins, cloud storage, accounts, collaboration, a
  state-management library, and a server. Proposals to add them need to
  argue with the ADRs, not around them.
- AI-assisted contributions are welcome and expected; this project is
  designed for them. You are still the author: read the diff, run the
  checks, and be able to explain it. Unreviewed generated output, and
  claims of verification that did not happen, will be closed.

## Development

pnpm only. No npm, npx, yarn, bun, or `pnpm dlx`, and no bypassing the
supply-chain settings (the registry in `.npmrc`; exact versions and a
3-day minimum release age in `pnpm-workspace.yaml`). If a package
version you need is too new, wait or raise it in the issue.

```sh
pnpm install
pnpm dev
pnpm verify
pnpm build
```

There is no JavaScript in the repository and no build step for the
tooling: the ESLint config, the local lint rule, the scripts, and the
CLI runner are TypeScript (`.mts`), run directly by Node's type
stripping, and typechecked and linted under the same rules as the
packages. Two things follow. Imports between those files state the
`.mts` or `.ts` file that stands there, which the root `tsconfig.json`
permits (`allowImportingTsExtensions`, there and not in
`tsconfig.base.json`, so the web app's Bundler resolution is untouched);
the packages keep stating `.js` specifiers, which the CLI runner
rewrites. And lint must be run as `pnpm lint`: ESLint loads a TypeScript
config through `jiti` by default, and this repository states ESLint's
`unstable_native_nodejs_ts_config` flag in the script instead of buying
a dependency to read one file, so a bare `eslint` run - or an editor
extension started without that flag in its ESLint arguments - will ask
for `jiti` and lint nothing.

## Making a change

- Branch from `main`. One pull request is one verifiable change; if the
  acceptance check takes more than a sentence or two, split it.
- Strict TDD: a failing test first, verified to fail for the expected
  reason, then the implementation, then refactoring. Say in the pull
  request what the RED was.
- Follow the conventions in AGENTS.md: pure packages stay pure, ADTs over
  booleans, branded types, parse don't validate, `Either` and `Option`,
  exhaustive matching, no `let`, loops, classes, `any`, `as`, `!`,
  `enum`, or barrel files, documentation comments where required.
- English only, including tests, fixtures, and commit messages.
- Conventional Commits, for example
  `feat(domain): add clip placement command`.
- Update the specification, ADRs, skills, schema, fixtures, and README in
  the same pull request as the behavior. A change that makes a document
  false is incomplete.
- New dependencies need a justification: what, why not the standard
  library or what is already here, maintenance, license, size.
- Bundled assets need recorded provenance and license before commit.
  Demo content, presets, and names are original; do not imitate a
  specific artist, song, or commercial product.

## Pull requests

Use the template. In particular, state:

- the one verifiable change and its acceptance check;
- the verified RED and the tests added;
- that `pnpm verify` passes, and what was checked in a real browser,
  which browser, or that nothing was;
- format compatibility in both directions, if formats changed;
- what remains unverified or known-broken.

CI must be green. Reviews may ask for smaller scope, more tests, or an
ADR. Plain, direct English is the house style; language polish is never
a reason to reject a sound change, and maintainers will help with wording.

## Reporting bugs and proposing features

Use the issue templates. For bugs, the smallest project file or JSON that
reproduces the problem is worth more than a long description. Please do
not file bug reports against planned features that do not exist yet;
check the README status and the milestones first.

Security problems, such as a parser that can be made to hang or exhaust
memory with a crafted file, should be reported through GitHub's private
vulnerability reporting for this repository if it is available, and
otherwise in an issue without a working exploit file attached.

## Conduct and license

Participation is covered by the [Code of Conduct](CODE_OF_CONDUCT.md).
Contributions are accepted under the [MIT License](LICENSE); bundled
assets are CC0 in principle, with provenance recorded per asset.
