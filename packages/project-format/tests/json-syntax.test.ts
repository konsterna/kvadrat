import * as E from 'fp-ts/lib/Either.js';
import { describe, expect, it } from 'vitest';

import { MAX_JSON_BYTES, parseJsonDocument } from '../src/json-syntax.js';
import { renderSongErrors } from '../src/song-errors.js';
import { rightOf } from './notation-fixtures.js';

/**
 * UTF-8 bytes of a document a test states as text.
 */
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

/**
 * The rendered errors of a document that must be rejected, so a test
 * asserts the exact message an author corrects from.
 */
const errorsOf = (input: Uint8Array): string => {
  const result = parseJsonDocument(input);
  if (E.isRight(result)) {
    throw new Error(`Expected syntax errors, got: ${JSON.stringify(result.right)}`);
  }
  return renderSongErrors(result.left);
};

describe('JSON syntax layer', () => {
  it('parses one object with every JSON value kind', () => {
    expect(
      rightOf(
        parseJsonDocument(
          bytes(' {"a": [1, -2.5e2, true, false, null, "x\\n\\u0041"], "b": {"c": 0}} '),
        ),
      ),
    ).toEqual({ a: [1, -250, true, false, null, 'x\nA'], b: { c: 0 } });
  });

  it('keeps a __proto__ key as ordinary data, never a prototype', () => {
    const value = rightOf(parseJsonDocument(bytes('{"__proto__": {"polluted": true}}')));
    expect(Object.keys(value)).toEqual(['__proto__']);
    expect(Object.getPrototypeOf(value)).toBe(Object.prototype);
  });

  it('accepts a UTF-8 byte order mark and surrogate-pair escapes', () => {
    const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...bytes('{"a": "\\ud834\\udd1e"}')]);
    expect(rightOf(parseJsonDocument(bom))).toEqual({ a: '\u{1d11e}' });
  });

  it('rejects a file over 4 MiB before decoding it', () => {
    expect(MAX_JSON_BYTES).toBe(4 * 1024 * 1024);
    expect(errorsOf(new Uint8Array(MAX_JSON_BYTES + 1))).toBe(
      'document [syntax]: the file is 4194305 bytes; a Kvadrat song is at most 4 MiB (4194304 bytes).',
    );
  });

  it('rejects bytes that are not UTF-8', () => {
    expect(errorsOf(new Uint8Array([0x7b, 0xff, 0x7d]))).toBe(
      'document [syntax]: the file is not valid UTF-8; a Kvadrat song is UTF-8 JSON.',
    );
  });

  it('rejects duplicate keys instead of last one wins, at any depth', () => {
    expect(errorsOf(bytes('{"tempo": 120, "tempo": 132}'))).toBe(
      'document [syntax]: duplicate key "tempo" at offset 15; each object states a field once.',
    );
    expect(errorsOf(bytes('{"clips": {"a": 1, "a": 2}}'))).toContain('duplicate key "a"');
    // The same key in sibling objects is ordinary JSON.
    expect(E.isRight(parseJsonDocument(bytes('{"a": {"x": 1}, "b": {"x": 2}}')))).toBe(true);
  });

  it('rejects a document that is not one object', () => {
    expect(errorsOf(bytes('[1, 2]'))).toBe(
      'document [syntax]: the document is an array; a Kvadrat song is one JSON object.',
    );
    expect(errorsOf(bytes('"song"'))).toContain('the document is a string');
    expect(errorsOf(bytes('null'))).toContain('the document is null');
    expect(errorsOf(bytes('{"a": 1} {"b": 2}'))).toBe(
      'document [syntax]: content after the JSON object at offset 9; the file is one JSON object.',
    );
  });

  it('names what was expected, what was found, and where', () => {
    expect(errorsOf(bytes(''))).toBe(
      'document [syntax]: expected a JSON value at offset 0, found the end of the input.',
    );
    expect(errorsOf(bytes('{"a": }'))).toBe(
      'document [syntax]: expected a JSON value at offset 6, found "}".',
    );
    expect(errorsOf(bytes('{"a" 1}'))).toContain('expected ":" at offset 5');
    expect(errorsOf(bytes('{"a": 01}'))).toContain('[syntax]');
    expect(errorsOf(bytes('{"a": 1,}'))).toContain('[syntax]');
    expect(errorsOf(bytes("{'a': 1}"))).toContain('[syntax]');
    expect(errorsOf(bytes('{"a": "unterminated}'))).toContain('[syntax]');
    expect(errorsOf(bytes('{"a": "\\q"}'))).toContain('[syntax]');
    expect(errorsOf(bytes('{"a": "\\u00zz"}'))).toContain('[syntax]');
    expect(errorsOf(bytes('{"a": tru}'))).toContain('[syntax]');
    expect(errorsOf(bytes('{"a": +1}'))).toContain('[syntax]');
    expect(errorsOf(bytes('{"a": 1e}'))).toContain('[syntax]');
    expect(errorsOf(bytes('{"a": .5}'))).toContain('[syntax]');
    expect(errorsOf(bytes('{"a": "tab\there"}'))).toContain('[syntax]');
  });

  it('bounds nesting so a hostile file fails fast', () => {
    const deep = `{"a": ${'['.repeat(200)}${']'.repeat(200)}}`;
    expect(errorsOf(bytes(deep))).toContain('nesting deeper than 64 levels');
  });

  it('reads numbers as JSON spells them, including exponents', () => {
    expect(rightOf(parseJsonDocument(bytes('{"a": 1e2, "b": -0.5, "c": 120.0}')))).toEqual({
      a: 100,
      b: -0.5,
      c: 120,
    });
  });
});
