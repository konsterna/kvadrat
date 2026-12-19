/**
 * English-only guard.
 *
 * Fails when a tracked text file contains Japanese, Cyrillic, or Hangul
 * script. Kvadrat is an English-only repository (see
 * docs/adr/0008-english-only-repository.md); artwork inside a logo image
 * is the only possible exception, and binary files are skipped here.
 *
 * Allowlist: `scripts/english-guard-allowlist.txt`, one repository path
 * per line, `#` for comments. Adding a path needs a reason in the pull
 * request; the list is expected to stay empty.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const FORBIDDEN = [
  { name: 'Hiragana', pattern: /[\u3040-\u309f]/u },
  { name: 'Katakana', pattern: /[\u30a0-\u30ff\u31f0-\u31ff]/u },
  { name: 'Han', pattern: /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/u },
  { name: 'Cyrillic', pattern: /[\u0400-\u04ff\u0500-\u052f]/u },
  { name: 'Hangul', pattern: /[\u1100-\u11ff\uac00-\ud7af]/u },
];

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

const violations = files.flatMap((file) => {
  const bytes = readFileSync(file);
  if (bytes.includes(0)) {
    return [];
  }
  const text = bytes.toString('utf8');
  return FORBIDDEN.filter(({ pattern }) => pattern.test(text)).map(
    ({ name }) => `${file}: contains ${name} script`,
  );
});

if (violations.length > 0) {
  process.stderr.write(`English-only guard failed:\n${violations.join('\n')}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`English-only guard passed (${files.length} files checked).\n`);
}
