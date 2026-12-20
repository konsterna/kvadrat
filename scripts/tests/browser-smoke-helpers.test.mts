import { describe, expect, it } from 'vitest';

import {
  chromiumCandidates,
  contentTypeFor,
  devToolsUrlFrom,
  numberFieldOf,
  pageErrorOf,
  parseCdpMessage,
  staticFileFor,
  stringFieldOf,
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
