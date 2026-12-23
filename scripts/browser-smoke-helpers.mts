/**
 * The pure readings under the browser smoke test (ADR 0026): which
 * Chromium to try, which file a request names, what a DevTools
 * protocol message says, and which of its events are page errors.
 *
 * Everything here is data in, data out, tested without a browser in
 * `scripts/tests/browser-smoke-helpers.test.mts`. The shell beside
 * it, `scripts/browser-smoke.mts`, holds the process, the socket,
 * and the clock, and decides nothing this file can decide.
 */
import { posix, resolve, sep, win32 } from 'node:path';

/** Whether a value read off the wire is a record whose fields can be stated. */
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** One stated field of a wire value, or nothing where it does not stand. */
export const fieldOf = (value: unknown, key: string): unknown =>
  isRecord(value) ? value[key] : undefined;

/** One stated field, only where it stands as text. */
export const stringFieldOf = (value: unknown, key: string): string | undefined => {
  const field = fieldOf(value, key);
  return typeof field === 'string' ? field : undefined;
};

/** One stated field, only where it stands as a finite number. */
export const numberFieldOf = (value: unknown, key: string): number | undefined => {
  const field = fieldOf(value, key);
  return typeof field === 'number' && Number.isFinite(field) ? field : undefined;
};

/**
 * The Chromium executables worth trying, best first.
 *
 * A path the caller stated wins (`CHROMIUM_PATH`, then `CHROME_PATH`,
 * then `CHROME_BIN`, the name hosted runners and older tools use),
 * then the usual executable names over `PATH`, then the places each
 * platform installs a browser outside `PATH`. Each path stands once.
 * Nothing here claims a candidate exists; the shell asks the file
 * system, and a stated path that does not exist is refused by name
 * there rather than silently skipped, because a caller who stated a
 * browser meant that browser.
 */
export const chromiumCandidates = (
  environment: Readonly<Record<string, string | undefined>>,
  platform: string,
): readonly string[] => {
  const paths = platform === 'win32' ? win32 : posix;
  const stated = ['CHROMIUM_PATH', 'CHROME_PATH', 'CHROME_BIN']
    .map((name) => environment[name])
    .filter((value): value is string => value !== undefined && value.trim() !== '');
  const names =
    platform === 'win32'
      ? ['chrome.exe', 'chromium.exe']
      : ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome'];
  const directories = (environment['PATH'] ?? '')
    .split(platform === 'win32' ? ';' : ':')
    .filter((directory) => directory !== '');
  const overPath = names.flatMap((name) =>
    directories.map((directory) => paths.join(directory, name)),
  );
  const installed =
    platform === 'darwin'
      ? [
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          '/Applications/Chromium.app/Contents/MacOS/Chromium',
        ]
      : platform === 'win32'
        ? [
            'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
            'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
          ]
        : [
            '/usr/bin/google-chrome',
            '/usr/bin/google-chrome-stable',
            '/usr/bin/chromium',
            '/usr/bin/chromium-browser',
            '/snap/bin/chromium',
          ];
  return [...new Set([...stated, ...overPath, ...installed])];
};

/**
 * The file inside the static export a request path names, or nothing.
 *
 * A directory states its index, percent escapes are read before the
 * path is judged, and nothing leaves the export: the smoke server
 * binds the loopback for one run, and it still does not serve the
 * repository around the export to whoever asks cleverly.
 */
export const staticFileFor = (root: string, pathname: string): string | undefined => {
  const decoded = ((): string | undefined => {
    try {
      return decodeURIComponent(pathname);
    } catch {
      return undefined;
    }
  })();
  if (decoded === undefined || decoded.includes('\0')) {
    return undefined;
  }
  const named = decoded.endsWith('/') ? `${decoded}index.html` : decoded;
  const file = resolve(root, `.${named.startsWith('/') ? named : `/${named}`}`);
  return file === root || file.startsWith(`${root}${sep}`) ? file : undefined;
};

/**
 * What a clean-URL host answers one request path with: a permanent
 * redirect to the extensionless address, the files worth trying in
 * order, or a refusal where the path leaves the export.
 */
export type CleanUrlRoute =
  | { readonly kind: 'redirect'; readonly location: string }
  | { readonly kind: 'files'; readonly files: readonly string[] }
  | { readonly kind: 'refused' };

/**
 * The route a clean-URL host - Cloudflare Pages is one - takes for
 * one request path, because the smoke server must be that host and
 * not a kinder one.
 *
 * Such a host never serves an `.html` name itself: `index.html`
 * redirects to its directory and every other page to its name
 * without the extension, permanently (308), and the extensionless
 * address is then served from the `.html` file beside it. Serving
 * the names directly, as this server once did, hid a real defect
 * whole: the service worker precached `index.html` through that
 * redirect, kept a response the platform marks redirected, and a
 * browser refuses a redirected response from a worker to a
 * navigation, so the first visit worked and every reload failed
 * (ADR 0037, addendum). The export must also work on plain hosting
 * that does none of this, which is the worker's problem to solve;
 * the smoke run stands on the stricter host, where the defect can
 * stand again if it returns.
 *
 * The files stand exact first, then the `.html` beside the name: a
 * directory may stand where a page's clean address points - the
 * export holds both `_not-found/` and `_not-found.html` - so the
 * shell reads in order and moves on where a candidate is not a
 * readable file. Nothing here leaves the export; both candidates
 * are judged by `staticFileFor` above.
 */
export const cleanUrlRouteFor = (root: string, pathname: string): CleanUrlRoute => {
  // No file stands under a double slash, and a redirect stated with
  // one would point at another host entirely.
  if (pathname.startsWith('//')) {
    return { kind: 'refused' };
  }
  if (pathname.endsWith('.html')) {
    const without = pathname.slice(0, -'.html'.length);
    const location = without.endsWith('/index')
      ? without.slice(0, -'index'.length)
      : without === 'index' || without === ''
        ? '/'
        : without;
    return { kind: 'redirect', location };
  }
  const candidates = [
    staticFileFor(root, pathname),
    pathname.endsWith('/') ? undefined : staticFileFor(root, `${pathname}.html`),
  ].filter((file): file is string => file !== undefined);
  const files = [...new Set(candidates)];
  return files.length === 0 ? { kind: 'refused' } : { kind: 'files', files };
};

/**
 * The content type one exported file is served as.
 *
 * The kinds a static export of this page holds, stated whole: a
 * worklet served as anything but JavaScript is refused by the
 * browser, which is exactly the failure a smoke test must not invent
 * for itself. Anything else is bytes.
 */
export const contentTypeFor = (fileName: string): string => {
  const dot = fileName.lastIndexOf('.');
  const extension = dot === -1 ? '' : fileName.slice(dot).toLowerCase();
  const types: Readonly<Record<string, string>> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json',
    '.webmanifest': 'application/manifest+json',
    '.txt': 'text/plain; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
    '.wav': 'audio/wav',
    '.woff2': 'font/woff2',
  };
  return types[extension] ?? 'application/octet-stream';
};

/**
 * The DevTools WebSocket URL Chromium announces on its standard
 * error, read out of whatever noise stands around it, or nothing
 * where it has not announced one yet. Chromium is asked for port
 * zero, so this announcement is the only place the chosen port is
 * stated, and no run can collide with a browser already standing.
 */
export const devToolsUrlFrom = (text: string): string | undefined => {
  const announcement = 'DevTools listening on ';
  const at = text.indexOf(announcement);
  if (at === -1) {
    return undefined;
  }
  const rest = text.slice(at + announcement.length);
  const ends = rest.split('').findIndex((character) => character.trim() === '');
  const url = ends === -1 ? rest : rest.slice(0, ends);
  return url.startsWith('ws://') || url.startsWith('wss://') ? url : undefined;
};

/**
 * One DevTools protocol message, as the shell needs it: an answer to
 * a stated call, that call refused in the protocol's own words, an
 * event nobody asked for, or something that is none of those and is
 * ignored rather than guessed at.
 */
export type CdpMessage =
  | { readonly kind: 'response'; readonly id: number; readonly result: unknown }
  | { readonly kind: 'refused'; readonly id: number; readonly message: string }
  | { readonly kind: 'event'; readonly method: string; readonly params: unknown }
  | { readonly kind: 'ignored' };

/** A wire text read as one protocol message; unreadable text is ignored. */
export const parseCdpMessage = (text: string): CdpMessage => {
  const value: unknown = ((): unknown => {
    try {
      return JSON.parse(text);
    } catch {
      return undefined;
    }
  })();
  const id = numberFieldOf(value, 'id');
  if (id !== undefined) {
    const failure = stringFieldOf(fieldOf(value, 'error'), 'message');
    return failure === undefined
      ? { kind: 'response', id, result: fieldOf(value, 'result') }
      : { kind: 'refused', id, message: failure };
  }
  const method = stringFieldOf(value, 'method');
  return method === undefined
    ? { kind: 'ignored' }
    : { kind: 'event', method, params: fieldOf(value, 'params') };
};

/** The virtual key codes of the named keys a run presses, stated once. */
const namedVirtualKeyCodes: Readonly<Record<string, number>> = {
  ArrowDown: 40,
  ArrowLeft: 37,
  ArrowRight: 39,
  ArrowUp: 38,
  Backspace: 8,
  Delete: 46,
  End: 35,
  Enter: 13,
  Escape: 27,
  Home: 36,
  Space: 32,
  Tab: 9,
};

/**
 * The virtual key code a physical key code names, or nothing where
 * the code names none this table knows.
 *
 * A dispatched key event that omits the virtual key code is not the
 * event a keyboard sends: the page's own shortcut handlers read the
 * key and its modifiers and answer it either way, but the browser's
 * native editing commands - a field's select-all above all - key on
 * the virtual code alone, and without it the press lands as a caret
 * move that never happened. Letter and digit codes carry their code
 * in the code itself (`KeyA` is 65, `Digit9` is 57); the named keys
 * stand in the table above. An unknown code states nothing rather
 * than inventing a number, and the event goes out without one, as
 * it did before this reading existed.
 */
export const virtualKeyCodeOf = (code: string): number | undefined => {
  const named: number | undefined = namedVirtualKeyCodes[code];
  if (named !== undefined) {
    return named;
  }
  if (code.startsWith('Key') && code.length === 4) {
    const letter = code.charCodeAt(3);
    return letter >= 65 && letter <= 90 ? letter : undefined;
  }
  if (code.startsWith('Digit') && code.length === 6) {
    const digit = code.charCodeAt(5);
    return digit >= 48 && digit <= 57 ? digit : undefined;
  }
  return undefined;
};

/** One console argument in words: its value where it has one, else its description. */
const argumentWords = (argument: unknown): string => {
  const value = fieldOf(argument, 'value');
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return stringFieldOf(argument, 'description') ?? '(a value with no words)';
};

/**
 * The page error one protocol event states, or nothing.
 *
 * Three sources, because each misses what another catches: a console
 * error the page stated, an uncaught exception, and the browser's own
 * log, which is where a refused worklet, a missing sample, and a
 * content security refusal stand. Warnings and ordinary output are
 * not errors and are left alone; the smoke run allows no error at
 * all, so what counts as one is stated here, once, and tested.
 */
export const pageErrorOf = (method: string, params: unknown): string | undefined => {
  if (method === 'Runtime.consoleAPICalled' && stringFieldOf(params, 'type') === 'error') {
    const args = fieldOf(params, 'args');
    const words = Array.isArray(args) ? args.map(argumentWords).join(' ') : '';
    return `console error: ${words === '' ? '(no arguments)' : words}`;
  }
  if (method === 'Runtime.exceptionThrown') {
    const details = fieldOf(params, 'exceptionDetails');
    const words =
      stringFieldOf(fieldOf(details, 'exception'), 'description') ??
      stringFieldOf(details, 'text') ??
      '(no words)';
    return `uncaught exception: ${words}`;
  }
  if (method === 'Log.entryAdded') {
    const entry = fieldOf(params, 'entry');
    if (stringFieldOf(entry, 'level') !== 'error') {
      return undefined;
    }
    const url = stringFieldOf(entry, 'url');
    const text = stringFieldOf(entry, 'text') ?? '(no words)';
    return `browser log error: ${text}${url === undefined ? '' : ` (${url})`}`;
  }
  return undefined;
};

/** One response header a host states for a path: its name and its value whole. */
export type StatedHeader = {
  readonly name: string;
  readonly value: string;
};

/**
 * One rule of a host headers file (the `_headers` a Cloudflare Pages
 * deployment carries): the path it stands for - stated exactly, or
 * ending in `*` for every path under the prefix before it - and the
 * headers it states, in file order.
 */
export type HeaderRule = {
  readonly path: string;
  readonly headers: readonly StatedHeader[];
};

/**
 * A headers file read, or the refusal naming the line that does not
 * read. A malformed file is a build defect the run states before any
 * browser starts, never a file half-applied in silence.
 */
export type ParsedHeadersFile =
  | { readonly kind: 'parsed'; readonly rules: readonly HeaderRule[] }
  | { readonly kind: 'refused'; readonly reason: string };

/**
 * The characters a header name may stand in: the token characters of
 * the field-name grammar, tested one character at a time rather than
 * by a pattern, as this repository prefers.
 */
const HEADER_NAME_CHARACTERS =
  "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!#$%&'*+-.^_`|~";

/** Whether a stated header name is one token character or more, and nothing else. */
const isHeaderName = (name: string): boolean =>
  name.length > 0 &&
  Array.from(name).every((character) => HEADER_NAME_CHARACTERS.includes(character));

/**
 * A headers file half-read: the rules so far, or the refusal that
 * ended the reading. The refusal stands where it fell - a later,
 * well-formed line does not revive a file a host would not apply.
 */
type HeadersReading =
  | { readonly kind: 'reading'; readonly rules: readonly HeaderRule[] }
  | { readonly kind: 'refused'; readonly reason: string };

/**
 * One line of a headers file, read into the standing reading: a
 * blank line or a comment changes nothing, a path line opens a rule,
 * an indented line states a header of the rule standing open - and
 * anything else refuses the file, naming the line.
 */
const readHeadersLine = (reading: HeadersReading, raw: string, index: number): HeadersReading => {
  if (reading.kind === 'refused') {
    return reading;
  }
  const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
  const trimmed = line.trim();
  if (trimmed === '' || trimmed.startsWith('#')) {
    return reading;
  }
  if (!line.startsWith(' ') && !line.startsWith('\t')) {
    return { kind: 'reading', rules: [...reading.rules, { path: trimmed, headers: [] }] };
  }
  const current = reading.rules[reading.rules.length - 1];
  if (current === undefined) {
    return {
      kind: 'refused',
      reason: `line ${String(index + 1)} states a header before any path`,
    };
  }
  const colon = trimmed.indexOf(':');
  const name = colon === -1 ? '' : trimmed.slice(0, colon).trim();
  if (colon === -1 || !isHeaderName(name)) {
    return {
      kind: 'refused',
      reason: `line ${String(index + 1)} does not state a header as Name: value`,
    };
  }
  const stated: StatedHeader = { name, value: trimmed.slice(colon + 1).trim() };
  return {
    kind: 'reading',
    rules: [
      ...reading.rules.slice(0, -1),
      { path: current.path, headers: [...current.headers, stated] },
    ],
  };
};

/**
 * Reads a host headers file: a path line begins a rule, an indented
 * line states one of its headers as `Name: value` with the value kept
 * whole past its first colon, and blank lines and lines opening with
 * `#` are skipped. Anything else - a header before any path, a header
 * line with no colon, a name that is not a token - refuses the file
 * whole, naming the line. The format is the host's (Cloudflare
 * Pages); this reading is the subset of it this repository states,
 * which is the whole of what the shipped file uses.
 *
 * @param text - The file's text.
 * @returns The rules in file order, or the refusal.
 */
export const parseHeadersFile = (text: string): ParsedHeadersFile => {
  const read = text
    .split('\n')
    .reduce<HeadersReading>(readHeadersLine, { kind: 'reading', rules: [] });
  return read.kind === 'refused'
    ? { kind: 'refused', reason: read.reason }
    : { kind: 'parsed', rules: read.rules };
};

/** Whether one rule stands for a path: exactly, or by the prefix before its closing `*`. */
const ruleStandsFor = (rule: HeaderRule, path: string): boolean =>
  rule.path.endsWith('*') ? path.startsWith(rule.path.slice(0, -1)) : rule.path === path;

/**
 * The headers standing for one path: every matching rule's, in file
 * order, a later statement of a name replacing the earlier wherever
 * it stood, as the host applies them. Names compare without case, as
 * header names do.
 *
 * @param rules - The file's rules, in order.
 * @param path - The request path being answered.
 * @returns The headers to answer with, in first-stated order.
 */
export const headersForPath = (
  rules: readonly HeaderRule[],
  path: string,
): readonly StatedHeader[] =>
  rules
    .filter((rule) => ruleStandsFor(rule, path))
    .flatMap((rule) => rule.headers)
    .reduce<readonly StatedHeader[]>(
      (standing, header) => [
        ...standing.filter(
          (kept) => kept.name.toLowerCase() !== header.name.toLowerCase(),
        ),
        header,
      ],
      [],
    );
