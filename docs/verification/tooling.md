# Verification - repository tooling

Overview and methods: [verification README](README.md).

## Repository tooling

Not product behavior: the checks that stand over the repository
itself. They are listed here because a guard nobody listed is one a
refactor can weaken without anyone noticing what was lost, and because
one of them was weaker than its decision for a while, below.

### G1

Repository text holds only printable ASCII, tab, line feed, and the em
dash (U+2014). The guard is an allowlist stated whole in
`scripts/english-guard.mts`, not a denylist of scripts: the denylist it
replaced named Japanese, Cyrillic, and Hangul, and an Arabic probe file
passed it, which was checked before it was replaced rather than
assumed. Every printable ASCII character, tab, line feed, the em dash,
and unicode data spelled as a `\u` escape pass; Arabic, Cyrillic, Han,
Hiragana, Hangul, Hebrew, Greek, an accented Latin letter, an arrow, an
en dash, a curly apostrophe, a no-break space, a zero-width space, a
byte order mark, a carriage return, a control, delete, and an astral
character are each refused with the file, 1-based line, 1-based column
in code points, character, and code point exact, every violation listed
rather than the first of a script, an astral character counting as one
column. A binary file, stated by a NUL byte, is skipped whole, and text
that is not valid UTF-8 is refused as itself rather than judged through
a replacement character. The refusal lines are asserted exact, controls
escaped. Limits, plainly: the refused space is enumerated by case, not
exhaustively over every code point; a text file holding a NUL is taken
for binary and not judged; the shell that finds the files through git,
reads them, and states the exit code is not unit tested, and is
evidenced by CI running it over the real repository and by a probe file
refused by hand; and the guard judges characters, never language, so
English spelling and American spelling remain review

**Method:** Examples

**Where:** `scripts/tests/english-guard.test.mts`;
`scripts/check-english.mts` for the shell CI runs
