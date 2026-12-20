import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { MAX_JSON_BYTES, MAX_JSON_DEPTH, parseJsonDocument } from '../src/json-syntax.ts';
import type { SongErrorDetail } from '../src/song-errors.ts';
import { rightOf } from './notation-fixtures.ts';

/**
 * The scanner's own specification, beside the syntax layer's examples in
 * `json-syntax.test.ts`. The error tables are characterization tests: every
 * offset, expectation, and found text below was read off the regular
 * expression tokenizer this scanner replaced, before it was replaced, so
 * the replacement had to reproduce the old errors exactly rather than
 * merely refuse the same files. Three of those behaviors are worth naming,
 * because a fresh scanner written from the JSON grammar alone would not
 * guess them. A malformed string is one invalid opening quote at its own
 * offset, however far inside it the fault sits. A number keeps only its
 * proven part, so `1e+` is the value `1` and then an unexpected `e`. And
 * a literal control character in a string is refused over the whole
 * Unicode control category, DEL and the C1 range included, where JSON
 * itself and the engine refuse only U+0000 to U+001F; the escaped
 * spelling is accepted. That last one is preserved deliberately here, as
 * the behavior authors already have, not claimed as the JSON grammar.
 *
 * The properties judge the scanner against the engine in both directions
 * the contract allows: generated valid documents spelled by hand, escapes
 * and number spellings included, read as `JSON.parse` reads them, and
 * over alphabet and mutated text the scanner never accepts what the
 * engine refuses. The converse is not claimed, because duplicate keys,
 * nesting depth, the control category above, and one-object documents are
 * refusals the engine does not make.
 */

/**
 * UTF-8 bytes of a document a test states as text.
 */
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

/**
 * The one error detail of a document that must be rejected, so a table
 * asserts the variant and its fields rather than a rendered sentence.
 */
const detailOf = (input: Uint8Array): SongErrorDetail => {
  const result = parseJsonDocument(input);
  if (E.isRight(result) || result.left.length !== 1) {
    throw new Error(`Expected one syntax error, got: ${JSON.stringify(result)}`);
  }
  return result.left[0].detail;
};

/**
 * The error detail of a rejected document stated as text.
 */
const textDetail = (text: string): SongErrorDetail => detailOf(bytes(text));

/**
 * An `invalid-json` detail as a table row states one: where, what the
 * grammar expected, and the text found there.
 */
const invalid = (offset: number, expected: string, found: string): SongErrorDetail => ({
  kind: 'invalid-json',
  offset,
  expected,
  found: O.some(found),
});

/**
 * An `invalid-json` detail for input that ran out.
 */
const ranOut = (offset: number, expected: string): SongErrorDetail => ({
  kind: 'invalid-json',
  offset,
  expected,
  found: O.none,
});

const VALUE = 'a JSON value';
const KEY = 'an object key';
const AFTER_OBJECT = '"," or "}"';
const AFTER_ARRAY = '"," or "]"';

/**
 * One characterization row: a document and the exact error it earns.
 */
type ErrorRow = readonly [string, SongErrorDetail];

describe('the scanner keeps the errors the tokenizer before it gave', () => {
  it('numbers: a proven part is kept, and the rest is the next token', () => {
    const rows: readonly ErrorRow[] = [
      // A leading zero is a whole number; the next digit starts another.
      ['{"a":01}', invalid(6, AFTER_OBJECT, '1')],
      ['{"a":-01}', invalid(7, AFTER_OBJECT, '1')],
      ['{"a":00}', invalid(6, AFTER_OBJECT, '0')],
      ['{"a":0 0}', invalid(7, AFTER_OBJECT, '0')],
      // An unproven fraction or exponent is no part of the number, so
      // the error names its first character, after the value.
      ['{"a":1.}', invalid(6, AFTER_OBJECT, '.')],
      ['{"a":1.e5}', invalid(6, AFTER_OBJECT, '.')],
      ['{"a":1..5}', invalid(6, AFTER_OBJECT, '.')],
      ['{"a":1e}', invalid(6, AFTER_OBJECT, 'e')],
      ['{"a":1e+}', invalid(6, AFTER_OBJECT, 'e')],
      ['{"a":1e++5}', invalid(6, AFTER_OBJECT, 'e')],
      ['{"a":1e--5}', invalid(6, AFTER_OBJECT, 'e')],
      ['{"a":1ee5}', invalid(6, AFTER_OBJECT, 'e')],
      ['{"a":1e+ }', invalid(6, AFTER_OBJECT, 'e')],
      ['{"a":1.5.5}', invalid(8, AFTER_OBJECT, '.')],
      ['{"a":1e5.5}', invalid(8, AFTER_OBJECT, '.')],
      ['{"a":1x}', invalid(6, AFTER_OBJECT, 'x')],
      ['{"a":0x1}', invalid(6, AFTER_OBJECT, 'x')],
      // A letter that spells a literal after a number is that literal.
      ['{"a":1true}', invalid(6, AFTER_OBJECT, 'true')],
      // No digit after a minus, and no other sign or leading point: the
      // first character alone is invalid, where a value was expected.
      ['{"a":-.5}', invalid(5, VALUE, '-')],
      ['{"a":-x}', invalid(5, VALUE, '-')],
      ['{"a":--5}', invalid(5, VALUE, '-')],
      ['{"a":-', invalid(5, VALUE, '-')],
      ['{"a":+1}', invalid(5, VALUE, '+')],
      ['{"a":.5}', invalid(5, VALUE, '.')],
      ['{"a":NaN}', invalid(5, VALUE, 'N')],
      ['{"a":Infinity}', invalid(5, VALUE, 'I')],
    ];
    rows.forEach(([text, detail]) => {
      expect(textDetail(text), text).toEqual(detail);
    });
  });

  it('numbers: every JSON spelling reads as the engine reads it', () => {
    expect(
      rightOf(
        parseJsonDocument(
          bytes(
            '{"a":-0,"b":0e0,"c":1E+007,"d":1e-999,"e":123.456e-7,' +
              '"f":9007199254740993,"g":0.1,"h":-12.50E-2}',
          ),
        ),
      ),
    ).toEqual({
      a: -0,
      b: 0,
      c: 10000000,
      d: 0,
      e: 0.0000123456,
      f: 9007199254740992,
      g: 0.1,
      h: -0.125,
    });
    // Past the double range is the engine's infinity, judged by the
    // structural layer's ranges later, not a syntax error here.
    expect(rightOf(parseJsonDocument(bytes('{"a":1e999}')))).toEqual({ a: Infinity });
  });

  it('literals: a whole word, or its first character alone', () => {
    const rows: readonly ErrorRow[] = [
      ['{"a":tru}', invalid(5, VALUE, 't')],
      ['{"a":tr}', invalid(5, VALUE, 't')],
      ['{"a":t}', invalid(5, VALUE, 't')],
      ['{"a":nul}', invalid(5, VALUE, 'n')],
      ['{"a":fals}', invalid(5, VALUE, 'f')],
      ['{"a":True}', invalid(5, VALUE, 'T')],
      ['{"a":TRUE}', invalid(5, VALUE, 'T')],
      ['{"a":truex}', invalid(9, AFTER_OBJECT, 'x')],
      ['{"a":truefalse}', invalid(9, AFTER_OBJECT, 'false')],
      ['{"a":nullx}', invalid(9, AFTER_OBJECT, 'x')],
      ['{"a":nulll}', invalid(9, AFTER_OBJECT, 'l')],
      ['{"a":falsey}', invalid(10, AFTER_OBJECT, 'y')],
      ['{"a":true', ranOut(9, AFTER_OBJECT)],
    ];
    rows.forEach(([text, detail]) => {
      expect(textDetail(text), text).toEqual(detail);
    });
  });

  it('strings: any fault inside is the opening quote, at its offset', () => {
    const quote = invalid(5, VALUE, '"');
    const texts: readonly string[] = [
      '{"a":"unterminated}',
      '{"a":"\\q"}',
      '{"a":"\\x41"}',
      '{"a":"\\u12"}',
      '{"a":"\\u12xz"}',
      '{"a":"\\u004g"}',
      '{"a":"\\u"}',
      '{"a":"\\',
      '{"a":"\\u12',
      '{"a":"tab\there"}',
      '{"a":"nl\nhere"}',
      '{"a":"\u0000"}',
      // The whole control category, not only what JSON refuses: DEL and
      // a C1 control, written literally. The engine accepts both.
      '{"a":"del\u007fhere"}',
      '{"a":"c1\u0085here"}',
      '{"a":"\u009f"}',
    ];
    texts.forEach((text) => {
      expect(textDetail(text), JSON.stringify(text)).toEqual(quote);
    });
    expect(textDetail("{'a':1}")).toEqual(invalid(1, KEY, "'"));
    expect(textDetail('{"a":"x" "y"}')).toEqual(invalid(9, AFTER_OBJECT, '"y"'));
  });

  it('strings: escapes, lone surrogates, and astral text are the engine value', () => {
    expect(
      rightOf(
        parseJsonDocument(
          bytes(
            '{"a":"\\/\\\\\\"\\b\\f\\n\\r\\t","b":"\\ud800","c":"\\udc00\\ud800","d":"\\u007f\\u0085",' +
              '"e":"\\u0000","f":"\u{1d11e}","g":"\ufeff","h":"\\u00E9\\u00e9"}',
          ),
        ),
      ),
    ).toEqual({
      a: '/\\"\b\f\n\r\t',
      b: '\ud800',
      c: '\udc00\ud800',
      d: '\u007f\u0085',
      e: '\u0000',
      f: '\u{1d11e}',
      g: '\ufeff',
      h: '\u00e9\u00e9',
    });
  });

  it('whitespace is the four JSON characters, and an invalid character is a code point', () => {
    expect(rightOf(parseJsonDocument(bytes(' \t\n\r {"a" : 1 } \t\n\r')))).toEqual({ a: 1 });
    const rows: readonly ErrorRow[] = [
      // An astral character is found whole, never half a surrogate pair.
      ['\u{1f600}', invalid(0, VALUE, '\u{1f600}')],
      ['{"a":\u{1f600}}', invalid(5, VALUE, '\u{1f600}')],
      ['{"a":\u00a01}', invalid(5, VALUE, '\u00a0')],
      ['{"a":\u000b1}', invalid(5, VALUE, '\u000b')],
      ['{"a":\u000c1}', invalid(5, VALUE, '\u000c')],
      ['{"a":\ufeff1}', invalid(5, VALUE, '\ufeff')],
      ['', ranOut(0, VALUE)],
      ['   ', ranOut(3, VALUE)],
      ['\t\n', ranOut(2, VALUE)],
    ];
    rows.forEach(([text, detail]) => {
      expect(textDetail(text), JSON.stringify(text)).toEqual(detail);
    });
  });

  it('content after the document, whatever shape it takes', () => {
    const rows: readonly (readonly [string, number])[] = [
      ['{} x', 3],
      ['{} "unterminated', 3],
      ['[] []', 3],
      ['{} 01', 3],
      ['{}{}', 2],
      ['{} ,', 3],
      ['1 2', 2],
      ['{} 1e+', 3],
      ['{} -', 3],
      ['{} tru', 3],
    ];
    rows.forEach(([text, offset]) => {
      expect(textDetail(text), text).toEqual({ kind: 'trailing-content', offset });
    });
  });

  it('duplicate keys: escape twins, document order, and when they are judged', () => {
    const rows: readonly ErrorRow[] = [
      ['{"a":1,"\\u0061":2}', { kind: 'duplicate-key', key: 'a', offset: 7 }],
      ['{"\\u0061":1,"a":2}', { kind: 'duplicate-key', key: 'a', offset: 12 }],
      // The earliest second statement, not the first key alphabetically.
      ['{"b":1,"a":2,"b":3,"a":4}', { kind: 'duplicate-key', key: 'b', offset: 13 }],
      ['{"":1,"":2}', { kind: 'duplicate-key', key: '', offset: 6 }],
      ['{"__proto__":1,"__proto__":2}', { kind: 'duplicate-key', key: '__proto__', offset: 15 }],
      // An inner object closes, and is judged, before the outer one.
      ['{"x":{"a":1,"a":2},"x":3}', { kind: 'duplicate-key', key: 'a', offset: 12 }],
      // Judged on the closing brace: a grammar error before it wins, an
      // unclosed object is never judged, and garbage after it loses.
      ['{"a":1,"a":}', invalid(11, VALUE, '}')],
      ['{"a":1,"a":2', ranOut(12, AFTER_OBJECT)],
      ['{"a":1,"a":2} garbage', { kind: 'duplicate-key', key: 'a', offset: 7 }],
    ];
    rows.forEach(([text, detail]) => {
      expect(textDetail(text), text).toEqual(detail);
    });
  });

  it('grammar and running out of input, at the exact offset', () => {
    const rows: readonly ErrorRow[] = [
      ['{', ranOut(1, KEY)],
      ['{"a"', ranOut(4, '":"')],
      ['{"a":', ranOut(5, VALUE)],
      ['{"a":1', ranOut(6, AFTER_OBJECT)],
      ['{"a":1,', ranOut(7, KEY)],
      ['[1,', ranOut(3, VALUE)],
      ['{1:2}', invalid(1, KEY, '1')],
      ['{true:1}', invalid(1, KEY, 'true')],
      ['{null:1}', invalid(1, KEY, 'null')],
      ['[,]', invalid(1, VALUE, ',')],
      ['[1,,2]', invalid(3, VALUE, ',')],
      ['{"a":1,}', invalid(7, KEY, '}')],
      ['{"a"::1}', invalid(5, VALUE, ':')],
      ['{"a",1}', invalid(4, '":"', ',')],
      ['{"a":1 "b":2}', invalid(7, AFTER_OBJECT, '"b"')],
      ['}', invalid(0, VALUE, '}')],
      [']', invalid(0, VALUE, ']')],
      [':', invalid(0, VALUE, ':')],
      [',', invalid(0, VALUE, ',')],
      ['{"a":]}', invalid(5, VALUE, ']')],
      ['{"a":[}}', invalid(6, VALUE, '}')],
      ['{"a":1]', invalid(6, AFTER_OBJECT, ']')],
      ['[1}', invalid(2, AFTER_ARRAY, '}')],
      // A long token is found truncated to 24 characters and an ellipsis;
      // one of exactly 24 is found whole.
      [
        '{"a":1 "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"}',
        invalid(7, AFTER_OBJECT, '"xxxxxxxxxxxxxxxxxxxxxxx...'),
      ],
      [
        '{"a":1 123456789012345678901234567890}',
        invalid(7, AFTER_OBJECT, '123456789012345678901234...'),
      ],
      ['{"a":1 "xxxxxxxxxxxxxxxxxxxxxx"}', invalid(7, AFTER_OBJECT, '"xxxxxxxxxxxxxxxxxxxxxx"')],
      ['123', { kind: 'document-not-object', found: 'a number' }],
      ['-0.5e2', { kind: 'document-not-object', found: 'a number' }],
      ['true', { kind: 'document-not-object', found: 'a boolean' }],
      ['"x"', { kind: 'document-not-object', found: 'a string' }],
      ['null', { kind: 'document-not-object', found: 'null' }],
      ['[]', { kind: 'document-not-object', found: 'an array' }],
    ];
    rows.forEach(([text, detail]) => {
      expect(textDetail(text), text).toEqual(detail);
    });
  });

  it('nesting at the boundary, counted from the document', () => {
    expect(MAX_JSON_DEPTH).toBe(64);
    // The root object and 63 arrays is the deepest a song may nest.
    expect(E.isRight(parseJsonDocument(bytes(`{"a":${'['.repeat(63)}${']'.repeat(63)}}`)))).toBe(
      true,
    );
    expect(textDetail(`{"a":${'['.repeat(64)}${']'.repeat(64)}}`)).toEqual({
      kind: 'nesting-too-deep',
      offset: 68,
      maxDepth: 64,
    });
    expect(textDetail('['.repeat(65))).toEqual({
      kind: 'nesting-too-deep',
      offset: 64,
      maxDepth: 64,
    });
    // Depth 64 exactly is a document, refused only for not being an object.
    expect(textDetail(`${'['.repeat(64)}${']'.repeat(64)}`)).toEqual({
      kind: 'document-not-object',
      found: 'an array',
    });
    expect(textDetail(`{"a":${'['.repeat(63)}x`)).toEqual(invalid(68, VALUE, 'x'));
  });

  it('byte order marks and UTF-8, before any scanning', () => {
    const bom = [0xef, 0xbb, 0xbf];
    // Offsets count the decoded text after the mark an editor wrote.
    expect(detailOf(new Uint8Array([...bom, ...bytes('{"a":01}')]))).toEqual(
      invalid(6, AFTER_OBJECT, '1'),
    );
    expect(detailOf(new Uint8Array(bom))).toEqual(ranOut(0, VALUE));
    // A second mark is an ordinary invalid character.
    expect(detailOf(new Uint8Array([...bom, ...bom, ...bytes('{}')]))).toEqual(
      invalid(0, VALUE, '\ufeff'),
    );
    // Overlong, a UTF-8 surrogate, and a truncated sequence.
    const notUtf8: readonly (readonly number[])[] = [
      [0x7b, 0xc0, 0xaf, 0x7d],
      [0x7b, 0xed, 0xa0, 0x80, 0x7d],
      [0x7b, 0xe2, 0x82],
    ];
    notUtf8.forEach((input) => {
      expect(detailOf(new Uint8Array(input))).toEqual({ kind: 'invalid-utf8' });
    });
  });

  // Large and hostile input, one stated input per test: each answers
  // without a stack to exhaust, and none needs a timeout beyond the
  // default on a small parallel runner, which the bundled form did
  // under coverage on a shared virtual machine (5.9 seconds).
  it('a file at the limit exactly, one long string', () => {
    const atLimit = bytes(`{"a":"${'x'.repeat(MAX_JSON_BYTES - 8)}"}`);
    expect(atLimit).toHaveLength(MAX_JSON_BYTES);
    expect(E.isRight(parseJsonDocument(atLimit))).toBe(true);
  });

  it('unterminated escaped quotes are the one opening quote', () => {
    // 256 KiB of unterminated escaped quotes: the fault is still the
    // opening quote, and nothing rescans the string per quote. The
    // pattern this replaced needed seconds at 64 KiB here, rescanning
    // from every quote; measured outside the suite, never timed in it.
    const hostile = `{"a":"${'\\"a'.repeat(87381)}`;
    expect(textDetail(hostile)).toEqual(invalid(5, VALUE, '"'));
  });

  it('depth is refused at its own offset, however many brackets follow', () => {
    expect(textDetail(`{"a":${'['.repeat(256 * 1024)}`)).toEqual({
      kind: 'nesting-too-deep',
      offset: 68,
      maxDepth: 64,
    });
  });

  it('256 KiB of whitespace after a document is still that document', () => {
    expect(rightOf(parseJsonDocument(bytes(`{"a":1}${' '.repeat(256 * 1024)}`)))).toEqual({
      a: 1,
    });
  });

  it('token-dense and key-dense documents are values, not call stacks', () => {
    const dense = rightOf(parseJsonDocument(bytes(`{"a":[0${',0'.repeat(65535)}]}`)));
    expect(Array.isArray(dense['a']) ? dense['a'].length : 0).toBe(65536);
    const fields = Array.from({ length: 10000 }, (_unused, index) => `"k${String(index)}":0`)
      .join(',');
    expect(Object.keys(rightOf(parseJsonDocument(bytes(`{${fields}}`))))).toHaveLength(10000);
    expect(textDetail(`{${fields},"k9999":1}`)).toEqual({
      kind: 'duplicate-key',
      key: 'k9999',
      offset: fields.length + 2,
    });
  });
});

/**
 * The decimal digits, zero first.
 */
const DIGITS: readonly string[] = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

/**
 * The hexadecimal digits, both cases.
 */
const HEX_DIGITS: readonly string[] = [
  ...DIGITS,
  'a', 'b', 'c', 'd', 'e', 'f', 'A', 'B', 'C', 'D', 'E', 'F',
];

/**
 * JSON whitespace as an author might leave it, none included.
 */
const whitespace = fc.constantFrom('', ' ', '  ', '\n', '\t', '\r\n ', ' \t\n');

/**
 * A number spelled as JSON spells one, generated part by part so leading
 * zeros in an exponent, a bare zero, and both exponent signs all occur,
 * which stringifying a generated double would never produce.
 */
const numberText = fc
  .tuple(
    fc.constantFrom('', '-'),
    fc.oneof(
      fc.constant('0'),
      fc
        .tuple(
          fc.constantFrom(...DIGITS.slice(1)),
          fc.array(fc.constantFrom(...DIGITS), { maxLength: 6 }),
        )
        .map(([first, rest]) => first + rest.join('')),
    ),
    fc.oneof(
      fc.constant(''),
      fc
        .array(fc.constantFrom(...DIGITS), { minLength: 1, maxLength: 5 })
        .map((digits) => `.${digits.join('')}`),
    ),
    fc.oneof(
      fc.constant(''),
      fc
        .tuple(
          fc.constantFrom('e', 'E'),
          fc.constantFrom('', '+', '-'),
          fc.array(fc.constantFrom(...DIGITS), { minLength: 1, maxLength: 3 }),
        )
        .map(([letter, sign, digits]) => `${letter}${sign}${digits.join('')}`),
    ),
  )
  .map((parts) => parts.join(''));

/**
 * One piece of string content: plain text in and out of ASCII, every short
 * escape, a generated unicode escape (lone surrogates and controls in
 * escaped form included), and an astral character written literally. No
 * literal control character, which the tables above refuse on purpose.
 */
const stringPiece = fc.oneof(
  fc.constantFrom('clip', 'C4:8 ', '\u00e9', '\u{1d11e}', '\ufeff', 'a/b', '~!#$'),
  fc.constantFrom('\\"', '\\\\', '\\/', '\\b', '\\f', '\\n', '\\r', '\\t'),
  fc
    .array(fc.constantFrom(...HEX_DIGITS), { minLength: 4, maxLength: 4 })
    .map((digits) => `\\u${digits.join('')}`),
);

/**
 * A string token, quotes included.
 */
const stringText = fc.array(stringPiece, { maxLength: 6 }).map((pieces) => `"${pieces.join('')}"`);

/**
 * A scalar token of any JSON kind.
 */
const scalarText = fc.oneof(numberText, stringText, fc.constantFrom('true', 'false', 'null'));

/**
 * Values separated as a container states them, whitespace around the
 * separators generated rather than fixed.
 */
const separated = (items: readonly string[], gaps: readonly string[]): string =>
  items.map((item, index) => `${gaps[index % gaps.length] ?? ''}${item}`).join(',');

/**
 * A value: a scalar, an array of scalars, or an object of scalars whose
 * keys are unique by construction, so a generated document is valid
 * whole and the engine is the only oracle it needs.
 */
const valueText = fc.oneof(
  scalarText,
  fc
    .tuple(
      fc.array(scalarText, { maxLength: 6 }),
      fc.array(whitespace, { minLength: 1, maxLength: 3 }),
    )
    .map(([items, gaps]) => `[${separated(items, gaps)}]`),
  fc
    .tuple(
      fc.array(scalarText, { maxLength: 5 }),
      fc.array(whitespace, { minLength: 1, maxLength: 3 }),
    )
    .map(
      ([items, gaps]) =>
        `{${separated(
          items.map((item, index) => `"s${String(index)}":${item}`),
          gaps,
        )}}`,
    ),
);

/**
 * A whole valid document: unique keys, some of them spelled with a unicode
 * escape for their first letter, generated whitespace, and values above.
 * Depth stays at three; the boundary is the example above, and no key is
 * stated twice, which the duplicate tables state exactly.
 */
const validDocument = fc
  .tuple(
    fc.array(fc.tuple(valueText, fc.constantFrom('k', '\\u006b')), { maxLength: 8 }),
    fc.array(whitespace, { minLength: 1, maxLength: 3 }),
    whitespace,
    whitespace,
  )
  .map(
    ([fields, gaps, before, after]) =>
      `${before}{${separated(
        fields.map(([value, letter], index) => `"${letter}${String(index)}":${value}`),
        gaps,
      )}}${after}`,
  );

/**
 * What the engine makes of a text, absent where it refuses one.
 */
const engineValue = (text: string): Option<unknown> => {
  try {
    const value: unknown = JSON.parse(text);
    return O.some(value);
  } catch {
    return O.none;
  }
};

describe('the scanner against the engine', () => {
  it('generated valid documents, spelled by hand, read as JSON.parse reads them', async () => {
    const seen: string[] = [];
    await fc.assert(
      fc.property(validDocument, (text) => {
        seen.push(
          [
            text.includes('\\u') ? 'unicode-escape' : '',
            text.includes('\\"') ? 'quote-escape' : '',
            text.includes('[') ? 'array' : '',
            text.includes('\u{1d11e}') ? 'astral' : '',
            text.includes('\n') ? 'newline' : '',
          ].join(' '),
        );
        expect(rightOf(parseJsonDocument(bytes(text))), text).toEqual(JSON.parse(text));
      }),
      { numRuns: 300, seed: 20261219 },
    );
    // The generator judged: escapes, arrays, astral text, and whitespace
    // really occurred, so the equality above ran on the spellings it
    // exists for and not on plain objects alone.
    const joined = seen.join(' ');
    ['unicode-escape', 'quote-escape', 'array', 'astral', 'newline'].forEach((feature) => {
      expect(joined.split(feature).length - 1, feature).toBeGreaterThan(10);
    });
  }, 30_000);

  it('never accepts what the engine refuses, over alphabet and mutated text', async () => {
    const alphabet = fc
      .array(
        fc.constantFrom(
          '{', '}', '[', ']', '"', ':', ',', '0', '1', '-', '.', 'e', '+', 'true', 'tru',
          'null', 'false', '"a"', '"k0"', '\\', '\\u0061', '\\q', ' ', '\t', 'x', '01',
          '1e+', '"\\q"', '\u007f', '\u{1f600}', '1.5', '""',
        ),
        { maxLength: 40 },
      )
      .map((parts) => parts.join(''));
    // A valid document with one character deleted, replaced, or with one
    // piece inserted: near-valid text, where a scanner and an engine
    // disagree if they are going to.
    const mutated = fc
      .tuple(
        validDocument,
        fc.nat({ max: 100000 }),
        fc.constantFrom('delete', 'insert', 'replace'),
        fc.constantFrom('{', '}', '"', '\\', '0', 'e', '.', ',', ':', 'x', '\u007f', 'true', '-'),
      )
      .map(([text, at, how, piece]) => {
        const index = text.length === 0 ? 0 : at % text.length;
        switch (how) {
          case 'delete':
            return text.slice(0, index) + text.slice(index + 1);
          case 'insert':
            return text.slice(0, index) + piece + text.slice(index);
          case 'replace':
            return text.slice(0, index) + piece + text.slice(index + 1);
        }
      });
    const seen: string[] = [];
    await fc.assert(
      // No arbitrary strings here: J1 fuzzes those for an answer at all,
      // and a leading byte order mark is dropped by the decoder before
      // scanning (example-tested above), which no engine comparison on
      // the unstripped text could state honestly.
      fc.property(fc.oneof(alphabet, mutated), (text) => {
        const engine = engineValue(text);
        const ours = parseJsonDocument(bytes(text));
        seen.push(
          (O.isSome(engine) ? 'engine-accepts' : 'engine-refuses') +
            (E.isRight(ours) ? '/accepts' : '/refuses'),
        );
        if (E.isRight(ours)) {
          // Accepted here is accepted by the engine, as the same value.
          expect(O.isSome(engine), JSON.stringify(text)).toBe(true);
          expect(ours.right, JSON.stringify(text)).toEqual(
            O.isSome(engine) ? engine.value : undefined,
          );
        }
        if (O.isNone(engine)) {
          expect(E.isLeft(ours), JSON.stringify(text)).toBe(true);
        }
      }),
      { numRuns: 500, seed: 20261219 },
    );
    // The generator judged: both judges said yes and no, and the scanner
    // refused documents the engine accepted (a duplicate, a control
    // character, a document that is no object), so neither implication
    // ran on a one-sided space.
    /** How many runs landed in a stated outcome. */
    const count = (outcome: string): number => seen.filter((entry) => entry === outcome).length;
    expect(count('engine-refuses/refuses')).toBeGreaterThan(100);
    expect(count('engine-accepts/accepts')).toBeGreaterThan(0);
    expect(count('engine-accepts/refuses')).toBeGreaterThan(0);
  }, 30_000);
});
