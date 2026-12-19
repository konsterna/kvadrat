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
 * a literal, or a character no JSON token starts with. `raw` is the text
 * as written and `offset` its first character, which is what an error
 * names.
 */
type Token = {
  readonly kind: 'punctuation' | 'string' | 'scalar' | 'invalid';
  readonly raw: string;
  readonly offset: number;
};

// Whitespace, then a whole string (escapes included, control characters
// refused), a number as JSON spells one, a literal, punctuation, and
// finally any single character, so nothing is ever skipped silently.
const TOKEN_PATTERN =
  /[ \t\n\r]+|"(?:[^"\\\p{Cc}]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?|true|false|null|[{}[\]:,]|./gsu;

/**
 * The tokens of a document, whitespace dropped. Tokenizing in one pass
 * with the engine's regular expression keeps a 4 MiB file linear, where
 * character recursion would also risk the call stack.
 */
const tokenize = (text: string): readonly Token[] =>
  [...text.matchAll(TOKEN_PATTERN)].flatMap((match) => {
    const raw = match[0];
    const first = raw.charAt(0);
    if (first === ' ' || first === '\t' || first === '\n' || first === '\r') {
      return [];
    }
    const kind =
      first === '"'
        ? raw.length > 1 && raw.endsWith('"')
          ? 'string'
          : 'invalid'
        : '{}[]:,'.includes(first)
          ? 'punctuation'
          : /^(?:-?[0-9]|true|false|null)/.test(raw)
            ? 'scalar'
            : 'invalid';
    return [{ kind, raw, offset: match.index }];
  });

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
    // The tokenizer has already proven the string; the engine decodes its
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
 * dropped, as editors write one. Offsets count characters of the decoded
 * text after that mark.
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
  const scan = tokenize(text).reduce<Scan>(scanStep, {
    stack: [],
    complete: 'awaiting',
    error: O.none,
  });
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
