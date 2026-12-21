# Security policy

Kvadrat is a static web page and a local CLI. There is no server, no
account system, and no cloud storage, and projects stay on the user's
machine. The security surface is therefore mostly file parsing:
binary projects, JSON songs, and autosaves are untrusted input, and a
corrupt or hostile file must produce a clear error, never a hang, a
blank page, or a partial project.

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub private
vulnerability reporting on this repository: the **Security** tab, then
**Report a vulnerability**. Do not open a public issue for a security
problem, and do not include a working exploit in a public place before
it is fixed.

A useful report states the version or commit, the file or input that
triggers the problem, what happens, and what should happen instead. A
minimal triggering file is worth more than a long description.

## Supported versions

Kvadrat is pre-release. Until v1.0.0, only the current `main` is
supported. This section will name supported release lines when there
are releases.

## What is already in place

- Dependabot alerts and security updates, secret scanning with push
  protection, CodeQL code scanning, and private vulnerability reporting
  are enabled on the repository.
- Dependencies are exact versions with a committed lockfile, frozen CI
  installs, and a 3-day minimum release age, fetched through the
  registry stated in `.npmrc`, with the remaining settings in
  `pnpm-workspace.yaml`. GitHub Actions are pinned
  by full commit SHA, and the default workflow token is read-only.
- Parsers are strict, limits are explicit and checked before allocation,
  and errors are data. See
  [.agents/skills/project-formats/SKILL.md](.agents/skills/project-formats/SKILL.md).
