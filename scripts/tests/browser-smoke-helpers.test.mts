import { describe, expect, it } from 'vitest';

import {
  chromiumCandidates,
  cleanUrlRouteFor,
  contentTypeFor,
  devToolsUrlFrom,
  headersForPath,
  numberFieldOf,
  pageErrorOf,
  parseCdpMessage,
  parseHeadersFile,
  staticFileFor,
  stringFieldOf,
  virtualKeyCodeOf,
} from '../browser-smoke-helpers.mts';

/**
 * The pure readings under the browser smoke shell (ADR 0026): which
 * Chromium to try, which file a request names, what a DevTools
 * protocol message says, and which of its events are page errors.
 * The browser itself is the smoke run; none of this needs one.
 */

describe('chromium candidates', () => {
  it('tries the stated environment paths first, in order, skipping blanks', () => {
    const candidates = chromiumCandidates(
      { CHROMIUM_PATH: '/opt/a/chrome', CHROME_PATH: '', CHROME_BIN: '/opt/b/chrome', PATH: '' },
      'linux',
    );
    expect(candidates.slice(0, 2)).toEqual(['/opt/a/chrome', '/opt/b/chrome']);
  });

  it('expands the usual names over PATH, then the common absolute paths', () => {
    const candidates = chromiumCandidates({ PATH: '/one:/two' }, 'linux');
    expect(candidates).toContain('/one/google-chrome');
    expect(candidates).toContain('/two/chromium');
    expect(candidates).toContain('/usr/bin/google-chrome');
    expect(candidates.indexOf('/one/google-chrome')).toBeLessThan(
      candidates.indexOf('/usr/bin/google-chrome'),
    );
  });

  it('knows the macOS application bundles and states each path once', () => {
    const candidates = chromiumCandidates(
      { CHROMIUM_PATH: '/usr/bin/google-chrome', PATH: '/usr/bin' },
      'darwin',
    );
    expect(candidates).toContain(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    );
    expect(candidates.filter((path) => path === '/usr/bin/google-chrome')).toHaveLength(1);
  });
});

describe('the static file a request names', () => {
  it('serves the index at the root and a named asset below it', () => {
    expect(staticFileFor('/site/out', '/')).toBe('/site/out/index.html');
    expect(staticFileFor('/site/out', '/demos/soda-pop-heart.json')).toBe(
      '/site/out/demos/soda-pop-heart.json',
    );
    expect(staticFileFor('/site/out', '/samples/acoustic-kit/open-hat.wav')).toBe(
      '/site/out/samples/acoustic-kit/open-hat.wav',
    );
  });

  it('refuses to leave the export, however the escape is spelled', () => {
    expect(staticFileFor('/site/out', '/../package.json')).toBeUndefined();
    expect(staticFileFor('/site/out', '/%2e%2e/package.json')).toBeUndefined();
    expect(staticFileFor('/site/out', '/demos/../../package.json')).toBeUndefined();
    expect(staticFileFor('/site/out', '/%')).toBeUndefined();
  });

  it('states a content type the browser accepts for each export kind', () => {
    expect(contentTypeFor('index.html')).toBe('text/html; charset=utf-8');
    expect(contentTypeFor('kvadrat-worklet.js')).toBe('text/javascript; charset=utf-8');
    expect(contentTypeFor('kick.wav')).toBe('audio/wav');
    expect(contentTypeFor('soda-pop-heart.json')).toBe('application/json');
    expect(contentTypeFor('mystery.bin')).toBe('application/octet-stream');
  });
});

describe('the route a clean-URL host takes', () => {
  it('redirects every .html name to its clean address, index to its directory', () => {
    expect(cleanUrlRouteFor('/site/out', '/index.html')).toEqual({
      kind: 'redirect',
      location: '/',
    });
    expect(cleanUrlRouteFor('/site/out', '/404.html')).toEqual({
      kind: 'redirect',
      location: '/404',
    });
    expect(cleanUrlRouteFor('/site/out', '/_not-found.html')).toEqual({
      kind: 'redirect',
      location: '/_not-found',
    });
    expect(cleanUrlRouteFor('/site/out', '/guide/index.html')).toEqual({
      kind: 'redirect',
      location: '/guide/',
    });
  });

  it('serves an extensionless address from the .html beside it, exact file first', () => {
    expect(cleanUrlRouteFor('/site/out', '/404')).toEqual({
      kind: 'files',
      files: ['/site/out/404', '/site/out/404.html'],
    });
    // The export holds both _not-found/ and _not-found.html; the shell
    // reads in order, so the directory standing first costs nothing.
    expect(cleanUrlRouteFor('/site/out', '/_not-found')).toEqual({
      kind: 'files',
      files: ['/site/out/_not-found', '/site/out/_not-found.html'],
    });
    expect(cleanUrlRouteFor('/site/out', '/')).toEqual({
      kind: 'files',
      files: ['/site/out/index.html'],
    });
  });

  it('leaves every other name alone and still refuses to leave the export', () => {
    expect(cleanUrlRouteFor('/site/out', '/sw.js')).toEqual({
      kind: 'files',
      files: ['/site/out/sw.js', '/site/out/sw.js.html'],
    });
    expect(cleanUrlRouteFor('/site/out', '/../package.json')).toEqual({ kind: 'refused' });
    expect(cleanUrlRouteFor('/site/out', '/%2e%2e/package')).toEqual({ kind: 'refused' });
    // A redirect under a double slash would point at another host.
    expect(cleanUrlRouteFor('/site/out', '//elsewhere.example/index.html')).toEqual({
      kind: 'refused',
    });
  });
});

describe('the DevTools endpoint Chromium announces', () => {
  it('reads the WebSocket URL out of the noise around it', () => {
    expect(
      devToolsUrlFrom(
        'some warning\nDevTools listening on ws://127.0.0.1:54321/devtools/browser/abc\nmore\n',
      ),
    ).toBe('ws://127.0.0.1:54321/devtools/browser/abc');
  });

  it('states nothing where Chromium has not announced one yet', () => {
    expect(devToolsUrlFrom('still starting\n')).toBeUndefined();
    expect(devToolsUrlFrom('DevTools listening on ')).toBeUndefined();
  });
});

describe('DevTools protocol messages', () => {
  it('reads a response, a refusal, and an event as their own kinds', () => {
    expect(parseCdpMessage('{"id":3,"result":{"targetId":"t"}}')).toEqual({
      kind: 'response',
      id: 3,
      result: { targetId: 't' },
    });
    expect(parseCdpMessage('{"id":4,"error":{"code":-32000,"message":"No target"}}')).toEqual({
      kind: 'refused',
      id: 4,
      message: 'No target',
    });
    expect(parseCdpMessage('{"method":"Page.loadEventFired","params":{"timestamp":1}}')).toEqual({
      kind: 'event',
      method: 'Page.loadEventFired',
      params: { timestamp: 1 },
    });
  });

  it('ignores what is not a protocol message instead of guessing', () => {
    expect(parseCdpMessage('not json')).toEqual({ kind: 'ignored' });
    expect(parseCdpMessage('{"id":"three"}')).toEqual({ kind: 'ignored' });
    expect(parseCdpMessage('42')).toEqual({ kind: 'ignored' });
  });

  it('reads stated fields only where they stand, at the type stated', () => {
    expect(stringFieldOf({ targetId: 't' }, 'targetId')).toBe('t');
    expect(stringFieldOf({ targetId: 7 }, 'targetId')).toBeUndefined();
    expect(stringFieldOf(undefined, 'targetId')).toBeUndefined();
    expect(numberFieldOf({ port: 8080 }, 'port')).toBe(8080);
    expect(numberFieldOf({ port: '8080' }, 'port')).toBeUndefined();
  });
});

describe('page errors', () => {
  it('states a console error with its arguments', () => {
    expect(
      pageErrorOf('Runtime.consoleAPICalled', {
        type: 'error',
        args: [{ value: 'worklet failed' }, { description: 'Error: 404' }],
      }),
    ).toBe('console error: worklet failed Error: 404');
  });

  it('states an uncaught exception and a browser log error', () => {
    expect(
      pageErrorOf('Runtime.exceptionThrown', {
        exceptionDetails: { text: 'Uncaught', exception: { description: 'TypeError: x' } },
      }),
    ).toBe('uncaught exception: TypeError: x');
    expect(
      pageErrorOf('Log.entryAdded', {
        entry: { level: 'error', text: 'Failed to load resource', url: 'http://x/a.wav' },
      }),
    ).toBe('browser log error: Failed to load resource (http://x/a.wav)');
  });

  it('leaves ordinary console output, warnings, and other events alone', () => {
    expect(pageErrorOf('Runtime.consoleAPICalled', { type: 'log', args: [] })).toBeUndefined();
    expect(
      pageErrorOf('Log.entryAdded', { entry: { level: 'warning', text: 'slow' } }),
    ).toBeUndefined();
    expect(pageErrorOf('Page.loadEventFired', {})).toBeUndefined();
  });
});

describe('the virtual key code a key code names', () => {
  it('states the letter keys by their letter', () => {
    expect(virtualKeyCodeOf('KeyA')).toBe(65);
    expect(virtualKeyCodeOf('KeyW')).toBe(87);
    expect(virtualKeyCodeOf('KeyZ')).toBe(90);
  });

  it('states the digit keys by their digit', () => {
    expect(virtualKeyCodeOf('Digit0')).toBe(48);
    expect(virtualKeyCodeOf('Digit9')).toBe(57);
  });

  it('states the named keys the run presses', () => {
    expect(virtualKeyCodeOf('ArrowLeft')).toBe(37);
    expect(virtualKeyCodeOf('ArrowUp')).toBe(38);
    expect(virtualKeyCodeOf('ArrowRight')).toBe(39);
    expect(virtualKeyCodeOf('ArrowDown')).toBe(40);
    expect(virtualKeyCodeOf('Backspace')).toBe(8);
    expect(virtualKeyCodeOf('Tab')).toBe(9);
    expect(virtualKeyCodeOf('Enter')).toBe(13);
    expect(virtualKeyCodeOf('Escape')).toBe(27);
    expect(virtualKeyCodeOf('Space')).toBe(32);
    expect(virtualKeyCodeOf('Home')).toBe(36);
    expect(virtualKeyCodeOf('Delete')).toBe(46);
  });

  it('states nothing for a code it does not know, rather than inventing one', () => {
    expect(virtualKeyCodeOf('MediaStop')).toBeUndefined();
    expect(virtualKeyCodeOf('Key')).toBeUndefined();
    expect(virtualKeyCodeOf('Keya')).toBeUndefined();
    expect(virtualKeyCodeOf('Digit')).toBeUndefined();
    expect(virtualKeyCodeOf('')).toBeUndefined();
  });
});

describe('the host headers file', () => {
  it('parses one rule and its headers, in order', () => {
    const parsed = parseHeadersFile(
      '/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n',
    );
    expect(parsed).toEqual({
      kind: 'parsed',
      rules: [
        {
          path: '/*',
          headers: [
            { name: 'X-Content-Type-Options', value: 'nosniff' },
            { name: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          ],
        },
      ],
    });
  });

  it('skips blank lines and comments, and keeps a value whole past its first colon', () => {
    const parsed = parseHeadersFile(
      '# a note\n\n/assets/*\n\tPermissions-Policy: camera=(), microphone=()\n',
    );
    expect(parsed).toEqual({
      kind: 'parsed',
      rules: [
        {
          path: '/assets/*',
          headers: [{ name: 'Permissions-Policy', value: 'camera=(), microphone=()' }],
        },
      ],
    });
  });

  it('parses an empty file to no rules', () => {
    expect(parseHeadersFile('')).toEqual({ kind: 'parsed', rules: [] });
  });

  it('refuses a header line standing before any path, naming its line', () => {
    const parsed = parseHeadersFile('  X-Test: 1\n/*\n  X-Test: 2\n');
    expect(parsed.kind).toBe('refused');
    if (parsed.kind === 'refused') {
      expect(parsed.reason).toContain('line 1');
    }
  });

  it('refuses a header line with no colon, and one with an empty name', () => {
    const noColon = parseHeadersFile('/*\n  X-Test 1\n');
    expect(noColon.kind).toBe('refused');
    const noName = parseHeadersFile('/*\n  : 1\n');
    expect(noName.kind).toBe('refused');
  });

  it('answers the headers of every matching rule for a path', () => {
    const parsed = parseHeadersFile(
      '/*\n  X-One: all\n  X-Two: all\n/index.html\n  X-Two: document\n',
    );
    if (parsed.kind !== 'parsed') {
      throw new Error('the fixture must parse');
    }
    expect(headersForPath(parsed.rules, '/index.html')).toEqual([
      { name: 'X-One', value: 'all' },
      { name: 'X-Two', value: 'document' },
    ]);
    expect(headersForPath(parsed.rules, '/sw.js')).toEqual([
      { name: 'X-One', value: 'all' },
      { name: 'X-Two', value: 'all' },
    ]);
  });

  it('matches a splat by the prefix before it, and nothing past it', () => {
    const parsed = parseHeadersFile('/assets/*\n  X-One: assets\n');
    if (parsed.kind !== 'parsed') {
      throw new Error('the fixture must parse');
    }
    expect(headersForPath(parsed.rules, '/assets/app.js')).toEqual([
      { name: 'X-One', value: 'assets' },
    ]);
    expect(headersForPath(parsed.rules, '/other/app.js')).toEqual([]);
  });
});
