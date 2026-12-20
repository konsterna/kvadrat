/**
 * The English-only guard's judgment, pure: which characters repository
 * text may hold, and what a refusal says. `check-english.mts` is the
 * shell that finds the files and prints this.
 *
 * An allowlist, not a denylist of scripts. The denylist this replaced
 * named Japanese, Cyrillic, and Hangul, so Arabic, Hebrew, Greek,
 * arrows, curly quotes, and invisible characters all passed; a list of
 * what is refused is only ever as complete as the scripts someone
 * remembered. What is permitted is stated whole here instead:
 *
 * - printable ASCII, U+0020 to U+007E;
 * - tab (U+0009) and line feed (U+000A), the ASCII whitespace text
 *   files are made of. Carriage return is not permitted:
 *   `.editorconfig` states `end_of_line = lf`, and a CRLF file should
 *   be named rather than absorbed;
 * - the em dash (U+2014), and no other typographic character. An audit
 *   of every file the guard checks, when this allowlist was written,
 *   found the em dash as the repository's only non-ASCII character, in
 *   prose comments and documentation; en dashes, arrows, curly quotes,
 *   and comparison signs are spelled in ASCII (`-`, `->`, `'`, `<=`).
 *   Permitting another character is a change to this file, with the
 *   use that needs it stated, not a character typed into a document.
 *
 * Non-English data a test genuinely needs - a WTF-8 string, an unpaired
 * surrogate, an astral title - is spelled as a `\u` escape in the
 * source, which is ASCII. That is already how the format tests state
 * it, so no file needs an exception for its data.
 */

/**
 * One thing the guard refuses, as data.
 *
 * A character refusal names its file, its 1-based line, its 1-based
 * column counted in code points (an astral character is one column, a
 * tab is one column; neither bytes nor UTF-16 units), the character
 * itself, and its code point. Text that is not valid UTF-8 is its own
 * variant: decoding it lossily would report a replacement character
 * that stands nowhere in the file.
 */
export type EnglishGuardViolation =
  | {
      readonly kind: 'unpermitted-character';
      readonly file: string;
      readonly line: number;
      readonly column: number;
      readonly character: string;
      readonly codePoint: number;
    }
  | { readonly kind: 'invalid-utf-8'; readonly file: string };

/** Whether one code point is on the allowlist stated above. */
const isPermitted = (codePoint: number): boolean =>
  codePoint === 0x09 ||
  codePoint === 0x0a ||
  (codePoint >= 0x20 && codePoint <= 0x7e) ||
  codePoint === 0x2014;

/**
 * A file's bytes as text, or the failure when they are not valid UTF-8.
 * `TextDecoder` throws for that expected failure, so it is converted
 * to data here, at the one place it can happen.
 */
const textOf = (
  bytes: Uint8Array,
): { readonly kind: 'text'; readonly text: string } | { readonly kind: 'invalid-utf-8' } => {
  try {
    return { kind: 'text', text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
  } catch {
    return { kind: 'invalid-utf-8' };
  }
};

/** Every unpermitted character in one file's text, in reading order. */
const characterViolations = (
  file: string,
  text: string,
): readonly EnglishGuardViolation[] =>
  // Splitting on the line feed is what makes a line a line; the line
  // feed itself is permitted and never judged, and a carriage return
  // stays at the end of its line, where it is reported. `Array.from`
  // walks code points, which is the unit the allowlist is stated in:
  // a grapheme segmenter would hide an unpermitted combining mark
  // inside a permitted letter, and UTF-16 units would split an astral
  // character into two halves neither of which is a character.
  text.split('\n').flatMap((lineText, lineIndex) =>
    Array.from(lineText).flatMap((character, columnIndex) => {
      const codePoint = character.codePointAt(0);
      return codePoint === undefined || isPermitted(codePoint)
        ? []
        : [
            {
              kind: 'unpermitted-character' as const,
              file,
              line: lineIndex + 1,
              column: columnIndex + 1,
              character,
              codePoint,
            },
          ];
    }),
  );

/**
 * Everything the guard refuses in one repository file.
 *
 * A NUL byte states a binary file, which is skipped whole: artwork
 * inside a logo image and the acoustic kit's samples are not text, and
 * judging their bytes as characters would refuse them for being what
 * they are. The honest limit is the same one the denylist had: a text
 * file holding a NUL is taken for binary and not judged.
 */
export const englishGuardViolations = (
  file: string,
  bytes: Uint8Array,
): readonly EnglishGuardViolation[] => {
  if (bytes.includes(0)) {
    return [];
  }
  const decoded = textOf(bytes);
  return decoded.kind === 'invalid-utf-8'
    ? [{ kind: 'invalid-utf-8', file }]
    : characterViolations(file, decoded.text);
};

/**
 * One violation as the line a person acts on.
 *
 * The character is JSON-quoted, so a control is shown escaped (`"\r"`)
 * instead of moving the terminal, and an invisible character still has
 * its code point beside it to be found by.
 */
export const formatEnglishGuardViolation = (violation: EnglishGuardViolation): string => {
  switch (violation.kind) {
    case 'unpermitted-character':
      return (
        `${violation.file}:${String(violation.line)}:${String(violation.column)}: ` +
        `character ${JSON.stringify(violation.character)} ` +
        `(U+${violation.codePoint.toString(16).toUpperCase().padStart(4, '0')}) ` +
        'is not permitted in repository text'
      );
    case 'invalid-utf-8':
      return `${violation.file}: not valid UTF-8`;
  }
};
