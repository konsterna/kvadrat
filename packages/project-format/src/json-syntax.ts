import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { ParseResult } from './json-errors.js';
import type { SongError } from './song-errors.js';
import { jsonTypeName, syntaxError } from './song-errors.js';

/**
 * The most bytes a JSON song holds, `docs/json-format.md` section 8.
 * Checked before decoding, so a hostile file fails on its length alone.
 */
export const MAX_JSON_BYTES = 4 * 1024 * 1024;

/**
 * The deepest nesting a JSON song holds. A song nests a handful of levels
 * (section, override); the bound exists so a hostile file of brackets
 * fails fast instead of exhausting a stack, and it is far above anything
 * the schema can say.
 */
export const MAX_JSON_DEPTH = 64;

/**
 * One lexical piece of JSON: a bracket or separator, a string, a number,
 * a literal, or text no JSON token can be read from. `raw` is the text
 * as written and `offset` its first character, in UTF-16 code units of
 * the decoded document, which is what an error names. Tokens are handed
 * to the grammar as the scanner proves them, never listed.
 */
type Token = {
  readonly kind: 'punctuation' | 'string' | 'scalar' | 'invalid';
  readonly raw: string;
  readonly offset: number;
};

/**
 * A list built in chunks, so appending to a long one copies a chunk and
 * not the whole list. The keys of a hostile object are the one place the
 * syntax layer accumulates without a schema count to stop it, and a plain
 * spread there would make a 4 MiB file of keys quadratic.
 */
type Chunked<T> = {
  readonly chunks: readonly (readonly T[])[];
  readonly current: readonly T[];
};

/**
 * An empty chunked list.
 */
const emptyChunked = <T>(): Chunked<T> => ({ chunks: [], current: [] });

/**
 * A chunked list with one more value.
 */
const appendChunked = <T>(list: Chunked<T>, value: T): Chunked<T> =>
  list.current.length >= 64
    ? { chunks: [...list.chunks, list.current], current: [value] }
    : { chunks: list.chunks, current: [...list.current, value] };

/**
 * A chunked list as one array, in order.
 */
const flattenChunked = <T>(list: Chunked<T>): readonly T[] => [
  ...list.chunks.flat(),
  ...list.current,
];

/**
 * One object key as written, decoded, with where it started.
 */
type Key = { readonly key: string; readonly offset: number };

/**
 * What an open container expects next. The two `or-end` states exist only
 * just after an opening bracket, which is what refuses a trailing comma.
 */
type Frame =
  | {
      readonly kind: 'array';
      readonly expecting: 'value-or-end' | 'value' | 'after-value';
    }
  | {
      readonly kind: 'object';
      readonly expecting: 'key-or-end' | 'key' | 'colon' | 'value' | 'after-value';
      readonly keys: Chunked<Key>;
    };

/**
 * The scanner so far: the open containers, whether the one document value
 * is complete, and the first error, after which nothing else is read.
 */
type Scan = {
  readonly stack: readonly Frame[];
  readonly complete: 'awaiting' | 'complete';
  readonly error: Option<SongError>;
};

/**
 * A syntax error about the file itself.
 */
const fail = (scan: Scan, error: SongError): Scan => ({ ...scan, error: O.some(error) });

/**
 * An unexpected token: what the grammar expected, what was written
 * (truncated, because a string token can be a clip), and where.
 */
const unexpected = (scan: Scan, expected: string, token: Token): Scan =>
  fail(
    scan,
    syntaxError('document', {
      kind: 'invalid-json',
      offset: token.offset,
      expected,
      found: O.some(token.raw.length > 24 ? `${token.raw.slice(0, 24)}...` : token.raw),
    }),
  );

/**
 * The innermost container, absent at the document level.
 */
const top = (scan: Scan): Option<Frame> => O.fromNullable(scan.stack[scan.stack.length - 1]);

/**
 * The scan with the innermost container replaced.
 */
const replaceTop = (scan: Scan, frame: Frame): Scan => ({
  ...scan,
  stack: [...scan.stack.slice(0, -1), frame],
});

/**
 * A value finished where one was expected: the container now expects a
 * separator, or the document is complete.
 */
const valueDone = (scan: Scan): Scan =>
  pipeTop(scan, {
    atDocument: { ...scan, complete: 'complete' },
    inFrame: (frame) => replaceTop(scan, { ...frame, expecting: 'after-value' }),
  });

/**
 * One step, by whether a container is open. A named helper rather than a
 * pipeline, because the two cases are the grammar's two places.
 */
const pipeTop = (
  scan: Scan,
  cases: { readonly atDocument: Scan; readonly inFrame: (frame: Frame) => Scan },
): Scan => {
  const frame = top(scan);
  return O.isSome(frame) ? cases.inFrame(frame.value) : cases.atDocument;
};

/**
 * Whether a value may start here.
 */
const expectsValue = (scan: Scan): boolean => {
  const frame = top(scan);
  if (O.isNone(frame)) {
    return scan.complete === 'awaiting';
  }
  return frame.value.expecting === 'value' || frame.value.expecting === 'value-or-end';
};

/**
 * The first duplicated key of a closed object, in document order, absent
 * when each field is stated once. Sorting a copy keeps this linearithmic
 * in the key count where checking each key against the rest would not.
 */
const duplicateKey = (keys: Chunked<Key>): Option<Key> => {
  const sorted = flattenChunked(keys).toSorted((a, b) =>
    a.key < b.key ? -1 : a.key > b.key ? 1 : a.offset - b.offset,
  );
  const seconds = sorted.flatMap((key, index) =>
    index > 0 && sorted[index - 1]?.key === key.key ? [key] : [],
  );
  return O.fromNullable(seconds.toSorted((a, b) => a.offset - b.offset)[0]);
};

/**
 * A container closed: its duplicate keys judged, then the container is a
 * finished value in whatever held it.
 */
const closeFrame = (scan: Scan, frame: Frame): Scan => {
  const duplicate = frame.kind === 'object' ? duplicateKey(frame.keys) : O.none;
  if (O.isSome(duplicate)) {
    return fail(
      scan,
      syntaxError('document', {
        kind: 'duplicate-key',
        key: duplicate.value.key,
        offset: duplicate.value.offset,
      }),
    );
  }
  return valueDone({ ...scan, stack: scan.stack.slice(0, -1) });
};

/**
 * What the grammar expects where the scan stands, for an error message.
 */
const expectedHere = (scan: Scan): string => {
  const frame = top(scan);
  if (O.isNone(frame)) {
    return 'a JSON value';
  }
  switch (frame.value.expecting) {
    case 'value':
    case 'value-or-end':
      return 'a JSON value';
    case 'key':
    case 'key-or-end':
      return 'an object key';
    case 'colon':
      return '":"';
    case 'after-value':
      return frame.value.kind === 'array' ? '"," or "]"' : '"," or "}"';
  }
};

/**
 * A scalar or string where a value or a key may stand.
 */
const scalarStep = (scan: Scan, token: Token): Scan => {
  const frame = top(scan);
  if (
    O.isSome(frame) &&
    frame.value.kind === 'object' &&
    (frame.value.expecting === 'key' || frame.value.expecting === 'key-or-end')
  ) {
    if (token.kind !== 'string') {
      return unexpected(scan, 'an object key', token);
    }
    // The scanner has already proven the string; the engine decodes its
    // escapes, so a key spelled with \u escapes duplicates its plain twin.
    const key: unknown = JSON.parse(token.raw);
    return replaceTop(scan, {
      ...frame.value,
      expecting: 'colon',
      keys: appendChunked(frame.value.keys, {
        key: typeof key === 'string' ? key : token.raw,
        offset: token.offset,
      }),
    });
  }
  return expectsValue(scan) ? valueDone(scan) : unexpected(scan, expectedHere(scan), token);
};

/**
 * One punctuation token against the grammar.
 */
const punctuationStep = (scan: Scan, token: Token): Scan => {
  const frame = top(scan);
  switch (token.raw) {
    case '{':
    case '[': {
      if (!expectsValue(scan)) {
        return unexpected(scan, expectedHere(scan), token);
      }
      if (scan.stack.length >= MAX_JSON_DEPTH) {
        return fail(
          scan,
          syntaxError('document', {
            kind: 'nesting-too-deep',
            offset: token.offset,
            maxDepth: MAX_JSON_DEPTH,
          }),
        );
      }
      const opened: Frame =
        token.raw === '{'
          ? { kind: 'object', expecting: 'key-or-end', keys: emptyChunked() }
          : { kind: 'array', expecting: 'value-or-end' };
      return { ...scan, stack: [...scan.stack, opened] };
    }
    case '}':
    case ']': {
      const kind = token.raw === '}' ? 'object' : 'array';
      const closable =
        O.isSome(frame) &&
        frame.value.kind === kind &&
        (frame.value.expecting === 'after-value' ||
          frame.value.expecting === 'key-or-end' ||
          frame.value.expecting === 'value-or-end');
      return closable && O.isSome(frame)
        ? closeFrame(scan, frame.value)
        : unexpected(scan, expectedHere(scan), token);
    }
    case ':':
      return O.isSome(frame) && frame.value.kind === 'object' && frame.value.expecting === 'colon'
        ? replaceTop(scan, { ...frame.value, expecting: 'value' })
        : unexpected(scan, expectedHere(scan), token);
    case ',':
      if (O.isNone(frame) || frame.value.expecting !== 'after-value') {
        return unexpected(scan, expectedHere(scan), token);
      }
      return replaceTop(
        scan,
        frame.value.kind === 'object'
          ? { ...frame.value, expecting: 'key' }
          : { ...frame.value, expecting: 'value' },
      );
    default:
      return unexpected(scan, expectedHere(scan), token);
  }
};

/**
 * One token against the grammar, or nothing once an error stands. Content
 * after the complete document value is its own error, because the file is
 * one object and a second one is an author meaning something else.
 */
const scanStep = (scan: Scan, token: Token): Scan => {
  if (O.isSome(scan.error)) {
    return scan;
  }
  if (scan.complete === 'complete' && scan.stack.length === 0) {
    return fail(
      scan,
      syntaxError('document', { kind: 'trailing-content', offset: token.offset }),
    );
  }
  if (token.kind === 'invalid') {
    return unexpected(scan, expectedHere(scan), token);
  }
  return token.kind === 'punctuation' ? punctuationStep(scan, token) : scalarStep(scan, token);
};

/**
 * Where the scanner stands in the text: between tokens, or inside one
 * token whose start is remembered because its raw text, or its error,
 * is named from there. A number is two states on purpose. `number` is
 * already a whole JSON number, whatever follows; `number-suffix` has
 * read a point, an exponent letter, or an exponent sign that no digit
 * has proven yet, and `proven` is where the number before it ended, so
 * `1e+` is the value `1` and then an unexpected `e`, never one bad
 * number. A literal remembers how much of its one word has matched.
 */
type Lexing =
  | { readonly kind: 'between' }
  | { readonly kind: 'string'; readonly start: number; readonly part: 'text' | 'escape' }
  | { readonly kind: 'unicode-escape'; readonly start: number; readonly digits: number }
  | { readonly kind: 'minus'; readonly start: number }
  | {
      readonly kind: 'number';
      readonly start: number;
      readonly part: 'zero' | 'digits' | 'fraction' | 'exponent-digits';
    }
  | {
      readonly kind: 'number-suffix';
      readonly start: number;
      readonly proven: number;
      readonly part: 'point' | 'exponent' | 'exponent-sign';
    }
  | {
      readonly kind: 'literal';
      readonly start: number;
      readonly word: 'true' | 'false' | 'null';
      readonly matched: number;
    };

/**
 * The scanner so far: the token being read, and the grammar every proven
 * token has already been judged by.
 */
type Lexer = { readonly lexing: Lexing; readonly scan: Scan };

/**
 * Between tokens, the one state with nothing to remember.
 */
const BETWEEN: Lexing = { kind: 'between' };

/**
 * A proven token judged by the grammar, and the scanner between tokens
 * again.
 */
const emit = (lexer: Lexer, token: Token): Lexer => ({
  lexing: BETWEEN,
  scan: scanStep(lexer.scan, token),
});

/**
 * Text no JSON token can be read from, judged where it stands. The
 * grammar always answers an invalid token with its one error, so the
 * scanner reads nothing after one.
 */
const invalidToken = (lexer: Lexer, raw: string, offset: number): Lexer =>
  emit(lexer, { kind: 'invalid', raw, offset });

/**
 * Whether a character is a decimal digit, the only digits JSON has.
 */
const isDigit = (character: string): boolean => character >= '0' && character <= '9';

/**
 * Whether a character is a hexadecimal digit, either case, as a unicode
 * escape states one.
 */
const isHexDigit = (character: string): boolean =>
  isDigit(character) ||
  (character >= 'a' && character <= 'f') ||
  (character >= 'A' && character <= 'F');

/**
 * Whether a character is a Unicode control character: U+0000 to U+001F,
 * DEL, and the C1 range to U+009F. A string may hold none of them
 * literally, which is stricter than JSON and the engine, both of which
 * refuse only the first range; it is the behavior this layer has always
 * had, kept on purpose, and the escaped spelling is accepted.
 */
const isControl = (character: string): boolean => {
  const code = character.charCodeAt(0);
  return code <= 0x1f || (code >= 0x7f && code <= 0x9f);
};

/**
 * The whole character at an offset, a surrogate pair together, so an
 * error finds an astral character and never half of one. The text was
 * decoded fatally, so a pair is the only way a high surrogate occurs;
 * the low half is checked anyway rather than assumed.
 */
const characterAt = (text: string, offset: number, character: string): string => {
  const code = character.charCodeAt(0);
  const next = text.charCodeAt(offset + 1);
  return code >= 0xd800 && code <= 0xdbff && next >= 0xdc00 && next <= 0xdfff
    ? text.slice(offset, offset + 2)
    : character;
};

/**
 * A number begun by a digit: a bare zero is whole already, and any other
 * digit may be followed by more.
 */
const numberBegun = (start: number, digit: string): Lexing => ({
  kind: 'number',
  start,
  part: digit === '0' ? 'zero' : 'digits',
});

/**
 * One character between tokens: whitespace dropped, punctuation judged
 * at once, a string, number, or literal begun, and anything else invalid
 * where it stands, so nothing is ever skipped silently. Whitespace is
 * the four characters JSON names, never what a host language trims.
 */
const betweenStep = (text: string, lexer: Lexer, character: string, offset: number): Lexer => {
  if (character === ' ' || character === '\t' || character === '\n' || character === '\r') {
    return lexer;
  }
  if ('{}[]:,'.includes(character)) {
    return emit(lexer, { kind: 'punctuation', raw: character, offset });
  }
  if (character === '"') {
    return { ...lexer, lexing: { kind: 'string', start: offset, part: 'text' } };
  }
  if (character === '-') {
    return { ...lexer, lexing: { kind: 'minus', start: offset } };
  }
  if (isDigit(character)) {
    return { ...lexer, lexing: numberBegun(offset, character) };
  }
  if (character === 't' || character === 'f' || character === 'n') {
    const word = character === 't' ? 'true' : character === 'f' ? 'false' : 'null';
    return { ...lexer, lexing: { kind: 'literal', start: offset, word, matched: 1 } };
  }
  return invalidToken(lexer, characterAt(text, offset, character), offset);
};

/**
 * One character of a string. Any fault inside one, a literal control
 * character, an escape JSON does not have, a unicode escape short of
 * four hexadecimal digits, is the opening quote invalid at its own
 * offset: the string as written is no token, and naming where it began
 * is what this layer has always done. Nothing is rescanned from inside
 * it, so a file of escaped quotes costs one pass, where looking for the
 * next token inside a refused string would cost one pass per quote.
 */
const stringStep = (
  text: string,
  lexer: Lexer,
  lexing: Extract<Lexing, { readonly kind: 'string' | 'unicode-escape' }>,
  character: string,
  offset: number,
): Lexer => {
  if (lexing.kind === 'unicode-escape') {
    if (!isHexDigit(character)) {
      return invalidToken(lexer, '"', lexing.start);
    }
    return {
      ...lexer,
      lexing:
        lexing.digits <= 1
          ? { kind: 'string', start: lexing.start, part: 'text' }
          : { ...lexing, digits: lexing.digits - 1 },
    };
  }
  if (lexing.part === 'escape') {
    if (character === 'u') {
      return { ...lexer, lexing: { kind: 'unicode-escape', start: lexing.start, digits: 4 } };
    }
    return '"\\/bfnrt'.includes(character)
      ? { ...lexer, lexing: { ...lexing, part: 'text' } }
      : invalidToken(lexer, '"', lexing.start);
  }
  if (character === '"') {
    return emit(lexer, {
      kind: 'string',
      raw: text.slice(lexing.start, offset + 1),
      offset: lexing.start,
    });
  }
  if (character === '\\') {
    return { ...lexer, lexing: { ...lexing, part: 'escape' } };
  }
  return isControl(character) ? invalidToken(lexer, '"', lexing.start) : lexer;
};

/**
 * A whole number judged, and the character that ended it read again
 * between tokens, because it was never part of the number: `01` is two
 * numbers, and `1true` a number and a literal.
 */
const numberEnded = (
  text: string,
  lexer: Lexer,
  start: number,
  character: string,
  offset: number,
): Lexer => {
  const ended = emit(lexer, { kind: 'scalar', raw: text.slice(start, offset), offset: start });
  return O.isSome(ended.scan.error) ? ended : betweenStep(text, ended, character, offset);
};

/**
 * One character against a whole number: a digit, point, or exponent that
 * continues it, or the character that ends it. A bare zero takes no
 * further digit, a fraction no second point, and exponent digits no
 * second exponent; each of those ends the number instead.
 */
const numberStep = (
  text: string,
  lexer: Lexer,
  lexing: Extract<Lexing, { readonly kind: 'number' }>,
  character: string,
  offset: number,
): Lexer => {
  if (isDigit(character) && lexing.part !== 'zero') {
    return lexer;
  }
  if (character === '.' && (lexing.part === 'zero' || lexing.part === 'digits')) {
    return {
      ...lexer,
      lexing: { kind: 'number-suffix', start: lexing.start, proven: offset, part: 'point' },
    };
  }
  if ((character === 'e' || character === 'E') && lexing.part !== 'exponent-digits') {
    return {
      ...lexer,
      lexing: { kind: 'number-suffix', start: lexing.start, proven: offset, part: 'exponent' },
    };
  }
  return numberEnded(text, lexer, lexing.start, character, offset);
};

/**
 * An unproven suffix refused: the number before it judged as the value
 * it always was, then the point or exponent letter invalid where it
 * stands. The characters after that letter are never read, because the
 * invalid token is the file's one error.
 */
const suffixRefused = (
  text: string,
  lexer: Lexer,
  lexing: Extract<Lexing, { readonly kind: 'number-suffix' }>,
): Lexer =>
  invalidToken(
    emit(lexer, {
      kind: 'scalar',
      raw: text.slice(lexing.start, lexing.proven),
      offset: lexing.start,
    }),
    text.charAt(lexing.proven),
    lexing.proven,
  );

/**
 * One character against a point, an exponent letter, or an exponent sign
 * no digit has proven yet. A digit proves the suffix and the number is
 * whole again; an exponent may still take its sign; anything else
 * refuses the suffix alone.
 */
const suffixStep = (
  text: string,
  lexer: Lexer,
  lexing: Extract<Lexing, { readonly kind: 'number-suffix' }>,
  character: string,
): Lexer => {
  if (isDigit(character)) {
    return {
      ...lexer,
      lexing: {
        kind: 'number',
        start: lexing.start,
        part: lexing.part === 'point' ? 'fraction' : 'exponent-digits',
      },
    };
  }
  if (lexing.part === 'exponent' && (character === '+' || character === '-')) {
    return { ...lexer, lexing: { ...lexing, part: 'exponent-sign' } };
  }
  return suffixRefused(text, lexer, lexing);
};

/**
 * One character of a document, by where the scanner stands, or nothing
 * once an error stands: after the file's one error the rest cannot be
 * located honestly, so it is not read at all, which is also what keeps
 * a hostile file behind an early error cheap. A minus no digit follows
 * and a literal that stops matching are each their first character
 * invalid, the only token either could be read as.
 */
const lexStep = (text: string, lexer: Lexer, character: string, offset: number): Lexer => {
  if (O.isSome(lexer.scan.error)) {
    return lexer;
  }
  const lexing = lexer.lexing;
  switch (lexing.kind) {
    case 'between':
      return betweenStep(text, lexer, character, offset);
    case 'string':
    case 'unicode-escape':
      return stringStep(text, lexer, lexing, character, offset);
    case 'minus':
      return isDigit(character)
        ? { ...lexer, lexing: numberBegun(lexing.start, character) }
        : invalidToken(lexer, '-', lexing.start);
    case 'number':
      return numberStep(text, lexer, lexing, character, offset);
    case 'number-suffix':
      return suffixStep(text, lexer, lexing, character);
    case 'literal': {
      if (character !== lexing.word.charAt(lexing.matched)) {
        return invalidToken(lexer, lexing.word.charAt(0), lexing.start);
      }
      return lexing.matched + 1 === lexing.word.length
        ? emit(lexer, { kind: 'scalar', raw: lexing.word, offset: lexing.start })
        : { ...lexer, lexing: { ...lexing, matched: lexing.matched + 1 } };
    }
  }
};

/**
 * The scan a document ends with: a token the end of the input cut short
 * judged as what it is, a whole number as its value, an unproven suffix
 * refused alone, and a string, minus, or literal as its first character
 * invalid, exactly as a following character would have judged each.
 */
const lexFinish = (text: string, lexer: Lexer): Scan => {
  if (O.isSome(lexer.scan.error)) {
    return lexer.scan;
  }
  const lexing = lexer.lexing;
  switch (lexing.kind) {
    case 'between':
      return lexer.scan;
    case 'string':
    case 'unicode-escape':
      return invalidToken(lexer, '"', lexing.start).scan;
    case 'minus':
      return invalidToken(lexer, '-', lexing.start).scan;
    case 'number':
      return emit(lexer, { kind: 'scalar', raw: text.slice(lexing.start), offset: lexing.start })
        .scan;
    case 'number-suffix':
      return suffixRefused(text, lexer, lexing).scan;
    case 'literal':
      return invalidToken(lexer, lexing.word.charAt(0), lexing.start).scan;
  }
};

/**
 * A document scanned and judged in one fold over its code units, so an
 * offset is the fold's own index. One pass, no token list, no recursion
 * and no stack to exhaust however many tokens or brackets a 4 MiB file
 * holds, and a character that changes nothing, string text, a further
 * digit, whitespace, or anything behind the one error, returns the
 * scanner as it stood. Hand-written rather than one quantified pattern
 * over uncontrolled input, which `AGENTS.md` refuses as a parsing
 * strategy: each state above says what it has proven, and no input is
 * ever rescanned.
 */
const scanDocument = (text: string): Scan =>
  lexFinish(
    text,
    text
      .split('')
      .reduce<Lexer>((lexer, character, offset) => lexStep(text, lexer, character, offset), {
        lexing: BETWEEN,
        scan: { stack: [], complete: 'awaiting', error: O.none },
      }),
  );

/**
 * The error a scan ends with, absent for one complete value. Running out
 * of input inside a container names what that container still expected.
 */
const scanError = (scan: Scan, length: number): Option<SongError> => {
  if (O.isSome(scan.error)) {
    return scan.error;
  }
  if (scan.complete === 'complete' && scan.stack.length === 0) {
    return O.none;
  }
  return O.some(
    syntaxError('document', {
      kind: 'invalid-json',
      offset: length,
      expected: expectedHere(scan),
      found: O.none,
    }),
  );
};

/**
 * Whether an unknown value is a JSON object: a record, never an array or
 * null. Shared with the structural layer, which narrows every object it
 * reads through this one guard.
 */
export const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Layer 1 of `docs/json-format.md` section 8, whole: at most 4 MiB,
 * UTF-8, one JSON object, no duplicate keys, bounded nesting.
 *
 * The grammar, duplicate keys, and depth are judged by a token scanner
 * here, because the engine's `JSON.parse` silently keeps the last of a
 * duplicated key and its error text differs by engine; the value itself
 * is then built by `JSON.parse`, which is the fast and exact reader of a
 * document already proven. A UTF-8 byte order mark is accepted and
 * dropped, as editors write one. Offsets count UTF-16 code units of the
 * decoded text after that mark.
 *
 * Nothing here knows what a song is: a proven object goes to the
 * structural layer, and every failure is one syntax error, because after
 * a grammar error the rest of the file cannot be located honestly.
 */
export const parseJsonDocument = (
  bytes: Uint8Array,
): ParseResult<SongError, Readonly<Record<string, unknown>>> => {
  if (bytes.length > MAX_JSON_BYTES) {
    return E.left([
      syntaxError('document', {
        kind: 'input-too-large',
        bytes: bytes.length,
        maxBytes: MAX_JSON_BYTES,
      }),
    ]);
  }
  const decoded = ((): Option<string> => {
    try {
      return O.some(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch {
      return O.none;
    }
  })();
  if (O.isNone(decoded)) {
    return E.left([syntaxError('document', { kind: 'invalid-utf8' })]);
  }
  const text = decoded.value;
  const scan = scanDocument(text);
  const error = scanError(scan, text.length);
  if (O.isSome(error)) {
    return E.left([error.value]);
  }
  const value: unknown = JSON.parse(text);
  return isRecord(value)
    ? E.right(value)
    : E.left([
        syntaxError('document', { kind: 'document-not-object', found: jsonTypeName(value) }),
      ]);
};
