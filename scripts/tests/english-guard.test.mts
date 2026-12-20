import { describe, expect, it } from 'vitest';

import { englishGuardViolations, formatEnglishGuardViolation } from '../english-guard.mts';

/**
 * Text as the bytes a repository file carries.
 *
 * Every unpermitted character below is spelled as a `\u` escape, never
 * as itself: this test file is repository text too, and the guard it
 * tests must pass over it.
 */
const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text);

/** The violations one stated file's text earns. */
const violationsOf = (text: string): ReturnType<typeof englishGuardViolations> =>
  englishGuardViolations('docs/example.md', bytesOf(text));

describe('the English-only guard allowlist', () => {
  it('permits every printable ASCII character, tab, and line feed', () => {
    const printable = Array.from({ length: 0x7e - 0x20 + 1 }, (_unused, index) =>
      String.fromCodePoint(0x20 + index),
    ).join('');
    expect(violationsOf(`${printable}\n\tindented\n`)).toEqual([]);
  });

  it('permits the em dash, the one typographic character the repository uses', () => {
    expect(violationsOf('a clause \u2014 and another\n')).toEqual([]);
  });

  it('permits unicode data spelled as an escape, which is ASCII source', () => {
    // Tests of WTF-8 and the parsers state non-English data this way.
    expect(violationsOf("const title = '\\u00e9lan \\u{1f600} \\ud800';\n")).toEqual([]);
  });

  it.each([
    ['Arabic', '\u0645', 0x0645],
    ['Cyrillic', '\u0436', 0x0436],
    ['Han', '\u6f22', 0x6f22],
    ['Hiragana', '\u3042', 0x3042],
    ['Hangul', '\ud55c', 0xd55c],
    ['Hebrew', '\u05d0', 0x05d0],
    ['Greek', '\u03b1', 0x03b1],
    ['an accented Latin letter', '\u00e9', 0x00e9],
    ['an arrow', '\u2192', 0x2192],
    ['an en dash', '\u2013', 0x2013],
    ['a curly apostrophe', '\u2019', 0x2019],
    ['a no-break space', '\u00a0', 0x00a0],
    ['a zero-width space', '\u200b', 0x200b],
    ['a byte order mark', '\ufeff', 0xfeff],
    ['a carriage return', '\r', 0x000d],
    ['an escape control', '\u001b', 0x001b],
    ['delete', '\u007f', 0x007f],
    ['an astral character', '\u{1f600}', 0x1f600],
  ])(
    'refuses %s, naming the file, line, column, character, and code point',
    (_name, character, codePoint) => {
      expect(violationsOf(`fine\nab${character}cd\n`)).toEqual([
        {
          kind: 'unpermitted-character',
          file: 'docs/example.md',
          line: 2,
          column: 3,
          character,
          codePoint,
        },
      ]);
    },
  );

  it('lists every unpermitted character, not the first of a script', () => {
    expect(violationsOf('\u0645\u0631\nx\u6f22\n')).toEqual([
      {
        kind: 'unpermitted-character',
        file: 'docs/example.md',
        line: 1,
        column: 1,
        character: '\u0645',
        codePoint: 0x0645,
      },
      {
        kind: 'unpermitted-character',
        file: 'docs/example.md',
        line: 1,
        column: 2,
        character: '\u0631',
        codePoint: 0x0631,
      },
      {
        kind: 'unpermitted-character',
        file: 'docs/example.md',
        line: 2,
        column: 2,
        character: '\u6f22',
        codePoint: 0x6f22,
      },
    ]);
  });

  it('counts columns in code points, so an astral character is one column', () => {
    expect(
      violationsOf('a\u{1f600}b\u0645\n').map((violation) =>
        violation.kind === 'unpermitted-character' ? violation.column : 0,
      ),
    ).toEqual([2, 4]);
  });

  it('skips a binary file, stated by a NUL byte, whatever else it holds', () => {
    expect(
      englishGuardViolations(
        'packages/audio-core/assets/acoustic-kit/kick.wav',
        Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0x00, 0xd9, 0x85, 0xff]),
      ),
    ).toEqual([]);
  });

  it('refuses text that is not valid UTF-8 instead of judging a replacement', () => {
    expect(englishGuardViolations('docs/example.md', Uint8Array.from([0x61, 0xff, 0x62]))).toEqual(
      [{ kind: 'invalid-utf-8', file: 'docs/example.md' }],
    );
  });

  it('formats a character violation with its place, character, and code point', () => {
    expect(
      formatEnglishGuardViolation({
        kind: 'unpermitted-character',
        file: 'docs/example.md',
        line: 2,
        column: 3,
        character: '\u0645',
        codePoint: 0x0645,
      }),
    ).toBe(
      'docs/example.md:2:3: character "\u0645" (U+0645) is not permitted in repository text',
    );
  });

  it('escapes an unprintable character and pads a code point to four digits', () => {
    expect(
      formatEnglishGuardViolation({
        kind: 'unpermitted-character',
        file: 'docs/example.md',
        line: 1,
        column: 5,
        character: '\r',
        codePoint: 0x000d,
      }),
    ).toBe(
      'docs/example.md:1:5: character "\\r" (U+000D) is not permitted in repository text',
    );
    expect(
      formatEnglishGuardViolation({
        kind: 'unpermitted-character',
        file: 'docs/example.md',
        line: 1,
        column: 1,
        character: '\u{1f600}',
        codePoint: 0x1f600,
      }),
    ).toBe(
      'docs/example.md:1:1: character "\u{1f600}" (U+1F600) is not permitted in repository text',
    );
  });

  it('formats invalid UTF-8 as the file and the failure', () => {
    expect(formatEnglishGuardViolation({ kind: 'invalid-utf-8', file: 'docs/example.md' })).toBe(
      'docs/example.md: not valid UTF-8',
    );
  });
});
