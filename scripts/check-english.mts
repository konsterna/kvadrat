/**
 * English-only guard, the shell: find the repository's files, read them,
 * and print what `english-guard.mts` refuses. The allowlist itself, and
 * why it is an allowlist, stands there.
 *
 * Kvadrat is an English-only repository (see
 * docs/adr/0008-english-only-repository.md); artwork inside a logo image
 * is the only possible exception, and binary files are skipped.
 *
 * Allowlist of paths: `scripts/english-guard-allowlist.txt`, one
 * repository path per line, `#` for comments. Adding a path needs a
 * reason in the pull request; the list is expected to stay empty, and
 * a character the repository legitimately needs belongs on the
 * character allowlist in `english-guard.mts`, not in a path exception.
 *
 * Run directly by Node's type stripping, like every script here: no
 * build step and no dependency between a clone and the guard.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

import { englishGuardViolations, formatEnglishGuardViolation } from './english-guard.mts';

const allowlistPath = 'scripts/english-guard-allowlist.txt';
const allowlist = new Set(
  existsSync(allowlistPath)
    ? readFileSync(allowlistPath, 'utf8')
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line !== '' && !line.startsWith('#'))
    : [],
);

const files = execFileSync(
  'git',
  ['ls-files', '--cached', '--others', '--exclude-standard'],
  { encoding: 'utf8' },
)
  .split('\n')
  .filter((line) => line !== '' && !allowlist.has(line) && existsSync(line));

const violations = files.flatMap((file) => englishGuardViolations(file, readFileSync(file)));

if (violations.length > 0) {
  process.stderr.write(
    `English-only guard failed:\n${violations.map(formatEnglishGuardViolation).join('\n')}\n`,
  );
  process.exitCode = 1;
} else {
  process.stdout.write(`English-only guard passed (${String(files.length)} files checked).\n`);
}
