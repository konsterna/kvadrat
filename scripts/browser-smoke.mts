/**
 * The committed browser smoke test (ADR 0026): the static export,
 * served on the loopback as a clean-URL host serves it - an
 * `.html` name redirected permanently to its extensionless
 * address, ADR 0037's addendum - and driven in headless
 * Chromium through the DevTools protocol, with Node's own HTTP
 * server, child process, and WebSocket and no dependency at all.
 *
 * What it states, end to end and in order: the export serves, the
 * headers its `_headers` file states stand on its answers and the
 * whole run stands under them, the link preview stands in the
 * document and its image in the export, and a
 * first run opens on the demo song with its eight tracks, the
 * service worker takes control with no redirected document in its
 * precache, and a reload under it opens the instrument again;
 * playing
 * the arrangement is non-silent at an analyser tap and the counter
 * moves; a real pointer edit (muting a track, project data through
 * a domain command) stands, Control-Z takes it back, and redo
 * reapplies it; the shell stands as stated - four modes at the far
 * left of their row and no loop mode, the song transport in Song
 * alone, selections connected in a track with radio semantics,
 * toggles standing alone with an LED, the Song screen's own
 * Settings button opening Song settings and Mixer there and
 * nowhere else, leaving Song stopping the
 * song, Space in a list starting nothing, and a clip auditioned
 * alone in Clips; one route to the source, in the Help menu alone;
 * Credits stating the release the page is, the demo's reserved
 * scenes counted in Song settings, kept by Cancel, cleared in one
 * command, and brought back by one undo;
 * a loop range enabled from past its end bringing the playhead to
 * its start; a track's sound chosen on its header in Song - the sounds the
 * song already plays grouped first, the kit in use marked - and no
 * assignment standing in Sounds (ADR 0031), the synth panel there
 * whole - a module powered on, a slider committed once and undone
 * whole, both keyboards sounding the preset alone, a slot's own
 * menu (ADR 0033); a drum pattern's kit
 * chosen in the clip frame's sound dialog as a temporary sound
 * alone (ADR 0054), the project, its history, and its autosave
 * untouched, and a note clip's source chosen there too - a preset
 * row, then a track row, the clip sounding through the preset; a
 * reload restores
 * the edits from the autosave; and, last, the same page at a
 * phone window (ADR 0036) - no page horizontal overflow and the
 * four mode tabs standing in the window in every mode, Play a
 * full touch target in Song, and the song sounding there; and the
 * playhead followed by the page (ADR 0038), on at a first run,
 * turning that narrow timeline to a cue stated far past it, left
 * alone with the switch off, and the switch kept over a reload;
 * the two axes apart and the compact chrome (ADR 0039 and 0040);
 * and the track strip (ADR 0041) - two rows of chips and a gutter
 * on a phone, the bars the column's width buys measured off the
 * ruler, mute and the sound through a track's sheet, the same
 * strip in a part, and the wide column whole after it.
 * No console
 * error, uncaught exception, browser log error, or unexpected
 * dialog stands at the end, with no allowlist: an error this run
 * learns to tolerate is an error nobody reads again.
 *
 * The analyser tap is injected by the protocol before any page
 * script runs, wrapping `AudioNode.prototype.connect` so that
 * whatever reaches the destination also reaches an analyser beside
 * it. The page carries no test hook, in production or anywhere
 * else, and the tap changes no sample the destination receives.
 * Non-silent is a measured floor (peak root mean square over
 * 50-millisecond windows), never a claim that anything was heard,
 * that a switch is inaudible, or that a whole song plays without
 * dropouts; those limits stand in docs/verification/web.md.
 *
 * Every wait polls a stated condition to a stated timeout; there is
 * no fixed sleep to tune until a slow runner passes. Ports are
 * chosen by the operating system and by Chromium (port zero both),
 * the profile is a fresh temporary directory removed afterward, and
 * the server binds 127.0.0.1 only - a secure context, so the
 * AudioWorklet and storage stand as they do on real hosting, and
 * nothing off the machine can reach it.
 *
 * Usage: `pnpm build && pnpm smoke:browser`, optionally with the
 * export directory as the one argument. Chromium is found through
 * `CHROMIUM_PATH`, `CHROME_PATH`, or `CHROME_BIN`, then `PATH`, then
 * the usual installed places (see `browser-smoke-helpers.mts`); a
 * stated path that does not exist is refused by name rather than
 * quietly replaced by another browser. Exit codes: 0 where every
 * check stood, 1 where a check or a wait failed, 2 where the run
 * could not start (no export, no Chromium). A failure leaves a
 * screenshot of the page as it stood, named in the output.
 *
 * This shell holds what a browser run is: a process, a socket, a
 * pending-call table, and errors arriving unasked. Those handles
 * are mutable by platform design, which is the marked lint
 * exception ADR 0026 states for this one file; every reading that
 * can be pure is pure beside it, and tested.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import {
  chromiumCandidates,
  cleanUrlRouteFor,
  contentTypeFor,
  devToolsUrlFrom,
  fieldOf,
  headersForPath,
  numberFieldOf,
  pageErrorOf,
  parseCdpMessage,
  parseHeadersFile,
  stringFieldOf,
  virtualKeyCodeOf,
  type HeaderRule,
} from './browser-smoke-helpers.mts';
import { APP_VERSION, buildStampOf, shortRevisionOf } from '../apps/web/src/state/version.ts';

/**
 * The build stamp the page must state in its header, derived the
 * way the build derived it: the environment's stated revision where
 * one stands, else the checkout's own `.git`, else `dev`. The smoke
 * reads the same two sources rather than trusting the page's word,
 * so a build that forgot its revision fails here by name.
 *
 * @returns The stamp the header must carry.
 */
const expectedBuildStamp = (): string => {
  const fromEnvironment = process.env['NEXT_PUBLIC_KVADRAT_REVISION'];
  if (fromEnvironment !== undefined) {
    return buildStampOf(APP_VERSION, shortRevisionOf(fromEnvironment));
  }
  try {
    const gitDirectory = join(import.meta.dirname, '..', '.git');
    const head = readFileSync(join(gitDirectory, 'HEAD'), 'utf8').trim();
    const hash = head.startsWith('ref: ')
      ? readFileSync(join(gitDirectory, head.slice('ref: '.length)), 'utf8').trim()
      : head;
    return buildStampOf(APP_VERSION, shortRevisionOf(hash));
  } catch {
    return buildStampOf(APP_VERSION, 'dev');
  }
};

/** One line of the run's own account of itself. */
const say = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

/** A pause between two polls of a stated condition, never a wait in itself. */
const pause = (milliseconds: number): Promise<void> =>
  new Promise((done) => {
    setTimeout(done, milliseconds);
  });

/**
 * A run that cannot start - no export, or no browser - named apart
 * from a failed check, so the exit code separates a broken page
 * from a missing tool.
 */
const setupFailure = (words: string): Error => {
  const failure = new Error(words);
  failure.name = 'KvadratSmokeSetupFailure';
  return failure;
};

/** Whether a thrown value is the setup failure above. */
const isSetupFailure = (value: unknown): value is Error =>
  value instanceof Error && value.name === 'KvadratSmokeSetupFailure';

const root = resolve(process.argv[2] ?? join(import.meta.dirname, '..', 'apps', 'web', 'out'));

/**
 * The host headers the export states for itself, in the `_headers`
 * file beside its document, read once before anything is served.
 * The deployment's host (Cloudflare Pages) answers with these; this
 * server answers with them too, by the same reading the helpers
 * test, so the run below stands under the headers the page ships
 * with - a policy that refused the worklet, a fetch, or a download
 * would fail here as it would there, and the run also states that
 * the headers stand on the answers themselves. An export with no
 * `_headers` states none, as plain hosting serves it; a file that
 * does not read refuses the run before a browser starts, because a
 * host would not half-apply it either.
 */
const statedHeaderRules = (): readonly HeaderRule[] => {
  const file = join(root, '_headers');
  if (!existsSync(file)) {
    return [];
  }
  const parsed = parseHeadersFile(readFileSync(file, 'utf8'));
  if (parsed.kind === 'refused') {
    throw setupFailure(`the export's _headers does not read: ${parsed.reason}`);
  }
  return parsed.rules;
};
const headerRules = statedHeaderRules();

const failures: string[] = [];
const pageErrors: string[] = [];
let checks = 0;

/**
 * The one native dialog this run asks for on purpose, where a check
 * states it first: answered as stated, and no page error recorded.
 * Every other native dialog is unexpected - recorded and dismissed -
 * because the page's own confirmations are the person's to answer,
 * and a run that accepts one it did not plan for proves nothing.
 */
let expectedDialog: 'accept' | undefined;

/** One stated check: counted, printed either way, and kept where it failed. */
const check = (name: string, stood: boolean, detail = ''): void => {
  checks += 1;
  if (stood) {
    say(`  ok    ${name}${detail === '' ? '' : ` (${detail})`}`);
  } else {
    failures.push(detail === '' ? name : `${name}: ${detail}`);
    say(`  FAIL  ${name}${detail === '' ? '' : ` (${detail})`}`);
  }
};

/** The Chromium this run drives, or a refusal naming what was tried. */
const findChromium = (): string => {
  const stated = ['CHROMIUM_PATH', 'CHROME_PATH', 'CHROME_BIN']
    .map((name) => ({ name, path: process.env[name] }))
    .find((entry) => entry.path !== undefined && entry.path.trim() !== '');
  if (stated?.path !== undefined && !existsSync(stated.path)) {
    throw setupFailure(
      `${stated.name} states ${stated.path}, which does not exist; refusing to drive a different browser than the one stated`,
    );
  }
  const candidates = chromiumCandidates(process.env, process.platform);
  const found = candidates.find((candidate) => existsSync(candidate));
  if (found === undefined) {
    throw setupFailure(
      `no Chromium found. Install Chrome or Chromium, or state one with CHROMIUM_PATH. Tried: ${candidates.join(', ')}`,
    );
  }
  return found;
};

/**
 * The first candidate that stands as a readable file, with its
 * bytes: a directory may stand where a page's clean address points,
 * and reading it refuses, which is the signal to move on.
 */
const firstReadable = async (
  rest: readonly string[],
): Promise<{ readonly file: string; readonly bytes: Buffer } | undefined> => {
  const [first, ...later] = rest;
  if (first === undefined) {
    return undefined;
  }
  const bytes = await readFile(first).catch(() => undefined);
  return bytes === undefined ? firstReadable(later) : { file: first, bytes };
};

/**
 * One request answered as a clean-URL host answers it (see
 * `cleanUrlRouteFor`): an `.html` name redirected permanently to
 * its clean address, the query carried over as such hosts carry it,
 * an extensionless address served from the file beside it, and a
 * refusal where the export holds nothing by either name. The
 * export's own stated headers (its `_headers`, above) stand on
 * every answer, as the deployment's host states them. This
 * server once served every name directly, and that kindness hid
 * the redirected precache that broke every reload on the real
 * deployment (ADR 0037, addendum); the stricter host is the one
 * worth smoking on.
 */
const serve = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
  const url = new URL(request.url ?? '/', 'http://127.0.0.1');
  const stated = Object.fromEntries(
    headersForPath(headerRules, url.pathname).map((header) => [header.name, header.value]),
  );
  const route = cleanUrlRouteFor(root, url.pathname);
  if (route.kind === 'redirect') {
    response.writeHead(308, { ...stated, location: `${route.location}${url.search}` });
    response.end();
    return;
  }
  const found = route.kind === 'files' ? await firstReadable(route.files) : undefined;
  if (found === undefined) {
    response.writeHead(404, { ...stated, 'content-type': 'text/plain; charset=utf-8' });
    response.end('not in the static export\n');
    return;
  }
  response.writeHead(200, {
    ...stated,
    'content-type': contentTypeFor(found.file),
    'cache-control': 'no-store',
  });
  response.end(found.bytes);
};

/**
 * The analyser tap, injected before any page script: whatever
 * connects to the destination also connects to an analyser beside
 * it, sampled every 50 milliseconds into a peak and a count of
 * windows above the silence floor. Plain page JavaScript, stated as
 * text because the protocol takes text; the page itself knows
 * nothing about it.
 */
const ANALYSER_TAP = `
window.__kvadratSmoke = { peak: 0, windows: 0, nonSilent: 0, context: null };
window.__kvadratSmokeReset = function () {
  window.__kvadratSmoke.peak = 0;
  window.__kvadratSmoke.windows = 0;
  window.__kvadratSmoke.nonSilent = 0;
};
(function () {
  var connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (destination) {
    if (destination !== undefined && destination === this.context.destination) {
      var context = this.context;
      window.__kvadratSmoke.context = context;
      if (context.__kvadratSmokeAnalyser === undefined) {
        context.__kvadratSmokeAnalyser = context.createAnalyser();
        context.__kvadratSmokeAnalyser.fftSize = 2048;
      }
      try { connect.call(this, context.__kvadratSmokeAnalyser); } catch (ignored) {}
    }
    return connect.apply(this, arguments);
  };
  setInterval(function () {
    var smoke = window.__kvadratSmoke;
    if (smoke.context === null || smoke.context.__kvadratSmokeAnalyser === undefined) { return; }
    var analyser = smoke.context.__kvadratSmokeAnalyser;
    var samples = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(samples);
    var sum = 0;
    samples.forEach(function (sample) { sum += sample * sample; });
    var rms = Math.sqrt(sum / samples.length);
    smoke.windows += 1;
    if (rms > 0.002) { smoke.nonSilent += 1; }
    if (rms > smoke.peak) { smoke.peak = rms; }
  }, 50);
})();
`;

/**
 * One MIDI keyboard that is not there, injected the same way the tap
 * is: `requestMIDIAccess` answered with a single input whose handler
 * the run can call with real bytes. The page carries no test hook
 * (ADR 0026 stands) - it asked the platform, and the platform here
 * is the protocol's. What this can never establish is a real device:
 * permission as a browser asks it, hot-plug as hardware does it,
 * latency as a hand feels it.
 */
const FAKE_MIDI = `
(function () {
  var input = { id: 'smoke-keys', name: 'Smoke Keys', manufacturer: '', onmidimessage: null };
  var access = { inputs: new Map([['smoke-keys', input]]), outputs: new Map(), onstatechange: null };
  window.__kvadratSmokeMidi = function (bytes) {
    if (input.onmidimessage !== null) { input.onmidimessage({ data: new Uint8Array(bytes) }); }
    return input.onmidimessage !== null;
  };
  Object.defineProperty(navigator, 'requestMIDIAccess', {
    value: function () { return Promise.resolve(access); },
    configurable: true,
  });
})();
`;

/** How the measured audio stands, in words a failure can carry. */
const audioWords = (audio: unknown): string =>
  `peak RMS ${(numberFieldOf(audio, 'peak') ?? 0).toFixed(3)}, ` +
  `${String(numberFieldOf(audio, 'nonSilent') ?? 0)} of ${String(numberFieldOf(audio, 'windows') ?? 0)} windows non-silent, ` +
  `context ${stringFieldOf(audio, 'state') ?? 'absent'} at ${String(numberFieldOf(audio, 'rate') ?? 0)} hertz`;

/** The whole run, against one browser and one served export. */
const run = async (): Promise<void> => {
  if (!existsSync(join(root, 'index.html'))) {
    throw setupFailure(
      `no static export at ${root} (index.html is missing); run pnpm build first, or state the export directory as the one argument`,
    );
  }
  const chromium = findChromium();
  const profile = await mkdtemp(join(tmpdir(), 'kvadrat-smoke-'));
  const server = createServer((request, response) => {
    void serve(request, response);
  });
  await new Promise<void>((done) => {
    server.listen(0, '127.0.0.1', done);
  });
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : undefined;
  if (port === undefined) {
    throw setupFailure('the smoke server stated no port');
  }
  const origin = `http://127.0.0.1:${String(port)}`;
  say(`Browser smoke: ${root}`);
  say(`  served at ${origin}/ and driven in ${chromium}`);

  // The headers the export states stand on its answers, checked
  // over HTTP before any browser starts: a header is a property of
  // the answer, not of the page a browser makes of it, and the run
  // below then stands under those same headers in the browser, so a
  // stated policy the page cannot work under fails there as it
  // would on the deployment. The preview image is asked for too:
  // it is the one file the link-preview metadata names, and it must
  // stand in the export for any crawler to find it.
  /** Whether one path is answered 200 with every header its file states for it. */
  const headersStand = async (path: string): Promise<boolean> => {
    const response = await fetch(`${origin}${path}`);
    return (
      response.status === 200 &&
      headersForPath(headerRules, path).every(
        (header) => response.headers.get(header.name) === header.value,
      )
    );
  };
  check(
    'the document is answered with the headers its file states',
    await headersStand('/'),
    `${String(headerRules.length)} stated rules`,
  );
  check(
    'the link preview image stands in the export, under the same headers',
    await headersStand('/social-preview.png'),
  );

  const browser: ChildProcess = spawn(
    chromium,
    [
      '--headless',
      // Hosted runners and containers commonly refuse the sandbox
      // and the shared memory a desktop profile expects; the page
      // under test is this repository's own export, on the loopback.
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      // The run presses Play with a real pointer either way; this
      // keeps a headless audio context from standing suspended for
      // want of a gesture the protocol already delivered.
      '--autoplay-policy=no-user-gesture-required',
      '--remote-debugging-port=0',
      '--remote-debugging-address=127.0.0.1',
      `--user-data-dir=${profile}`,
      '--window-size=1440,950',
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let browserNoise = '';
  browser.stderr?.on('data', (chunk: Buffer) => {
    browserNoise += chunk.toString('utf8');
  });

  let socket: WebSocket | undefined;
  let session: string | undefined;
  let capturePage: (() => Promise<string | undefined>) | undefined;
  try {
    /** The endpoint Chromium announces, waited for as a condition. */
    const endpoint = await (async (): Promise<string> => {
      const deadline = Date.now() + 30_000;
      /** One look for the announcement, then another, until the deadline. */
      const look = async (): Promise<string> => {
        const url = devToolsUrlFrom(browserNoise);
        if (url !== undefined) {
          return url;
        }
        if (browser.exitCode !== null) {
          throw setupFailure(
            `Chromium (${chromium}) exited with code ${String(browser.exitCode)} before announcing a DevTools endpoint:\n${browserNoise.trim()}`,
          );
        }
        if (Date.now() > deadline) {
          throw setupFailure(
            `Chromium (${chromium}) announced no DevTools endpoint within 30 seconds:\n${browserNoise.trim()}`,
          );
        }
        await pause(50);
        return look();
      };
      return look();
    })();

    socket = new WebSocket(endpoint);
    const wire = socket;
    await new Promise<void>((done, refuse) => {
      wire.addEventListener('open', () => {
        done();
      });
      wire.addEventListener('error', () => {
        refuse(setupFailure(`the DevTools socket at ${endpoint} refused the connection`));
      });
    });

    let nextId = 0;
    const pending = new Map<
      number,
      { readonly answer: (result: unknown) => void; readonly refuse: (words: Error) => void }
    >();
    /** One protocol call, answered, refused in the protocol's words, or timed out by name. */
    const call = (
      method: string,
      params: Readonly<Record<string, unknown>> = {},
      inSession?: string,
    ): Promise<unknown> =>
      new Promise((answer, refuse) => {
        nextId += 1;
        const id = nextId;
        const timer = setTimeout(() => {
          pending.delete(id);
          refuse(new Error(`DevTools call ${method} stated nothing within 20 seconds`));
        }, 20_000);
        pending.set(id, {
          answer: (result) => {
            clearTimeout(timer);
            answer(result);
          },
          refuse: (words) => {
            clearTimeout(timer);
            refuse(words);
          },
        });
        wire.send(
          JSON.stringify({
            id,
            method,
            params,
            ...(inSession === undefined ? {} : { sessionId: inSession }),
          }),
        );
      });
    wire.addEventListener('message', (event) => {
      const data: unknown = event.data;
      const message = parseCdpMessage(typeof data === 'string' ? data : '');
      if (message.kind === 'response') {
        pending.get(message.id)?.answer(message.result);
        pending.delete(message.id);
      } else if (message.kind === 'refused') {
        pending.get(message.id)?.refuse(new Error(`DevTools refused a call: ${message.message}`));
        pending.delete(message.id);
      } else if (message.kind === 'event') {
        const error = pageErrorOf(message.method, message.params);
        if (error !== undefined) {
          pageErrors.push(error);
        }
        if (message.method === 'Page.javascriptDialogOpening') {
          if (expectedDialog === 'accept') {
            expectedDialog = undefined;
            void call('Page.handleJavaScriptDialog', { accept: true }, session).catch(
              () => undefined,
            );
          } else {
            pageErrors.push(
              `unexpected dialog: ${stringFieldOf(message.params, 'message') ?? '(no words)'}`,
            );
            void call('Page.handleJavaScriptDialog', { accept: false }, session).catch(
              () => undefined,
            );
          }
        }
      }
    });

    const target = stringFieldOf(
      await call('Target.createTarget', { url: 'about:blank' }),
      'targetId',
    );
    session = stringFieldOf(
      await call('Target.attachToTarget', { targetId: target, flatten: true }),
      'sessionId',
    );
    if (session === undefined) {
      throw setupFailure('Chromium stated no session for the page it opened');
    }
    const inPage = session;
    /** One protocol call inside the page's session. */
    const page = (method: string, params: Readonly<Record<string, unknown>> = {}): Promise<unknown> =>
      call(method, params, inPage);

    await page('Page.enable');
    await page('Runtime.enable');
    await page('Log.enable');
    await page('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 950,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await page('Page.addScriptToEvaluateOnNewDocument', { source: ANALYSER_TAP });
    await page('Page.addScriptToEvaluateOnNewDocument', { source: FAKE_MIDI });
    capturePage = async () =>
      stringFieldOf(await page('Page.captureScreenshot', { format: 'png' }), 'data');

    /** One expression read in the page; an exception there is this run's failure, in words. */
    const read = async (expression: string): Promise<unknown> => {
      const answered = await page('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      const details = fieldOf(answered, 'exceptionDetails');
      if (details !== undefined) {
        throw new Error(
          `reading the page failed: ${stringFieldOf(fieldOf(details, 'exception'), 'description') ?? stringFieldOf(details, 'text') ?? expression}`,
        );
      }
      return fieldOf(fieldOf(answered, 'result'), 'value');
    };

    /**
     * A condition judged in this process, polled until it stands or
     * its timeout refuses it by name. Values the page stated are
     * compared here, never interpolated back into evaluated code:
     * page data is data, and no encoding of it becomes a program.
     */
    const waitUntil = async (
      name: string,
      stands: () => Promise<boolean>,
      timeout = 20_000,
    ): Promise<void> => {
      const deadline = Date.now() + timeout;
      /** One poll, then another, until the condition or the deadline. */
      const poll = async (): Promise<void> => {
        if (await stands()) {
          return;
        }
        if (Date.now() > deadline) {
          throw new Error(
            `timed out after ${String(timeout)} milliseconds waiting for ${name}` +
              (pageErrors.length === 0 ? '' : `; the page has stated: ${pageErrors.join(' | ')}`),
          );
        }
        await pause(50);
        return poll();
      };
      return poll();
    };

    /** A fixed expression, written in this file alone, polled in the page. */
    const waitFor = async (name: string, expression: string, timeout = 20_000): Promise<void> =>
      waitUntil(name, async () => (await read(`Boolean(${expression})`)) === true, timeout);

    /**
     * A real pointer press at a point the page states: an element a
     * selector cannot name alone - a menu by its word, a bar line on
     * the ruler - still gets the pointer a hand would give it, never
     * a scripted click.
     */
    const pressPoint = async (name: string, expression: string): Promise<void> => {
      const at = await read(expression);
      const x = numberFieldOf(at, 'x');
      const y = numberFieldOf(at, 'y');
      if (x === undefined || y === undefined) {
        throw new Error(`${name} stands with no point to press`);
      }
      await page('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await page('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x,
        y,
        button: 'left',
        buttons: 1,
        clickCount: 1,
      });
      await page('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x,
        y,
        button: 'left',
        buttons: 0,
        clickCount: 1,
      });
    };

    /** A real pointer press at the middle of the one element a selector names. */
    const press = async (name: string, selector: string): Promise<void> => {
      await waitFor(`${name} to stand`, `document.querySelector(${JSON.stringify(selector)}) !== null`);
      const sized = await read(
        `(() => { const e = document.querySelector(${JSON.stringify(selector)}); ` +
          `return e.getBoundingClientRect().width; })()`,
      );
      if (typeof sized !== 'number' || sized === 0) {
        throw new Error(`${name} (${selector}) stands with no size to press`);
      }
      await pressPoint(
        name,
        `(() => { const e = document.querySelector(${JSON.stringify(selector)}); ` +
          `e.scrollIntoView({ block: 'center', behavior: 'instant' }); ` +
          `const b = e.getBoundingClientRect(); ` +
          `return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`,
      );
    };

    /** Control-Z as real key events, the way a hand states it. */
    const controlZ = async (): Promise<void> => {
      const key = { key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 2 };
      await page('Input.dispatchKeyEvent', { type: 'keyDown', ...key });
      await page('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
    };


    /** A point the page states, read whole or refused by name. */
    const pointOf = async (
      name: string,
      expression: string,
    ): Promise<{ readonly x: number; readonly y: number }> => {
      const at = await read(expression);
      const x = numberFieldOf(at, 'x');
      const y = numberFieldOf(at, 'y');
      if (x === undefined || y === undefined) {
        throw new Error(`${name} stands with no point`);
      }
      return { x, y };
    };

    /** A real right-click at a point the page states (ADR 0032). */
    const rightPressPoint = async (name: string, expression: string): Promise<void> => {
      const { x, y } = await pointOf(name, expression);
      await page('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await page('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x,
        y,
        button: 'right',
        buttons: 2,
        clickCount: 1,
      });
      await page('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x,
        y,
        button: 'right',
        buttons: 0,
        clickCount: 1,
      });
    };

    /** A real right-click at the middle of the one element a selector names. */
    const rightPress = async (name: string, selector: string): Promise<void> => {
      await waitFor(`${name} to stand`, `document.querySelector(${JSON.stringify(selector)}) !== null`);
      await rightPressPoint(
        name,
        `(() => { const e = document.querySelector(${JSON.stringify(selector)}); ` +
          `e.scrollIntoView({ block: 'center', behavior: 'instant' }); ` +
          `const b = e.getBoundingClientRect(); ` +
          `return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`,
      );
    };

    /**
     * A real drag between two points the page states, in steps with the
     * button held, so the gesture's own threshold, preview, and release
     * all stand as a hand states them - never a scripted drop.
     */
    const dragBetween = async (
      name: string,
      fromExpression: string,
      toExpression: string,
    ): Promise<void> => {
      const from = await pointOf(`${name}, its start`, fromExpression);
      const to = await pointOf(`${name}, its end`, toExpression);
      await page('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y });
      await page('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x: from.x,
        y: from.y,
        button: 'left',
        buttons: 1,
        clickCount: 1,
      });
      const steps = [0.25, 0.5, 0.75, 1];
      /** The held pointer, step by step to the end. */
      const walk = async (rest: readonly number[]): Promise<void> => {
        const [first, ...later] = rest;
        if (first === undefined) {
          return;
        }
        await page('Input.dispatchMouseEvent', {
          type: 'mouseMoved',
          x: from.x + (to.x - from.x) * first,
          y: from.y + (to.y - from.y) * first,
          button: 'left',
          buttons: 1,
        });
        await pause(60);
        return walk(later);
      };
      await walk(steps);
      await page('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x: to.x,
        y: to.y,
        button: 'left',
        buttons: 0,
        clickCount: 1,
      });
    };

    /**
     * The stated fields of one key event: the key, its code, its
     * modifiers, and - where the code names one - the virtual key
     * code a real keyboard states with it. The virtual code is not
     * decoration: the browser runs its native editing commands (a
     * field's select-all) off it alone, so an event without it
     * leaves a field's text standing where a hand's Control-A would
     * have selected it whole.
     */
    const keyEventOf = (
      key: string,
      code: string,
      modifiers: number,
    ): Readonly<Record<string, unknown>> => {
      const virtual = virtualKeyCodeOf(code);
      return virtual === undefined
        ? { key, code, modifiers }
        : {
            key,
            code,
            modifiers,
            windowsVirtualKeyCode: virtual,
            nativeVirtualKeyCode: virtual,
          };
    };

    /** One key as real events, modifiers stated where a shortcut asks. */
    const keyPress = async (key: string, code: string, modifiers = 0): Promise<void> => {
      const event = keyEventOf(key, code, modifiers);
      await page('Input.dispatchKeyEvent', { type: 'keyDown', ...event });
      await page('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
    };

    /** One key down, held: a held note sounds while it stands. */
    const keyDown = async (key: string, code: string): Promise<void> => {
      await page('Input.dispatchKeyEvent', { type: 'keyDown', ...keyEventOf(key, code, 0) });
    };

    /** The held key let go. */
    const keyUp = async (key: string, code: string): Promise<void> => {
      await page('Input.dispatchKeyEvent', { type: 'keyUp', ...keyEventOf(key, code, 0) });
    };

    /** The measured audio since the tap was last reset. */
    const audio = async (): Promise<unknown> =>
      read(
        `({ peak: window.__kvadratSmoke.peak, windows: window.__kvadratSmoke.windows, ` +
          `nonSilent: window.__kvadratSmoke.nonSilent, ` +
          `rate: window.__kvadratSmoke.context === null ? 0 : window.__kvadratSmoke.context.sampleRate, ` +
          `state: window.__kvadratSmoke.context === null ? 'absent' : window.__kvadratSmoke.context.state })`,
      );

    /**
     * Non-silence as a condition, not a duration: a peak well above
     * the floor and at least half of a stated span of windows above
     * it, so one click at a boundary cannot pass for a song.
     */
    const waitForSound = async (name: string): Promise<unknown> => {
      await waitFor(
        `${name} to sound`,
        `window.__kvadratSmoke.windows >= 24 && window.__kvadratSmoke.peak > 0.02 && ` +
          `window.__kvadratSmoke.nonSilent * 2 >= window.__kvadratSmoke.windows`,
        30_000,
      );
      return audio();
    };

    // Text content, not inner text: the title is uppercased by CSS,
    // and the song's title is what the project states, not its
    // dress. The title stands on the song bar's own row (ADR 0045),
    // as the panel's own label - the header states the build
    // instead, and the structure strip under the row names the
    // blocks alone.
    const titleStands = `document.querySelector('[data-song-title]') !== null && document.querySelector('[data-song-title]').textContent.includes('Song - Soda Pop Heart')`;
    const mute = '[data-track="1"] button[aria-label^="Mute"]';
    const muted = `document.querySelector(${JSON.stringify(mute)})?.getAttribute('aria-pressed')`;

    // The export serves, and a first run opens on the demo.
    await page('Page.navigate', { url: `${origin}/` });
    await waitFor('the demo song to open', titleStands);
    await waitFor('the arrangement to stand', `document.querySelectorAll('[data-track]').length === 8`);
    const opening = await read(
      `({ placements: document.querySelectorAll('[data-placement]').length, ` +
        `autosave: localStorage.getItem('kvadrat.autosave'), ` +
        `header: [...document.querySelector('header').children].map((e) => e.textContent.trim()).filter((t) => t !== '').join(' | ') })`,
    );
    check('a first run opens on Soda Pop Heart', true, stringFieldOf(opening, 'header') ?? '');
    check(
      'the header states the build, version and revision, and no title',
      (await read(`document.querySelector('[data-build-stamp]')?.dataset.buildStamp ?? ''`)) ===
        expectedBuildStamp() &&
        (await read(`document.querySelector('header').textContent.includes('Soda Pop Heart')`)) ===
          false,
      expectedBuildStamp(),
    );
    check(
      'the document states its link preview: title, card, and the image by its absolute address',
      (await read(
        `document.querySelector('meta[property="og:title"]')?.content === 'Kvadrat' && ` +
          `document.querySelector('meta[property="og:type"]')?.content === 'website' && ` +
          `(document.querySelector('meta[property="og:image"]')?.content ?? '').endsWith('/social-preview.png') && ` +
          `document.querySelector('meta[name="twitter:card"]')?.content === 'summary_large_image'`,
      )) === true,
    );
    check(
      'eight tracks with the demo placed',
      (numberFieldOf(opening, 'placements') ?? 0) > 40,
      `${String(numberFieldOf(opening, 'placements') ?? 0)} placements`,
    );
    check('no autosave before the first edit', fieldOf(opening, 'autosave') === null);
    check(
      'Follow stands on at a first run, a toggle in Song',
      (await read(
        `document.querySelector('[data-action="follow-playhead"]')?.getAttribute('aria-pressed')`,
      )) === 'true',
    );

    // The worker, on this clean-URL host, before any edit stands to
    // be lost (ADR 0037, addendum). The first load registers it and
    // its install precaches index.html through the host's 308 to the
    // root; a response kept redirected is one the browser refuses
    // from a worker to a navigation, which is exactly how the real
    // deployment opened once and failed every reload while this run,
    // on a server that served the name directly, stayed green. So:
    // wait until the worker actually controls the page - install is
    // asynchronous, and a reload raced ahead of it would prove
    // nothing - read the precached document's own standing, then
    // reload under the worker and open the instrument again. Early,
    // because no edit, audition, or window standing yet can be
    // disturbed by it, and every later reload in this run then also
    // stands under the worker.
    await waitFor(
      'the service worker to control the page',
      `navigator.serviceWorker !== undefined && navigator.serviceWorker.controller !== null`,
      30_000,
    );
    const cachedDocument = await read(
      `(async () => { const names = await caches.keys(); ` +
        `const shell = names.find((name) => name.startsWith('kvadrat-shell-')); ` +
        `if (shell === undefined) { return 'no shell cache'; } ` +
        `const kept = await (await caches.open(shell)).match('index.html'); ` +
        `return kept === undefined ? 'missing' : kept.redirected ? 'redirected' : 'whole'; })()`,
    );
    check(
      'the precached document is not a redirected response',
      cachedDocument === 'whole',
      String(cachedDocument),
    );
    await page('Page.reload');
    await waitFor('the song to open under the worker', titleStands);
    await waitFor(
      'the arrangement to stand under the worker',
      `document.querySelectorAll('[data-track]').length === 8`,
    );
    check('a reload under the service worker opens the instrument on a clean-URL host', true);

    // One route to the source: the Help menu's GitHub item, and no
    // second link standing in the status strip. Credits keeps its
    // attribution links; they are not open here and not this check's.
    await pressPoint(
      'the Help menu',
      `(() => { const e = [...document.querySelectorAll('[role="menubar"] button')] ` +
        `.find((b) => b.textContent.trim() === 'Help'); ` +
        `const b = e.getBoundingClientRect(); ` +
        `return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`,
    );
    await waitFor(
      'the Help menu to open',
      `[...document.querySelectorAll('[role="menuitem"]')].some((e) => e.textContent.includes('GitHub'))`,
    );
    check(
      'GitHub stands once, in the Help menu, with no status-strip link',
      (await read(
        `[...document.querySelectorAll('[role="menuitem"]')]` +
          `.filter((e) => e.textContent.trim() === 'GitHub').length === 1 && ` +
          `[...document.querySelectorAll('a')].filter((a) => a.textContent.trim() === 'GitHub').length === 0`,
      )) === true,
    );
    // Credits, from that same menu, stating the release first: the
    // version the page was built as, read off the page and judged
    // here against the constant the build carried.
    await pressPoint(
      'Credits, in the Help menu',
      `(() => { const e = [...document.querySelectorAll('[role="menuitem"]')] ` +
        `.find((b) => b.textContent.trim() === 'Credits'); ` +
        `const b = e.getBoundingClientRect(); ` +
        `return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`,
    );
    await waitFor('the credits dialog', `document.querySelector('[data-panel="credits"]') !== null`);
    check(
      'Credits state the release the page is',
      (await read(`document.querySelector('[data-app-version]')?.dataset.appVersion ?? ''`)) ===
        APP_VERSION &&
        (await read(
          `document.querySelector('[data-app-version]').textContent.includes('Kvadrat')`,
        )) === true,
      APP_VERSION,
    );
    const escape = { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 };
    await page('Input.dispatchKeyEvent', { type: 'keyDown', ...escape });
    await page('Input.dispatchKeyEvent', { type: 'keyUp', ...escape });
    await waitFor(
      'the credits and the Help menu to close',
      `document.querySelector('[data-panel="credits"]') === null && document.querySelector('[role="menu"]') === null`,
    );

    // The arrangement plays, non-silently, and time moves.
    await read('window.__kvadratSmokeReset()');
    await press('Play', '[data-action="play"]');
    await waitFor(
      'the transport to play',
      `document.querySelector('[data-action="play"]').textContent.includes('Pause')`,
    );
    const arrangement = await waitForSound('the arrangement');
    check('the arrangement is non-silent', true, audioWords(arrangement));
    await waitFor(
      'the counter to move off the first beat',
      `document.querySelector('[aria-label="Position"]').textContent.trim() !== '001.1'`,
    );
    check(
      'the counter moves while playing',
      true,
      String(await read(`document.querySelector('[aria-label="Position"]').textContent.trim()`)),
    );
    await press('Stop', '[data-action="stop"]');
    await waitFor(
      'the transport to stop',
      `document.querySelector('[data-action="play"]').textContent.includes('Play')`,
    );

    // One real edit, taken back by the keyboard and reapplied.
    await press('the second track mute', mute);
    await waitFor('the mute to stand', `${muted} === 'true'`);
    check(
      'a pointer edit stands as project data',
      (await read(`document.querySelector('[data-action="undo"]').disabled`)) === false &&
        typeof (await read(`localStorage.getItem('kvadrat.autosave')`)) === 'string',
      'track muted, undo offered, autosave written',
    );
    await controlZ();
    await waitFor('Control-Z to take the edit back', `${muted} === 'false'`);
    check('Control-Z undoes the edit', true);
    await press('Redo', '[data-action="redo"]');
    await waitFor('redo to reapply the edit', `${muted} === 'true'`);
    check('redo reapplies it', true);

    // A loop range enabled from past its end (ADR 0031): the engine
    // never loops a position stated there, so the screen brings the
    // playhead to the range start instead of lighting a toggle over
    // bars playback would never reach. Stopped, so the counter states
    // the cue exactly; the sounding case is the same seek, tested
    // purely and owed real hardware like every other switch.
    await pressPoint(
      'bar 9 on the ruler',
      `(() => { const line = [...document.querySelectorAll('[data-ruler] span')] ` +
        `.find((e) => e.textContent.trim() === '9'); ` +
        `line.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); ` +
        `const r = document.querySelector('[data-ruler]').getBoundingClientRect(); ` +
        `return { x: line.getBoundingClientRect().left + 4, y: r.top + r.height / 2 }; })()`,
    );
    await waitFor(
      'the cue at bar 9, past the first four bars',
      `document.querySelector('[aria-label="Position"]').textContent.trim() === '009.1'`,
    );
    await press('the loop toggle, from past its end', '[data-action="loop"]');
    await waitFor(
      'the loop standing and the playhead brought to its start',
      `document.querySelector('[data-action="loop"]').getAttribute('aria-pressed') === 'true' && ` +
        `document.querySelector('[data-loop-range]') !== null && ` +
        `document.querySelector('[aria-label="Position"]').textContent.trim() === '001.1'`,
    );
    check(
      'enabling a loop past its end seeks to its start',
      (await read(
        `document.querySelector('[data-action="loop"]').getAttribute('aria-label') === 'Loop bars 1-4'`,
      )) === true,
      String(await read(`document.querySelector('[data-loop-range]').dataset.loopRange`)),
    );
    // The transport toggles state by their icon's own color, no
    // lamp beside the pictogram and no range text in the box
    // (ADR 0055): a filled cream ground with the pictogram ink
    // on it while the range stands, a transparent ground and a
    // dim pictogram when it is put down - dim against lit alone
    // did not read, so the on standing is a tile (ADR 0055,
    // addendum) - the button the shell's fixed square either way.
    const loopLit = await read(
      `(() => { const e = document.querySelector('[data-action="loop"]'); ` +
        `const box = e.getBoundingClientRect(); const style = getComputedStyle(e); ` +
        `return { color: style.color, background: style.backgroundColor, led: e.querySelector('[data-led]') !== null, ` +
        `tone: e.dataset.pressedTone ?? '', width: Math.round(box.width), height: Math.round(box.height) }; })()`,
    );
    check(
      'the loop states its standing as a filled tile, at the fixed square',
      stringFieldOf(loopLit, 'color') === 'rgb(16, 16, 19)' &&
        stringFieldOf(loopLit, 'background') === 'rgb(240, 230, 210)' &&
        fieldOf(loopLit, 'led') === false &&
        stringFieldOf(loopLit, 'tone') === 'icon' &&
        numberFieldOf(loopLit, 'width') === numberFieldOf(loopLit, 'height'),
      `color ${stringFieldOf(loopLit, 'color') ?? ''} on ${stringFieldOf(loopLit, 'background') ?? ''}, ` +
        `${String(numberFieldOf(loopLit, 'width') ?? -1)} by ${String(numberFieldOf(loopLit, 'height') ?? -1)}`,
    );
    await press('the loop toggle off', '[data-action="loop"]');
    await waitFor(
      'the loop off again',
      `document.querySelector('[data-action="loop"]').getAttribute('aria-pressed') === 'false'`,
    );
    check(
      'the loop stands unfilled and dim with the range down',
      (await read(
        `(() => { const style = getComputedStyle(document.querySelector('[data-action="loop"]')); ` +
          `return style.color === 'rgb(185, 176, 160)' && style.backgroundColor === 'rgba(0, 0, 0, 0)'; })()`,
      )) === true,
    );

    // A track's sound, on the track (ADR 0031): the header beside
    // mute and solo opens the picker, a different occupied slot is
    // chosen and used, and the header states it. The drum header
    // states the kit as the project's, and is cancelled unchanged.
    await press('the first track header', '[data-track-sound="0"]');
    await waitFor(
      'the track sound dialog',
      `document.querySelector('[data-track-sound-dialog="0"]') !== null && ` +
        `document.querySelectorAll('[data-track-sound-slot]').length > 1`,
    );
    const soundGroups = await read(
      `(() => { const groups = [...document.querySelectorAll('[data-sound-group]')]; ` +
        `const slots = (g) => [...g.querySelectorAll('[data-track-sound-slot]')]; ` +
        `const meta = (e) => e.children[2].textContent; ` +
        `return { order: groups.map((g) => g.dataset.soundGroup).join(','), ` +
        `headings: groups.map((g) => g.querySelector('p').textContent.trim()).join(','), ` +
        `used: groups.length > 0 ? slots(groups[0]).length : 0, ` +
        `current: document.querySelectorAll('[data-current-sound]').length, ` +
        `currentUsed: groups.length > 0 && groups[0].querySelector('[data-current-sound]') !== null, ` +
        `currentWords: document.querySelector('[data-current-sound]')?.children[2].textContent ?? '', ` +
        `usedStateTracks: groups.length > 0 && slots(groups[0]).every((e) => meta(e).includes('/ track')), ` +
        `unusedStateNone: groups.length > 1 && slots(groups[1]).every((e) => !meta(e).includes('/ track')) }; })()`,
    );
    check(
      'the sounds in use stand first, with their tracks, the current marked',
      stringFieldOf(soundGroups, 'order') === 'used-in-song,not-used' &&
        stringFieldOf(soundGroups, 'headings') === 'Used in this song,Not used' &&
        (numberFieldOf(soundGroups, 'used') ?? 0) > 1 &&
        numberFieldOf(soundGroups, 'current') === 1 &&
        fieldOf(soundGroups, 'currentUsed') === true &&
        (stringFieldOf(soundGroups, 'currentWords') ?? '').includes('/ track') &&
        (stringFieldOf(soundGroups, 'currentWords') ?? '').includes('/ current') &&
        fieldOf(soundGroups, 'usedStateTracks') === true &&
        fieldOf(soundGroups, 'unusedStateNone') === true,
      `${String(numberFieldOf(soundGroups, 'used') ?? 0)} in use, current ${stringFieldOf(soundGroups, 'currentWords') ?? ''}`,
    );
    const chosenSound = await read(
      `(() => { const e = [...document.querySelectorAll('[data-track-sound-slot]')] ` +
        `.find((row) => row.getAttribute('aria-checked') !== 'true'); ` +
        `return { slot: e.dataset.trackSoundSlot, name: e.children[1].textContent.trim(), ` +
        `audition: document.querySelector('[data-action="audition-track-sound"]') !== null, ` +
        `search: document.querySelector('[data-field="track-sound-search"]') !== null }; })()`,
    );
    // The slot as a number in its stated range, or no slot: a selector
    // below is built from the number alone, never from page text.
    const slotStated = Number(stringFieldOf(chosenSound, 'slot'));
    const chosenSlot =
      Number.isInteger(slotStated) && slotStated >= 0 && slotStated < 256 ? String(slotStated) : '';
    const chosenName = stringFieldOf(chosenSound, 'name') ?? '';
    check(
      'the track dialog picks a slot, with search and an audition',
      chosenSlot !== '' &&
        chosenName !== '' &&
        fieldOf(chosenSound, 'audition') === true &&
        fieldOf(chosenSound, 'search') === true,
      `slot ${chosenSlot} ${chosenName}`,
    );
    await press('another preset slot', `[data-track-sound-slot="${chosenSlot}"]`);
    await waitFor(
      'the slot stated',
      `document.querySelector('[data-track-sound-slot="${chosenSlot}"]').getAttribute('aria-checked') === 'true' && ` +
        `document.querySelector('[data-action="audition-track-sound"]').disabled === false`,
    );
    await read('window.__kvadratSmokeReset()');
    await press('Audition C4', '[data-action="audition-track-sound"]');
    await waitFor('the preset alone to sound', `window.__kvadratSmoke.peak > 0.01`);
    check('the chosen preset auditions before it is used', true, audioWords(await audio()));
    await press('Use this sound', '[data-action="use-track-sound"]');
    await waitUntil('the dialog closed over the track stating its new sound', async () => {
      const stood = await read(
        `({ dialog: document.querySelector('[data-track-sound-dialog]') === null, ` +
          `header: document.querySelector('[data-track-sound="0"]')?.textContent ?? '' })`,
      );
      return (
        fieldOf(stood, 'dialog') === true &&
        (stringFieldOf(stood, 'header') ?? '').includes(chosenName)
      );
    });
    check('a preset is assigned from the track header in Song', true, chosenName);
    await press('the drum track header', '[data-track-sound="7"]');
    await waitFor(
      'the drum kit dialog',
      `document.querySelector('[data-track-sound-dialog="7"]') !== null`,
    );
    check(
      'the drum dialog states one kit for the whole project, the one in use marked',
      (await read(
        `document.querySelector('[data-kit-scope="project"]') !== null && ` +
          `document.querySelectorAll('[data-field="track-sound-kit"] [role="radio"]').length === 2 && ` +
          `[...document.querySelectorAll('[data-field="track-sound-kit"] [role="radio"]')]` +
          `.filter((e) => e.textContent.includes('(in use)')).length === 1 && ` +
          `document.querySelector('[data-field="track-sound-kit"] [data-value="acoustic"]').textContent.includes('(in use)') && ` +
          `document.querySelector('[data-action="audition-drum-kick"]') !== null`,
      )) === true,
    );
    await read('window.__kvadratSmokeReset()');
    await press('the kick, from the kit stated', '[data-action="audition-drum-kick"]');
    await waitFor('the kick to sound', `window.__kvadratSmoke.peak > 0.01`);
    check('the kit auditions before it is chosen', true, audioWords(await audio()));
    await press('Cancel, the kit unchanged', '[data-action="cancel-track-sound"]');
    await waitFor('the kit dialog closed', `document.querySelector('[data-track-sound-dialog]') === null`);

    // Sounds makes sounds and assigns nothing: no track strip, no
    // assign select or press, the slots themselves standing whole.
    await press('the sounds mode', '[data-action="mode-sounds"]');
    await waitFor('the preset editor', `document.querySelector('[data-preset-editor]') !== null`);
    check(
      'Sounds carries no track assignment',
      (await read(
        `document.querySelector('[data-action="assign-preset"]') === null && ` +
          `document.querySelector('[data-field="assign-track"]') === null && ` +
          `document.querySelector('[data-track-sound]') === null && ` +
          `document.querySelectorAll('[data-preset-slot]').length > 1`,
      )) === true,
    );
    // The synth panel (ADR 0033): modules over a keyboard, sliders at
    // the domain's bounds, the page itself never scrolling.
    check(
      'the synth panel stands whole, the page unscrolling',
      (await read(
        `document.querySelectorAll('[data-preset-slot]').length === 256 && ` +
          `document.querySelector('[data-scope]') !== null && ` +
          `document.querySelector('[data-envelope="volume"]') !== null && ` +
          `document.querySelectorAll('[data-audition-key]').length === 25 && ` +
          `document.querySelector('[data-field="vibrato-rate"]')?.type === 'range' && ` +
          `document.documentElement.scrollHeight <= window.innerHeight`,
      )) === true,
    );
    await press('the arpeggio, on', '[data-action="add-arpeggio"]');
    await waitFor(
      'the arpeggio steps',
      `document.querySelector('[data-arpeggio]')?.dataset.arpeggio === '0,4,7,12'`,
    );
    check('a module powers on by its LED toggle', true);
    await controlZ();
    await waitFor(
      'the arpeggio undone',
      `document.querySelector('[data-arpeggio]')?.dataset.arpeggio === 'none'`,
    );
    const vibratoBefore = await read(
      `document.querySelector('[data-vibrato]')?.dataset.vibrato`,
    );
    await read(`document.querySelector('[data-field="vibrato-rate"]').focus(); true`);
    await keyPress('ArrowRight', 'ArrowRight');
    await waitFor(
      'the vibrato rate moved',
      `document.querySelector('[data-vibrato]')?.dataset.vibrato !== ${JSON.stringify(vibratoBefore)}`,
    );
    check('a slider commits once, in its unit', true, String(vibratoBefore));
    await read(`document.activeElement.blur(); true`);
    await controlZ();
    await waitFor(
      'the slider undone whole',
      `document.querySelector('[data-vibrato]')?.dataset.vibrato === ${JSON.stringify(vibratoBefore)}`,
    );
    await read('window.__kvadratSmokeReset()');
    await keyDown('w', 'KeyW');
    await waitFor('the held computer key to sound', `window.__kvadratSmoke.peak > 0.01`);
    await keyUp('w', 'KeyW');
    check(
      'the computer keyboard auditions the preset alone',
      (await read(`document.querySelector('[data-last-note]')?.dataset.lastNote`)) === '62',
    );
    await press('an on-screen key', '[data-audition-key="64"]');
    check(
      'the on-screen keyboard sounds its key',
      (await read(`document.querySelector('[data-last-note]')?.dataset.lastNote`)) === '64',
    );
    await rightPressPoint(
      'a preset slot',
      `(() => { const e = document.querySelector('[data-preset-slot="2"]'); ` +
        `e.scrollIntoView({ block: 'center', behavior: 'instant' }); ` +
        `const b = e.getBoundingClientRect(); ` +
        `return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`,
    );
    await waitFor(
      'the slot menu',
      `document.querySelector('[data-context-menu] [data-menu-item="Duplicate"]') !== null`,
    );
    check('a slot states its own verbs on a right-click', true);
    await keyPress('Escape', 'Escape');

    await press('the song mode, after Sounds', '[data-action="mode-song"]');
    await waitFor('the arrangement after Sounds', `document.querySelectorAll('[data-track]').length === 8`);

    // The sequence, one instance's exceptions, and the part itself:
    // selection only; the autosaved mute and track sound stand.
    await waitFor(
      'the song sequence',
      `document.querySelectorAll('[data-sequence] [data-instance]').length >= 2`,
    );
    await press('the first instance', '[data-sequence] [data-instance]');
    await waitFor(
      'the instance inspector',
      `document.querySelector('[data-instance-inspector]') !== null && document.querySelectorAll('[data-silence-track]').length === 8`,
    );
    check('an instance selects into its exceptions', true);

    // The label is edited from the title (ADR 0053 addendum): no
    // form stands in the inspector's line - the title's press, the
    // pencil beside the name, opens the one dialog holding the
    // field, its commit restates the name on the inspector and the
    // block alike, and empty text gives the part's name back.
    check(
      'no label form stands in the inspector line',
      (await read(
        `document.querySelector('[data-instance-inspector] [data-field="instance-label"]') === null && ` +
          `document.querySelector('[data-action="instance-label-set"]') === null && ` +
          `document.querySelector('[data-action="instance-label-edit"]') !== null`,
      )) === true,
    );
    await press('the instance title, for its label', '[data-action="instance-label-edit"]');
    await waitFor(
      'the label dialog',
      `document.querySelector('[data-field="instance-label"]') !== null`,
    );
    await read(`document.querySelector('[data-field="instance-label"]').focus(); true`);
    await page('Input.insertText', { text: 'smoke ending' });
    await press('Set label, in the dialog', '[data-action="instance-label-set"]');
    await waitFor(
      'the label dialog closed by its commit',
      `document.querySelector('[data-field="instance-label"]') === null`,
    );
    check(
      'the title press edits the label in a dialog',
      (await read(
        `document.querySelector('[data-instance-inspector]').textContent.includes('smoke ending') && ` +
          `document.querySelector('[data-sequence] [data-instance]').textContent.includes('smoke ending')`,
      )) === true,
    );
    await press('the instance title again', '[data-action="instance-label-edit"]');
    await waitFor(
      'the label dialog again',
      `document.querySelector('[data-field="instance-label"]') !== null`,
    );
    await read(`document.querySelector('[data-field="instance-label"]').focus(); true`);
    await keyPress('a', 'KeyA', 2);
    await keyPress('Backspace', 'Backspace');
    await press('Set label, clearing it', '[data-action="instance-label-set"]');
    await waitFor(
      'the label cleared',
      `!document.querySelector('[data-instance-inspector]').textContent.includes('smoke ending')`,
    );
    check('an empty label gives the part name back', true);

    // The exception grid (ADR 0053): every track and bar of the
    // part as a cell, a cell press opening its exception dialog, a
    // pick stated in the cell itself, and the part pick clearing
    // it again - set and cleared, both visible in the grid's state.
    await waitFor(
      'the exception grid',
      `document.querySelectorAll('[data-exception-cell]').length === 32`,
    );
    check('the exception grid states every track and bar of the part', true);
    const freeCell = await read(
      `document.querySelector('[data-exception-cell][data-cell-state="part"]')?.dataset.exceptionCell`,
    );
    if (typeof freeCell !== 'string') {
      throw new Error('no plain cell stands in the exception grid');
    }
    const freeCellSelector = `[data-exception-cell="${freeCell}"]`;
    const freeBar = Number(freeCell.split('-')[1]);
    await press('a plain grid cell', freeCellSelector);
    await waitFor('the exception dialog', `document.querySelector('[data-exception-dialog]') !== null`);
    // The choice is a dialog (ADR 0053, second addendum): it
    // stands in the page's dialog layer, its title stating the
    // cell it answers - not in the inspector, and not over the
    // timeline: the overlay root the picker once stood in is
    // gone from the page whole.
    const dialogPlace = await read(
      `(() => { const dialog = document.querySelector('[data-exception-dialog]'); ` +
        `const inspector = document.querySelector('[data-instance-inspector]'); ` +
        `const layer = dialog?.closest('[role="dialog"]'); ` +
        `const titleId = layer?.getAttribute('aria-labelledby') ?? ''; ` +
        `const title = titleId === '' ? '' : document.getElementById(titleId)?.textContent ?? ''; ` +
        `return { inInspector: inspector?.contains(dialog) ?? false, ` +
        `overlayGone: document.querySelector('[data-picker-overlay-root]') === null, ` +
        `statesTarget: title.includes('bar ${String(freeBar)}') }; })()`,
    );
    check(
      'a cell press opens the exception dialog, its title stating the cell',
      fieldOf(dialogPlace, 'inInspector') === false &&
        fieldOf(dialogPlace, 'overlayGone') === true &&
        fieldOf(dialogPlace, 'statesTarget') === true,
    );
    // A clip that would cross the part's end is no choice
    // (second addendum): each clip's pick stands disabled exactly
    // where its bars outrun the bars left in the part from this
    // cell, greyed as it stands - its computed opacity under one -
    // and the part and silence are never disabled. Judged off the
    // grid itself, against the part in hand, not a length stated
    // here: some clip fits this cell and some does not.
    const fitRead = await read(
      `(() => { const partBars = document.querySelectorAll('[data-exception-cell]').length / ` +
        `document.querySelectorAll('[data-silence-track]').length; ` +
        `const space = partBars - ${String(freeBar)} + 1; ` +
        `const picks = [...document.querySelectorAll('[data-exception-pick="clip"]')].map((e) => ` +
        `({ bars: Number(e.dataset.pickBars), disabled: e.disabled, opacity: Number(getComputedStyle(e).opacity) })); ` +
        `return { space, picks, ` +
        `ownDisabled: document.querySelector('[data-exception-pick="own"]')?.disabled ?? true, ` +
        `silenceDisabled: document.querySelector('[data-exception-pick="silence"]')?.disabled ?? true }; })()`,
    );
    const fitPicks = fieldOf(fitRead, 'picks');
    const fitList = Array.isArray(fitPicks) ? fitPicks : [];
    const fitSpace = numberFieldOf(fitRead, 'space') ?? 0;
    check(
      'a clip that does not fit stands greyed and unchoosable in the dialog',
      fitList.length > 0 &&
        fitList.every(
          (entry) =>
            fieldOf(entry, 'disabled') === ((numberFieldOf(entry, 'bars') ?? 0) > fitSpace) &&
            (fieldOf(entry, 'disabled') === true
              ? (numberFieldOf(entry, 'opacity') ?? 1) < 1
              : (numberFieldOf(entry, 'opacity') ?? 0) === 1),
        ) &&
        fitList.some((entry) => fieldOf(entry, 'disabled') === true) &&
        fitList.some((entry) => fieldOf(entry, 'disabled') === false) &&
        fieldOf(fitRead, 'ownDisabled') === false &&
        fieldOf(fitRead, 'silenceDisabled') === false,
      `${String(fitList.length)} clips against ${String(fitSpace)} bars of room`,
    );
    // The dialog's rows are a grid (second addendum): hearings
    // down one column, names down the next, lengths down the
    // last, each column at one offset across every row.
    const columns = await read(
      `(() => { const spread = (xs) => xs.length === 0 ? 999 : Math.max(...xs) - Math.min(...xs); ` +
        `const lefts = (sel) => [...document.querySelectorAll(sel)].map((e) => Math.round(e.getBoundingClientRect().left)); ` +
        `const rights = (sel) => [...document.querySelectorAll(sel)].map((e) => Math.round(e.getBoundingClientRect().right)); ` +
        `return { hearings: spread(lefts('[data-exception-audition]')), ` +
        `names: spread(lefts('[data-exception-pick="clip"]')), ` +
        `lengths: spread(rights('[data-pick-length]')) }; })()`,
    );
    check(
      'the dialog rows line up: hearings, names, and lengths in columns',
      (numberFieldOf(columns, 'hearings') ?? 999) <= 2 &&
        (numberFieldOf(columns, 'names') ?? 999) <= 2 &&
        (numberFieldOf(columns, 'lengths') ?? 999) <= 2,
      `spreads ${String(numberFieldOf(columns, 'hearings') ?? -1)}/${String(numberFieldOf(columns, 'names') ?? -1)}/${String(numberFieldOf(columns, 'lengths') ?? -1)} pixels`,
    );
    // Each clip in the dialog can be heard first, through the
    // track's own song sound (ADR 0053 addendum): its square states
    // the hearing, the clip sounds, and the same square stops it.
    await read('window.__kvadratSmokeReset()');
    await press('hearing a dialog clip', '[data-exception-audition]');
    await waitFor(
      'the dialog hearing stated',
      `document.querySelector('[data-exception-audition]')?.getAttribute('aria-pressed') === 'true'`,
    );
    await waitFor(
      'the dialog clip to sound',
      `window.__kvadratSmoke.nonSilent >= 2 && window.__kvadratSmoke.peak > 0.02`,
      15_000,
    );
    check('a dialog clip is heard with the track song sound', true, audioWords(await audio()));
    await press('stopping the dialog clip', '[data-exception-audition]');
    await waitFor(
      'the dialog hearing stopped',
      `document.querySelector('[data-exception-audition]')?.getAttribute('aria-pressed') === 'false'`,
    );
    check('the dialog hearing stops from its own square', true);
    await press('Silence, in the dialog', '[data-exception-pick="silence"]');
    await waitFor(
      'the silenced cell',
      `document.querySelector('${freeCellSelector}')?.dataset.cellState === 'silence'`,
    );
    await waitFor(
      'the dialog closed by its pick',
      `document.querySelector('[data-exception-dialog]') === null`,
    );
    check('choosing in the dialog sets the override, stated in the cell, and closes it', true);
    // An excepted cell stands colored (ADR 0053 addendum): the
    // silenced bar fills the exception red behind its mute mark,
    // apart from a plain cell's ground.
    const silenceColor = await read(
      `(() => { const silence = document.querySelector('${freeCellSelector}'); ` +
        `const part = document.querySelector('[data-exception-cell][data-cell-state="part"]'); ` +
        `return { silence: silence === null ? '' : getComputedStyle(silence).backgroundColor, ` +
        `part: part === null ? '' : getComputedStyle(part).backgroundColor }; })()`,
    );
    check(
      'a silenced cell stands in the exception color',
      stringFieldOf(silenceColor, 'silence') === 'rgb(211, 58, 44)' &&
        stringFieldOf(silenceColor, 'part') !== 'rgb(211, 58, 44)',
      `silence ${stringFieldOf(silenceColor, 'silence') ?? ''} against part ${stringFieldOf(silenceColor, 'part') ?? ''}`,
    );
    await press('the silenced cell, reopening its dialog', freeCellSelector);
    await waitFor('the exception dialog again', `document.querySelector('[data-exception-dialog]') !== null`);
    await press('the part itself, in the dialog', '[data-exception-pick="own"]');
    await waitFor(
      'the cleared cell',
      `document.querySelector('${freeCellSelector}')?.dataset.cellState === 'part'`,
    );
    check('the dialog clears the override from the same cell', true);
    // A replaced cell stands in its track's color behind the swap
    // mark and the clip's name - neither the exception red nor a
    // plain cell's ground.
    await press('the cell, for a clip', freeCellSelector);
    await waitFor('the exception dialog for the clip', `document.querySelector('[data-exception-dialog]') !== null`);
    await press('a fitting clip, in the dialog', '[data-exception-pick="clip"]:not(:disabled)');
    await waitFor(
      'the replaced cell',
      `document.querySelector('${freeCellSelector}')?.dataset.cellState === 'clip'`,
    );
    const clipColor = await read(
      `getComputedStyle(document.querySelector('${freeCellSelector}')).backgroundColor`,
    );
    check(
      'a replaced cell stands colored apart from silence and the part',
      typeof clipColor === 'string' &&
        clipColor !== 'rgb(211, 58, 44)' &&
        clipColor !== 'rgb(16, 16, 19)',
      `replaced ${typeof clipColor === 'string' ? clipColor : ''}`,
    );
    await press('the replaced cell, reopening its dialog', freeCellSelector);
    await waitFor('the exception dialog once more', `document.querySelector('[data-exception-dialog]') !== null`);
    await press('the part itself, after the clip', '[data-exception-pick="own"]');
    await waitFor(
      'the cell whole again',
      `document.querySelector('${freeCellSelector}')?.dataset.cellState === 'part'`,
    );
    check('the dialog clears a replacement from the same cell', true);
    // The dialog closes without a pick, the cell untouched:
    // Escape puts it down, as the shell's dialogs close.
    await press('the cell, for its dialog', freeCellSelector);
    await waitFor('the exception dialog for the close', `document.querySelector('[data-exception-dialog]') !== null`);
    await keyPress('Escape', 'Escape');
    await waitFor(
      'the dialog closed',
      `document.querySelector('[data-exception-dialog]') === null`,
    );
    check(
      'the dialog closes on Escape with the cell untouched',
      (await read(`document.querySelector('${freeCellSelector}')?.dataset.cellState`)) === 'part',
    );
    // At the part's last bar one bar of room stands: the fit
    // rule read there disables every longer clip and no shorter
    // one - the one-bar clips of either demo among them - and
    // the part and silence still stand.
    const lastCell = await read(
      `(() => { const cells = [...document.querySelectorAll('[data-exception-cell]')]` +
        `.map((e) => e.dataset.exceptionCell).filter((key) => key?.startsWith('0-')); ` +
        `return cells.sort().at(-1); })()`,
    );
    if (typeof lastCell !== 'string') {
      throw new Error('no last bar cell stands in the exception grid');
    }
    await press('the last bar cell', `[data-exception-cell="${lastCell}"]`);
    await waitFor('the last bar dialog', `document.querySelector('[data-exception-dialog]') !== null`);
    const lastFit = await read(
      `(() => { const picks = [...document.querySelectorAll('[data-exception-pick="clip"]')].map((e) => ` +
        `({ bars: Number(e.dataset.pickBars), disabled: e.disabled })); ` +
        `return { picks, ` +
        `ownDisabled: document.querySelector('[data-exception-pick="own"]')?.disabled ?? true, ` +
        `silenceDisabled: document.querySelector('[data-exception-pick="silence"]')?.disabled ?? true }; })()`,
    );
    const lastPicks = fieldOf(lastFit, 'picks');
    const lastList = Array.isArray(lastPicks) ? lastPicks : [];
    check(
      'at the last bar only the one-bar clips stand choosable',
      lastList.length > 0 &&
        lastList.every(
          (entry) => fieldOf(entry, 'disabled') === ((numberFieldOf(entry, 'bars') ?? 0) > 1),
        ) &&
        lastList.some((entry) => fieldOf(entry, 'disabled') === true) &&
        fieldOf(lastFit, 'ownDisabled') === false &&
        fieldOf(lastFit, 'silenceDisabled') === false,
      `${String(lastList.length)} clips against one bar of room`,
    );
    await keyPress('Escape', 'Escape');
    await waitFor('the last bar dialog closed', `document.querySelector('[data-exception-dialog]') === null`);
    // A track's header is its drop press, there on the grid.
    await press('the first track header', '[data-silence-track="0"]');
    await waitFor(
      'the dropped track row',
      `document.querySelector('[data-silence-track="0"]')?.getAttribute('aria-pressed') === 'true'`,
    );
    check('a track header drops its track for the instance', true);
    await press('the first track header again', '[data-silence-track="0"]');
    await waitFor(
      'the sounded track row',
      `document.querySelector('[data-silence-track="0"]')?.getAttribute('aria-pressed') === 'false'`,
    );
    check('the header sounds the track again', true);

    // The song bar's two levels (ADR 0045), the structure level a
    // map (ADR 0053): the title on its own row, outside the strip,
    // with Settings by its icon alone; the map under its own head
    // row, named Structure in the dress the timeline's head wears
    // (its addendum), its blocks connected and standing tall, each
    // as wide as its part is long; and the timeline below named
    // Timeline in its own head, a level of its own.
    const songBar = await read(
      `(() => { const title = document.querySelector('[data-song-title]'); ` +
        `const strip = document.querySelector('[data-sequence]'); ` +
        `const head = document.querySelector('[data-structure-head]'); ` +
        `const headLabel = head?.querySelector('span'); ` +
        `const timelineHead = document.querySelector('[data-song-timeline-label]'); ` +
        `const timelineLabel = timelineHead?.querySelector('span'); ` +
        `const block = document.querySelector('[data-sequence] [data-instance]'); ` +
        `const settings = document.querySelector('[data-action="song-settings"]'); ` +
        `const headBox = head?.getBoundingClientRect(); ` +
        `const stripBox = strip?.getBoundingClientRect(); ` +
        `return { titleOutsideStrip: title !== null && strip !== null && !strip.contains(title), ` +
        `titleRow: document.querySelector('[data-song-title-row]') !== null, ` +
        `structure: head?.textContent.includes('Structure') ?? false, ` +
        `structureAbove: headBox !== undefined && stripBox !== undefined && headBox.bottom <= stripBox.top + 1, ` +
        `sameDress: headLabel !== undefined && timelineLabel !== undefined && ` +
        `getComputedStyle(headLabel).letterSpacing === getComputedStyle(timelineLabel).letterSpacing && ` +
        `getComputedStyle(headLabel).textTransform === getComputedStyle(timelineLabel).textTransform && ` +
        `getComputedStyle(headLabel).fontSize === getComputedStyle(timelineLabel).fontSize, ` +
        `timeline: timelineHead?.textContent.includes('Timeline') ?? false, ` +
        `blockHeight: block?.getBoundingClientRect().height ?? 0, ` +
        `settingsText: settings?.textContent.trim() ?? 'missing' }; })()`,
    );
    check(
      'the title stands on its own row, Structure heads its map as Timeline heads its lanes',
      fieldOf(songBar, 'titleOutsideStrip') === true &&
        fieldOf(songBar, 'titleRow') === true &&
        fieldOf(songBar, 'structure') === true &&
        fieldOf(songBar, 'structureAbove') === true &&
        fieldOf(songBar, 'sameDress') === true &&
        fieldOf(songBar, 'timeline') === true,
    );
    check(
      'the structure blocks stand tall as a map, and Settings is its icon alone',
      (numberFieldOf(songBar, 'blockHeight') ?? 0) >= 80 &&
        stringFieldOf(songBar, 'settingsText') === '',
      `${String(numberFieldOf(songBar, 'blockHeight') ?? 0)} pixels`,
    );
    const mapWidths = await read(
      `[...document.querySelectorAll('[data-sequence] [data-instance]')].map((e) => ` +
        `({ bars: Number(e.dataset.bars), width: e.getBoundingClientRect().width }))`,
    );
    /** The map's average block width for one part length, in pixels. */
    const meanWidth = (bars: number): number => {
      const widths = (Array.isArray(mapWidths) ? mapWidths : [])
        .filter((entry) => fieldOf(entry, 'bars') === bars)
        .map((entry) => numberFieldOf(entry, 'width') ?? 0);
      return widths.length === 0 ? 0 : widths.reduce((total, width) => total + width, 0) / widths.length;
    };
    const widthRatio = meanWidth(8) / Math.max(1, meanWidth(4));
    check(
      'the map blocks stand as wide as their parts are long',
      widthRatio >= 1.6 && widthRatio <= 2.4,
      `8-bar blocks average ${String(Math.round(meanWidth(8)))} pixels against 4-bar ${String(Math.round(meanWidth(4)))}`,
    );
    // Lengths as a grid, starts as a row (ADR 0053 addendum): a
    // start row over the blocks states each appearance's first bar
    // at its left edge - the first stands at 1, each cell aligned
    // with its block - and a block states its length as one unit
    // cell per bar of its part, no count in numbers standing in it.
    const mapGrid = await read(
      `(() => { const starts = [...document.querySelectorAll('[data-structure-start]')]; ` +
        `const blocks = [...document.querySelectorAll('[data-sequence] [data-instance]')]; ` +
        `const first = blocks[0]; ` +
        `const drift = starts.length === blocks.length && starts.length > 0 ` +
        `? Math.max(...starts.map((e, i) => Math.abs(e.getBoundingClientRect().left - blocks[i].getBoundingClientRect().left))) : 999; ` +
        `return { count: starts.length, blocks: blocks.length, drift, ` +
        `firstStart: starts[0]?.textContent.trim() ?? '', ` +
        `units: first?.querySelectorAll('[data-block-unit]').length ?? 0, ` +
        `bars: Number(first?.dataset.bars ?? 0), ` +
        `numbered: first?.textContent.includes(' bars /') ?? true }; })()`,
    );
    check(
      'each block states its length as a grid of bars under a start row',
      fieldOf(mapGrid, 'count') === fieldOf(mapGrid, 'blocks') &&
        (numberFieldOf(mapGrid, 'count') ?? 0) > 0 &&
        (numberFieldOf(mapGrid, 'drift') ?? 999) <= 2 &&
        stringFieldOf(mapGrid, 'firstStart') === '1' &&
        fieldOf(mapGrid, 'units') === fieldOf(mapGrid, 'bars') &&
        (numberFieldOf(mapGrid, 'bars') ?? 0) > 0 &&
        fieldOf(mapGrid, 'numbered') === false,
      `start drift ${String(Math.round(numberFieldOf(mapGrid, 'drift') ?? -1))} pixels, ` +
        `${String(numberFieldOf(mapGrid, 'units') ?? 0)} units in the first block`,
    );
    // The blocks share one row structure (ADR 0053, second
    // addendum): every block's unit grid starts at one height and
    // every meta row ends at one height, whatever label or badges
    // a block carries - the rows are the block's grid, stated
    // once, not spread by what stands in them.
    const blockRows = await read(
      `(() => { const blocks = [...document.querySelectorAll('[data-sequence] [data-instance]')]; ` +
        `const spread = (xs) => xs.length === 0 || xs.some((x) => x < 0) ? 999 : Math.max(...xs) - Math.min(...xs); ` +
        `const gridTops = blocks.map((b) => b.querySelector('[data-block-unit]')?.getBoundingClientRect().top ?? -1); ` +
        `const metaFeet = blocks.map((b) => b.querySelector('[data-block-meta]')?.getBoundingClientRect().bottom ?? -1); ` +
        `return { grids: spread(gridTops), metas: spread(metaFeet) }; })()`,
    );
    check(
      'the blocks rows line up: unit grids at one height, meta rows at one foot',
      (numberFieldOf(blockRows, 'grids') ?? 999) <= 2 &&
        (numberFieldOf(blockRows, 'metas') ?? 999) <= 2,
      `grid spread ${String(numberFieldOf(blockRows, 'grids') ?? -1)}, meta spread ${String(numberFieldOf(blockRows, 'metas') ?? -1)} pixels`,
    );

    // What to add is a dialog's question: the add tool opens it,
    // one part press sequences that part after the one in hand, and
    // one undo takes the whole addition back.
    const sequenceChipCount = `document.querySelectorAll('[data-sequence] [data-instance]').length`;
    const chipsBeforeAdd = await read(sequenceChipCount);
    await press('Add section, the tool', '[data-action="add-instance"]');
    await waitFor(
      'the add dialog',
      `document.querySelector('[data-add-instance-dialog]') !== null && document.querySelectorAll('[data-add-instance-dialog] [data-action="add-instance-pick"]').length >= 2`,
    );
    await press('the first part on offer', '[data-add-instance-dialog] [data-action="add-instance-pick"]');
    await waitUntil(
      'the added instance in the sequence',
      async () =>
        typeof chipsBeforeAdd === 'number' && (await read(sequenceChipCount)) === chipsBeforeAdd + 1,
    );
    check('the add dialog sequences the part it was asked for', true);
    await press('Undo, after the addition', '[data-action="undo"]');
    await waitUntil(
      'one undo taking the addition back whole',
      async () => (await read(sequenceChipCount)) === chipsBeforeAdd,
    );
    check('the addition was one undo step', true);
    await press('the sections mode', '[data-action="mode-sections"]');
    await waitFor('the parts', `document.querySelectorAll('[data-section-open]').length >= 2`);
    await press('the first part', '[data-section-open]');
    await waitFor(
      'the part editor',
      `document.querySelector('[data-section-editor]') !== null && document.querySelectorAll('[data-section-track]').length === 8`,
    );
    check('a part opens on its relative timeline', true);
    await press('all sections', '[data-action="close-section-editor"]');
    await press('the song mode', '[data-action="mode-song"]');
    await waitFor('the arrangement again', `document.querySelectorAll('[data-track]').length === 8`);

    // The shell contract, in Song: four modes at the far left of
    // their row, no loop mode anywhere, the transport standing,
    // snap as one button stating its standing, a toggle alone
    // with its LED, a plain action with neither.
    const shellInSong = await read(
      `(() => { const bar = document.querySelector('[role="toolbar"]'); ` +
        `const tabs = [...document.querySelectorAll('[role="tab"]')]; ` +
        `const snap = document.querySelector('[data-field="snap"]'); ` +
        `const muteButton = document.querySelector(${JSON.stringify(mute)}); ` +
        `return { labels: tabs.map((t) => t.getAttribute('aria-label')).join(','), ` +
        `selected: tabs.filter((t) => t.getAttribute('aria-selected') === 'true').length, ` +
        `loopMode: document.querySelector('[data-action="mode-loop"]') !== null, ` +
        `first: bar.querySelector('button')?.dataset.action ?? '', ` +
        `tabsLeft: Math.round(tabs[0].getBoundingClientRect().left - bar.getBoundingClientRect().left), ` +
        `playAfterTabs: document.querySelector('[data-action="play"]').getBoundingClientRect().left >= tabs[3].getBoundingClientRect().right, ` +
        `transport: ['play', 'stop', 'loop'].every((a) => document.querySelector('[data-action="' + a + '"]') !== null) && document.querySelector('[aria-label="Position"]') !== null, ` +
        `snapValue: snap?.dataset.value ?? '', ` +
        `snapText: snap?.textContent.trim() ?? '', ` +
        `muteLed: muteButton?.querySelector('[data-led]')?.dataset.led ?? '', ` +
        `mutePressed: muteButton?.getAttribute('aria-pressed') ?? '', ` +
        `panelLed: document.querySelector('[data-action="song-settings"] [data-led]') !== null, ` +
        `undoLed: document.querySelector('[data-action="undo"] [data-led]') !== null }; })()`,
    );
    check(
      'four modes, Song selected, and no loop mode',
      stringFieldOf(shellInSong, 'labels') === 'Sounds,Clips,Sections,Song' &&
        numberFieldOf(shellInSong, 'selected') === 1 &&
        fieldOf(shellInSong, 'loopMode') === false,
      stringFieldOf(shellInSong, 'labels') ?? '',
    );
    check(
      'the modes stand at the far left, before the transport',
      stringFieldOf(shellInSong, 'first') === 'mode-sounds' &&
        fieldOf(shellInSong, 'playAfterTabs') === true &&
        (numberFieldOf(shellInSong, 'tabsLeft') ?? 999) < 24,
      `${String(numberFieldOf(shellInSong, 'tabsLeft') ?? -1)} pixels from the row edge`,
    );
    check('the song transport stands in Song', fieldOf(shellInSong, 'transport') === true);
    check(
      'snap is one button stating its standing',
      stringFieldOf(shellInSong, 'snapValue') === 'bar' &&
        (stringFieldOf(shellInSong, 'snapText') ?? '').includes('Bar'),
      `snap ${stringFieldOf(shellInSong, 'snapValue') ?? ''}`,
    );
    check(
      'a toggle stands alone with a lit LED, a plain action with neither',
      stringFieldOf(shellInSong, 'muteLed') === 'pressed' &&
        stringFieldOf(shellInSong, 'mutePressed') === 'true' &&
        fieldOf(shellInSong, 'panelLed') === true &&
        fieldOf(shellInSong, 'undoLed') === false,
    );

    // The snap dialog (ADR 0056): the button opens every choice
    // as a row, the standing one pressed; one press states the
    // mode and closes, and the bar's button says it. The run
    // restores the bar snap it found, so the arranging below
    // stands as it always did.
    await press('Snap, in the bar', '[data-field="snap"]');
    await waitFor(
      'the snap dialog',
      `document.querySelectorAll('[data-snap-option]').length === 3`,
    );
    check(
      'the snap dialog rows state the three choices, the standing one pressed',
      (await read(
        `document.querySelector('[data-snap-option="bar"]').getAttribute('aria-pressed') === 'true' && ` +
          `document.querySelector('[data-snap-option="beat"]').getAttribute('aria-pressed') === 'false' && ` +
          `document.querySelector('[data-snap-option="off"]').getAttribute('aria-pressed') === 'false'`,
      )) === true,
    );
    await press('Beat, in the snap dialog', '[data-snap-option="beat"]');
    await waitFor(
      'snap stated as the beat, the dialog closed',
      `document.querySelector('[data-field="snap"]').dataset.value === 'beat' && ` +
        `document.querySelector('[data-snap-option]') === null`,
    );
    check('one press in the snap dialog states the mode and closes', true);
    await press('Snap, in the bar again', '[data-field="snap"]');
    await waitFor(
      'the snap dialog again',
      `document.querySelector('[data-snap-option="bar"]') !== null`,
    );
    await press('Bar, in the snap dialog', '[data-snap-option="bar"]');
    await waitFor(
      'snap back at the bar',
      `document.querySelector('[data-field="snap"]').dataset.value === 'bar'`,
    );

    // The Song screen owns its settings: one Settings button beside
    // the sequence, Song settings and Mixer a selection under it.
    await press('Settings, in Song', '[data-action="song-settings"]');
    await waitFor('the song settings panel', `document.querySelector('[data-panel="song"]') !== null`);

    // The demo's reserved scenes, and the way out of them: counted
    // where they stand, kept whole by Cancel, cleared by the one
    // command the confirmation states - the section going with them,
    // because a song with no scenes states nothing there - and
    // brought back by one undo, so the rest of this run stands on
    // the demo as it was. Five is the demo's own count, held by the
    // demos test beside this one.
    check(
      'Song settings count the reserved scenes the demo carries',
      (await read(
        `document.querySelector('[data-reserved-scenes]')?.dataset.reservedScenes === '5' && ` +
          `document.querySelector('[data-action="clear-scenes"]').textContent.includes('5 scenes')`,
      )) === true,
    );
    await press('Clear scenes, asked first', '[data-action="clear-scenes"]');
    await waitFor(
      'the confirmation',
      `document.querySelector('[data-action="clear-scenes-confirm"]') !== null`,
    );
    await press('Cancel, keeping them', '[data-action="clear-scenes-cancel"]');
    await waitFor(
      'the confirmation to close over the scenes standing',
      `document.querySelector('[data-action="clear-scenes-confirm"]') === null && ` +
        `document.querySelector('[data-reserved-scenes]')?.dataset.reservedScenes === '5'`,
    );
    await press('Clear scenes again', '[data-action="clear-scenes"]');
    await waitFor(
      'the confirmation again',
      `document.querySelector('[data-action="clear-scenes-confirm"]') !== null`,
    );
    await press('Clear scenes, confirmed', '[data-action="clear-scenes-confirm"]');
    await waitFor(
      'the scenes and their section to go',
      `document.querySelector('[data-reserved-scenes]') === null && ` +
        `document.querySelector('[data-panel="song"]') !== null`,
    );
    check('one confirmed command clears the reserved scenes whole', true);
    await press('Undo, bringing them back', '[data-action="undo"]');
    await waitFor(
      'the scenes back whole',
      `document.querySelector('[data-reserved-scenes]')?.dataset.reservedScenes === '5'`,
    );
    check('one undo brings the reserved scenes back', true);
    await press('Mixer, under Settings', '[data-action="mixer-panel"]');
    await waitFor('the mixer panel', `document.querySelector('[data-panel="mixer"]') !== null`);
    check(
      'Settings in Song opens Song settings and Mixer as a selection',
      (await read(
        `document.querySelector('[data-field="song-panel"]').getAttribute('role') === 'radiogroup' && ` +
          `document.querySelector('[data-action="song-settings"]').getAttribute('aria-pressed') === 'true'`,
      )) === true,
    );

    // Leaving Song stops the song, and no transport follows the hand
    // into Clips: no play, stop, position, loop range, or song snap.
    await press('Play, before leaving Song', '[data-action="play"]');
    await waitFor(
      'the transport to play again',
      `document.querySelector('[data-action="play"]').textContent.includes('Pause')`,
    );
    await press('the clips mode, while playing', '[data-action="mode-clips"]');
    await waitFor('the clip library', `document.querySelector('[data-clip-library]') !== null`);
    const shellInClips = await read(
      `({ transport: ['play', 'stop', 'loop'].some((a) => document.querySelector('[data-action="' + a + '"]') !== null) || document.querySelector('[data-action="bpm"]') !== null || document.querySelector('[aria-label="Position"]') !== null || document.querySelector('[data-field="snap"]') !== null, ` +
        `settings: document.querySelector('[data-action="song-settings"]') !== null || document.querySelector('[data-song-settings]') !== null, ` +
        `first: document.querySelector('[role="toolbar"] button')?.dataset.action ?? '', ` +
        `tabs: document.querySelectorAll('[role="tab"]').length })`,
    );
    check(
      'no song transport or settings stands in Clips, the modes still leftmost',
      fieldOf(shellInClips, 'transport') === false &&
        fieldOf(shellInClips, 'settings') === false &&
        stringFieldOf(shellInClips, 'first') === 'mode-sounds' &&
        numberFieldOf(shellInClips, 'tabs') === 4,
    );

    // Space from the page itself in a list starts nothing, and the
    // song left playing above stands stopped when Song returns.
    await read(`document.activeElement?.blur(); true`);
    const space = { key: ' ', code: 'Space', windowsVirtualKeyCode: 32 };
    await page('Input.dispatchKeyEvent', { type: 'keyDown', ...space });
    await page('Input.dispatchKeyEvent', { type: 'keyUp', ...space });
    await press('the song mode again', '[data-action="mode-song"]');
    await waitFor('the arrangement once more', `document.querySelectorAll('[data-track]').length === 8`);
    check(
      'leaving Song stopped the song and closed its settings, Space in a list started nothing',
      (await read(
        `document.querySelector('[data-action="play"]').textContent.includes('Pause') || ` +
          `document.querySelector('[data-song-settings]') !== null`,
      )) === false,
    );

    // A clip alone in Clips, through its own audition toggle, the
    // song transport nowhere near it.
    await press('the clips mode once more', '[data-action="mode-clips"]');
    await waitFor('the clip library again', `document.querySelector('[data-clip-button]') !== null`);
    // The library's sort, a view choice in its bar (ADR 0056):
    // Category lifts every drum pattern below the note clips,
    // and Name then states the rows ascending. The orders are
    // read whole and judged here, never interpolated into the
    // page; the demo's patterns are the ones named drums-, and
    // their kind stands on each row's chip.
    /** The library's rows in standing order: their names, joined. */
    const clipOrder = async (): Promise<string> => {
      const joined = await read(
        `[...document.querySelectorAll('[data-clip-button]')].map((e) => e.dataset.clipButton).join(',')`,
      );
      return typeof joined === 'string' ? joined : '';
    };
    await press('the Category sort', '[data-field="clip-sort"] [data-value="category"]');
    await waitFor(
      'the sort stated as category',
      `document.querySelector('[data-field="clip-sort"] [data-value="category"]').getAttribute('aria-checked') === 'true'`,
    );
    const categoryKinds = await read(
      `[...document.querySelectorAll('[data-clip-button] [data-kind]')].map((e) => e.dataset.kind).join(',')`,
    );
    const kindList = typeof categoryKinds === 'string' ? categoryKinds.split(',') : [];
    check(
      'the category sort stands every note clip before every drum pattern',
      kindList.includes('note') &&
        kindList.includes('drum') &&
        kindList.lastIndexOf('note') < kindList.indexOf('drum'),
      kindList.join(','),
    );
    const categoryOrder = await clipOrder();
    await press('the Name sort', '[data-field="clip-sort"] [data-value="name"]');
    await waitFor(
      'the sort stated as name',
      `document.querySelector('[data-field="clip-sort"] [data-value="name"]').getAttribute('aria-checked') === 'true'`,
    );
    const nameOrder = await clipOrder();
    check(
      'the name sort states the rows ascending, changed from the category order',
      nameOrder !== '' &&
        nameOrder !== categoryOrder &&
        nameOrder === nameOrder.split(',').toSorted().join(','),
      nameOrder,
    );
    // A drum pattern, dense and loud: a sparse bell or a quiet
    // pad would fail the non-silent windows below while sounding
    // exactly as written.
    await read(
      `(document.querySelector('[data-clip-button^="drums-"]') ?? document.querySelector('[data-clip-button]')).focus(); true`,
    );
    const enter = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 };
    await page('Input.dispatchKeyEvent', { type: 'keyDown', ...enter });
    await page('Input.dispatchKeyEvent', { type: 'keyUp', ...enter });
    await waitFor(
      'the clip editor and its audition',
      `document.querySelector('[data-action="audition-clip"]') !== null`,
    );
    check(
      'the clip audition is an LED toggle, the song transport absent',
      (await read(
        `document.querySelector('[data-action="audition-clip"] [data-led]') !== null && ` +
          `document.querySelector('[data-action="audition-clip"]').getAttribute('aria-pressed') === 'false' && ` +
          `document.querySelector('[data-action="play"]') === null`,
      )) === true,
    );
    // The pattern's kit, temporary alone (ADR 0031 addendum, ADR
    // 0054): it opens at the project kit, through its drum track
    // stated on the frame's one sound button; the kit is chosen in
    // that button's dialog, the editor itself switching nothing.
    // Switching it leaves the autosave text and the history exactly
    // as they stood, and undo then takes back the edit before it -
    // the track sound above - never a kit step, redo restoring the
    // autosave whole. Hit audition and the clip loop below then
    // sound through the temporary electronic kit; which kit a buffer
    // holds is the pure audition copy's proposition, non-silence
    // this run's.
    await waitFor(
      'the drum editor at the project kit',
      `document.querySelector('[data-temporary-kit="acoustic"]') !== null`,
    );
    const beforeKit = await read(
      `({ autosave: localStorage.getItem('kvadrat.autosave'), ` +
        `undo: document.querySelector('[data-action="undo"]').disabled, ` +
        `redo: document.querySelector('[data-action="redo"]').disabled, ` +
        `button: document.querySelector('[data-field="audition-sound"]')?.textContent ?? '' })`,
    );
    const autosaveBeforeKit = stringFieldOf(beforeKit, 'autosave') ?? '';
    check(
      'a pattern opens at the project kit, through its drum track on the sound button',
      autosaveBeforeKit !== '' && (stringFieldOf(beforeKit, 'button') ?? '').includes('Track'),
    );
    await press('the temporary sound', '[data-field="audition-sound"]');
    await waitFor(
      'the temporary sound dialog',
      `document.querySelector('[data-sound-dialog]') !== null`,
    );
    check(
      'the sound dialog states the standing note and the track and kit groups',
      (await read(
        `document.querySelector('[data-sound-dialog]').textContent.includes('The final sound is decided by the track') && ` +
          `document.querySelector('[data-sound-group="track"]') !== null && ` +
          `document.querySelector('[data-sound-group="kit"]') !== null`,
      )) === true,
    );
    await press('the electronic kit', '[data-sound-kit="electronic"]');
    await waitFor(
      'the temporary kit switched',
      `document.querySelector('[data-temporary-kit="electronic"]') !== null && ` +
        `document.querySelector('[data-sound-dialog]') === null && ` +
        `(document.querySelector('[data-field="audition-sound"]')?.textContent ?? '').includes('Kit electronic')`,
    );
    check(
      'switching the temporary kit writes no autosave and no history',
      (await read(`localStorage.getItem('kvadrat.autosave')`)) === autosaveBeforeKit &&
        (await read(`document.querySelector('[data-action="undo"]').disabled`)) ===
          fieldOf(beforeKit, 'undo') &&
        (await read(`document.querySelector('[data-action="redo"]').disabled`)) ===
          fieldOf(beforeKit, 'redo'),
    );
    await press('Undo, after the kit switch', '[data-action="undo"]');
    await waitUntil('undo taking back the edit before the kit, the temporary kit standing', async () => {
      const stood = await read(
        `({ autosave: localStorage.getItem('kvadrat.autosave'), ` +
          `kit: document.querySelector('[data-temporary-kit="electronic"]') !== null })`,
      );
      return fieldOf(stood, 'autosave') !== autosaveBeforeKit && fieldOf(stood, 'kit') === true;
    });
    await press('Redo, after the kit switch', '[data-action="redo"]');
    await waitUntil(
      'redo restoring the song whole',
      async () => (await read(`localStorage.getItem('kvadrat.autosave')`)) === autosaveBeforeKit,
    );
    check('the kit switch was never an undo step', true);
    await read('window.__kvadratSmokeReset()');
    await press('the kick, through the temporary kit', '[data-audition="kick"]');
    await waitFor('the temporary kick to sound', `window.__kvadratSmoke.peak > 0.01`);
    check('a hit auditions through the temporary kit', true, audioWords(await audio()));
    await read('window.__kvadratSmokeReset()');
    await press('Play clip', '[data-action="audition-clip"]');
    await waitFor(
      'the clip to stand playing',
      `document.querySelector('[data-action="audition-clip"]').getAttribute('aria-pressed') === 'true'`,
    );
    const clipSound = await waitForSound('the clip alone');
    check('the clip alone is non-silent, through the temporary kit', true, audioWords(clipSound));
    await press('Stop clip', '[data-action="audition-clip"]');
    await press('the song mode, last', '[data-action="mode-song"]');
    await waitFor('the arrangement, last', `document.querySelectorAll('[data-track]').length === 8`);
    check(
      'the project kit stands acoustic in Song, where alone it changes',
      (await read(
        `document.querySelector('[data-track-sound="7"]').textContent.includes('drums / acoustic')`,
      )) === true,
    );

    // A reload restores the edit; no audition is saved.
    await page('Page.reload');
    await waitFor('the song to open again', titleStands);
    await waitFor('the arrangement to stand again', `document.querySelectorAll('[data-track]').length === 8`);
    await waitFor('the restored mute', `${muted} === 'true'`);
    await waitUntil('the restored track sound, the project kit never switched in Clips', async () => {
      const stood = await read(
        `({ header: document.querySelector('[data-track-sound="0"]')?.textContent ?? '', ` +
          `drums: document.querySelector('[data-track-sound="7"]')?.textContent ?? '' })`,
      );
      return (
        (stringFieldOf(stood, 'header') ?? '').includes(chosenName) &&
        (stringFieldOf(stood, 'drums') ?? '').includes('drums / acoustic')
      );
    });
    check('a reload restores the edits from the autosave', true, chosenName);

    // A stored autosave that cannot be read is the one failure
    // that must act (ADR 0045): the fallback demo opens, the stored
    // bytes stay untouched, and the refusal stands as a blocking
    // dialog - never a snackbar, never a line under the work. The
    // good autosave is held and put back whole, and a reload then
    // restores the edits again, the dialog gone.
    const keptAutosave = await read(`localStorage.getItem('kvadrat.autosave')`);
    await read(`localStorage.setItem('kvadrat.autosave', 'not a song at all'); true`);
    await page('Page.reload');
    await waitFor('the fallback to open', titleStands);
    await waitFor(
      'the blocking dialog over the refused autosave',
      `document.querySelector('[data-blocking-notice]') !== null && document.querySelector('[data-blocking-notice]').textContent.includes('stored autosave stays')`,
    );
    check('a refused autosave stands as a blocking dialog, the fallback open under it', true);
    await press('Got it, on the dialog', '[data-action="notice-dismiss"]');
    await waitFor('the dialog dismissed', `document.querySelector('[data-blocking-notice]') === null`);
    await read(`localStorage.setItem('kvadrat.autosave', ${JSON.stringify(keptAutosave)}); true`);
    await page('Page.reload');
    await waitFor('the song to open once more', titleStands);
    await waitFor(
      'the restored autosave stated as a snackbar',
      `document.querySelector('[data-snackbar][data-notice-kind="info"]')?.textContent.includes('Autosave restored.') ?? false`,
    );
    check('the restored autosave is information, a snackbar and no dialog', true);
    await press('the restored snackbar close', '[data-snackbar] [data-action="snackbar-dismiss"]');
    await waitFor('the restored snackbar dismissed', `document.querySelector('[data-snackbar]') === null`);

    // The basic editing operations (ADR 0032), after the reload so no
    // check above depends on them: the application's own context menu,
    // copy and paste as one undo step, a sequence drag, the playhead
    // dragged in the ruler, a clip dropped into a fresh part, a block
    // pasted where a menu pointed, and notes copied and pasted whole.
    // Every gesture is real pointer and key events; what each fragment
    // refuses is the pure clipboard's proposition, not this run's.
    const chipCount = `document.querySelectorAll('[data-sequence] [data-instance]').length`;
    const chipsBefore = await read(chipCount);
    await rightPress('the first instance, right-clicked', '[data-sequence] [data-instance]');
    await waitFor(
      'the instance context menu',
      `document.querySelector('[data-context-menu]') !== null && ` +
        `document.querySelector('[data-menu-item="Copy"]') !== null && ` +
        `document.querySelector('[data-menu-item="Paste after this"]') !== null`,
    );
    check('a right-click stands the surface its own menu, not the browser one', true);
    await keyPress('Escape', 'Escape');
    await waitFor('Escape closing the menu', `document.querySelector('[data-context-menu]') === null`);
    check('Escape closes the context menu', true);
    await rightPress('the first instance again', '[data-sequence] [data-instance]');
    await waitFor('the menu again', `document.querySelector('[data-menu-item="Copy"]') !== null`);
    await press('Copy, in the menu', '[data-menu-item="Copy"]');
    await waitFor('the menu closed after Copy', `document.querySelector('[data-context-menu]') === null`);
    // The copy's outcome is a snackbar at the foot of the window
    // (ADR 0045): information, stated once, gone by its own press.
    await waitFor(
      'the copy snackbar',
      `document.querySelector('[data-snackbar][data-notice-kind="info"]')?.textContent.includes('Copied') ?? false`,
    );
    check(
      'an outcome stands as a snackbar at the foot of the window',
      (await read(
        `(() => { const bar = document.querySelector('[data-snackbar]'); ` +
          `const rect = bar?.getBoundingClientRect(); ` +
          `return rect !== undefined && rect.bottom <= window.innerHeight && rect.top > window.innerHeight / 2; })()`,
      )) === true,
    );
    await press('the snackbar close', '[data-snackbar] [data-action="snackbar-dismiss"]');
    await waitFor('the snackbar dismissed', `document.querySelector('[data-snackbar]') === null`);
    await rightPress('the first instance, for the paste', '[data-sequence] [data-instance]');
    await waitFor('the paste standing', `document.querySelector('[data-menu-item="Paste after this"]') !== null`);
    await press('Paste after this', '[data-menu-item="Paste after this"]');
    await waitUntil(
      'the pasted instance in the sequence',
      async () =>
        typeof chipsBefore === 'number' && (await read(chipCount)) === chipsBefore + 1,
    );
    check('an instance copies and pastes through its menu', true, `${String(chipsBefore)} to ${String(await read(chipCount))} instances`);
    await press('Undo, after the paste', '[data-action="undo"]');
    await waitUntil(
      'one undo taking the paste back whole',
      async () => (await read(chipCount)) === chipsBefore,
    );
    check('the paste was one undo step', true);

    const sequenceOrder = `[...document.querySelectorAll('[data-sequence] [data-instance]')].map((e) => e.dataset.instance).join(',')`;
    const orderBefore = await read(sequenceOrder);
    await dragBetween(
      'the first chip, past the second',
      `(() => { const e = document.querySelectorAll('[data-sequence] [data-instance]')[0]; ` +
        `e.scrollIntoView({ block: 'center', inline: 'start', behavior: 'instant' }); ` +
        `const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`,
      `(() => { const e = document.querySelectorAll('[data-sequence] [data-instance]')[1]; ` +
        `const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2 + 12, y: b.top + b.height / 2 }; })()`,
    );
    await waitUntil(
      'the sequence reordered by the drag',
      async () => (await read(sequenceOrder)) !== orderBefore,
    );
    check('a sequence chip drags to a new place', true, String(await read(chipCount)));
    await press('Undo, after the reorder', '[data-action="undo"]');
    await waitUntil('the order restored', async () => (await read(sequenceOrder)) === orderBefore);

    // The playhead itself, dragged in the ruler while stopped: the
    // handle states the tick it stands at, and the counter agrees a
    // cue moved. The sounding scrub is the same engine seek, owed real
    // hardware like every other switch heard.
    await dragBetween(
      'the playhead handle',
      `(() => { const e = document.querySelector('[data-playhead-handle]'); ` +
        `e.scrollIntoView({ block: 'center', inline: 'start', behavior: 'instant' }); ` +
        `const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`,
      `(() => { const r = document.querySelector('[data-ruler]').getBoundingClientRect(); ` +
        `return { x: r.left + 300, y: r.top + r.height / 2 }; })()`,
    );
    await waitFor(
      'the playhead scrubbed past the start',
      `Number(document.querySelector('[data-playhead-handle]').dataset.tick) > 0`,
    );
    check(
      'the playhead drags in the ruler',
      true,
      `tick ${String(await read(`document.querySelector('[data-playhead-handle]').dataset.tick`))}, ` +
        String(await read(`document.querySelector('[aria-label="Position"]').textContent.trim()`)),
    );

    // A fresh part, a clip dropped onto its first track, and the block
    // copied and pasted onto the track below where a menu pointed.
    await press('the sections mode, for editing', '[data-action="mode-sections"]');
    await waitFor('the parts again', `document.querySelector('[data-action="new-section"]') !== null`);
    await press('a new section', '[data-action="new-section"]');
    await waitFor(
      'the fresh part open and empty',
      `document.querySelector('[data-section-editor]') !== null && document.querySelectorAll('[data-section-placement]').length === 0`,
    );
    const shortNoteClip = `[...document.querySelectorAll('[data-section-clip]')].find((e) => e.textContent.includes('4b note'))`;
    await dragBetween(
      'a note clip, onto the first track',
      `(() => { const e = ${shortNoteClip}; e.scrollIntoView({ block: 'center', behavior: 'instant' }); ` +
        `const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`,
      `(() => { const r = document.querySelector('[data-section-row="0"]').getBoundingClientRect(); ` +
        `return { x: r.left + 12, y: r.top + r.height / 2 }; })()`,
    );
    await waitFor(
      'the dropped clip placed in the part',
      `document.querySelectorAll('[data-section-placement]').length === 1`,
    );
    check('a clip drags from the dock onto a track', true);
    await rightPress('the placed block', '[data-section-placement]');
    await waitFor('the block menu', `document.querySelector('[data-menu-item="Copy"]') !== null`);
    await press('Copy the block', '[data-menu-item="Copy"]');
    await rightPressPoint(
      'the empty track below',
      `(() => { const r = document.querySelector('[data-section-row="1"]').getBoundingClientRect(); ` +
        `return { x: r.left + 12, y: r.top + r.height / 2 }; })()`,
    );
    await waitFor('the track menu', `document.querySelector('[data-menu-item="Paste here"]') !== null`);
    await press('Paste here', '[data-menu-item="Paste here"]');
    await waitFor(
      'the block pasted on the track pointed at',
      `document.querySelectorAll('[data-section-placement]').length === 2 && ` +
        `document.querySelector('[data-section-row="1"] [data-section-placement]') !== null`,
    );
    check('a block copies and pastes where the menu pointed', true);

    // The part ruler cues the part, dragged, stopped.
    await dragBetween(
      'the part ruler',
      `(() => { const r = document.querySelector('[data-section-ruler]').getBoundingClientRect(); ` +
        `return { x: r.left + 6, y: r.top + r.height / 2 }; })()`,
      `(() => { const r = document.querySelector('[data-section-ruler]').getBoundingClientRect(); ` +
        `return { x: r.left + 200, y: r.top + r.height / 2 }; })()`,
    );
    await waitFor(
      'the part cue moved',
      `Number(document.querySelector('[data-section-playhead]').dataset.cueTick) > 0`,
    );
    check('the part timeline cues by dragging its ruler', true);

    // Notes whole: select all, copy, paste at the cursor, the clip
    // holding twice the notes, one undo taking the paste back.
    await rightPress('a placed block, to edit its clip', '[data-section-placement]');
    await waitFor('the block menu again', `document.querySelector('[data-menu-item="Edit clip"]') !== null`);
    await press('Edit clip', '[data-menu-item="Edit clip"]');
    await waitFor('the piano roll', `document.querySelector('[data-piano-roll]') !== null`);
    const notesBefore = await read(`Number(document.querySelector('[data-piano-roll]').dataset.noteCount)`);

    // The temporary sound is one source, chosen in a dialog (ADR
    // 0054): the frame states it on one button - never a pair of
    // selects - and the dialog states first that the track decides
    // the final sound and this one is for hearing only. A preset
    // row seats the clip on a neutral track copy and the clip
    // sounds through it; a track row then hears it as the song
    // plays it on that track. Neither choice writes anything.
    await press('the temporary sound, for a note clip', '[data-field="audition-sound"]');
    await waitFor(
      'the temporary sound dialog, for a note clip',
      `document.querySelector('[data-sound-dialog]') !== null`,
    );
    check(
      'the sound dialog states the standing note and the track and preset groups',
      (await read(
        `document.querySelector('[data-sound-dialog]').textContent.includes('The final sound is decided by the track') && ` +
          `document.querySelector('[data-sound-group="track"]') !== null && ` +
          `document.querySelector('[data-sound-group="preset"]') !== null`,
      )) === true,
    );
    const presetRowWords = await read(
      `document.querySelector('[data-sound-group="preset"] [data-sound-preset]:not([disabled])')?.textContent ?? ''`,
    );
    await press('a preset row', '[data-sound-group="preset"] [data-sound-preset]:not([disabled])');
    await waitFor(
      'the dialog closed on the preset',
      `document.querySelector('[data-sound-dialog]') === null`,
    );
    check(
      'the frame states the chosen preset as its one source',
      typeof presetRowWords === 'string' &&
        presetRowWords !== '' &&
        (await read(`document.querySelector('[data-field="audition-sound"]').textContent`)) ===
          presetRowWords,
      typeof presetRowWords === 'string' ? presetRowWords : '',
    );
    await read('window.__kvadratSmokeReset()');
    await press('Play clip, through the preset', '[data-action="audition-clip"]');
    const presetSound = await waitForSound('the clip through the chosen preset');
    check('the clip sounds through the chosen preset', true, audioWords(presetSound));
    await press('Stop clip, through the preset', '[data-action="audition-clip"]');
    await press('the temporary sound, once more', '[data-field="audition-sound"]');
    await waitFor(
      'the temporary sound dialog, once more',
      `document.querySelector('[data-sound-dialog]') !== null`,
    );
    await press('the track row the editor stands on', '[data-sound-group="track"] [data-sound-track="0"]');
    await waitFor(
      'the dialog closed on the track',
      `document.querySelector('[data-sound-dialog]') === null`,
    );
    check(
      'the frame states the chosen track as its one source',
      (await read(
        `(document.querySelector('[data-field="audition-sound"]')?.textContent ?? '').startsWith('Track 1 ')`,
      )) === true,
    );
    await read(`document.querySelector('[data-canvas="piano-roll"]').focus(); true`);
    // A copy with nothing selected is refused, and the refusal is
    // a warning snackbar (ADR 0045) - the person's next press is
    // its answer, so no dialog stands in the way.
    await keyPress('c', 'KeyC', 2);
    await waitFor(
      'the warning snackbar',
      `document.querySelector('[data-snackbar][data-notice-kind="warning"]')?.textContent.includes('No notes are selected') ?? false`,
    );
    check(
      'a refusal stands as a warning snackbar, not a dialog',
      (await read(`document.querySelector('[data-blocking-notice]') === null`)) === true,
    );
    await press('the warning snackbar close', '[data-snackbar] [data-action="snackbar-dismiss"]');
    await waitFor('the warning dismissed', `document.querySelector('[data-snackbar]') === null`);
    await keyPress('a', 'KeyA', 2);
    await keyPress('c', 'KeyC', 2);
    await keyPress('v', 'KeyV', 2);
    await waitUntil(
      'the notes pasted whole',
      async () =>
        typeof notesBefore === 'number' &&
        (await read(`Number(document.querySelector('[data-piano-roll]').dataset.noteCount)`)) ===
          notesBefore * 2,
    );
    check('notes select, copy, and paste by keyboard', true, `${String(notesBefore)} to ${String(await read(`document.querySelector('[data-piano-roll]').dataset.noteCount`))} notes`);
    await rightPressPoint(
      'the roll itself',
      `(() => { const r = document.querySelector('[data-canvas="piano-roll"]').getBoundingClientRect(); ` +
        `return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`,
    );
    await waitFor('the roll menu', `document.querySelector('[data-context-menu]') !== null`);
    check('the piano roll answers a right-click with its own menu', true);
    await keyPress('Escape', 'Escape');
    await waitFor('the roll menu closed', `document.querySelector('[data-context-menu]') === null`);


    // Settings and a MIDI keyboard (ADR 0035): the fake input the
    // protocol injected, the split layout picked on the keyboard
    // itself, then real bytes - a duration key, a velocity key, a
    // chord gathered until every pitch key is released - writing one
    // step in the roll. No real device stands anywhere in this.
    await pressPoint(
      'the Edit menu',
      `(() => { const e = [...document.querySelectorAll('[role="menubar"] button')] ` +
        `.find((b) => b.textContent.trim() === 'Edit'); ` +
        `const b = e.getBoundingClientRect(); ` +
        `return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`,
    );
    await waitFor('the settings item', `document.querySelector('[data-menu-item="app-settings"]') !== null`);
    await press('Settings', '[data-menu-item="app-settings"]');
    await waitFor('the settings screen', `document.querySelector('[data-app-settings]') !== null`);
    check(
      'settings state the MIDI device the platform gave',
      (await read(
        `document.querySelector('[data-app-settings]').dataset.midiStatus === 'ready' && ` +
          `document.querySelector('[data-midi-words]').textContent.includes('1 input')`,
      )) === true,
    );
    await press('the split layout', '[data-action="layout-split"]');
    await waitFor(
      'the split keyboard drawn',
      `document.querySelector('[data-app-settings]').dataset.layout === 'split' && ` +
        `document.querySelector('[data-mapped-key="36"]').dataset.zone === 'function' && ` +
        `document.querySelector('[data-mapped-key="48"]').dataset.zone === 'velocity' && ` +
        `document.querySelector('[data-mapped-key="60"]').dataset.zone === 'pitch' && ` +
        `document.querySelector('[data-split-handle="high"]') !== null`,
    );
    check('the keyboard itself wears the split', true);
    // The walk is a keyboard act, and its precondition is the
    // handle holding the keyboard: stated and waited for before
    // each press, never assumed across the first press's own
    // state change, so a focus lost on a slow machine names
    // itself here instead of standing at the end as a split
    // that never walked back.
    const pitchHandleHoldsKeyboard = `document.activeElement === document.querySelector('[data-split-handle="high"]')`;
    await read(`document.querySelector('[data-split-handle="high"]').focus(); true`);
    await waitFor('the pitch handle holding the keyboard', pitchHandleHoldsKeyboard);
    await keyPress('ArrowRight', 'ArrowRight');
    await waitFor(
      'the pitch split walked one key',
      `document.querySelector('[data-split-handle="high"]').dataset.splitNote === '61'`,
    );
    await waitFor('the pitch handle still holding the keyboard', pitchHandleHoldsKeyboard);
    await keyPress('ArrowLeft', 'ArrowLeft');
    await waitFor(
      'the pitch split walked back',
      `document.querySelector('[data-split-handle="high"]').dataset.splitNote === '60'`,
    );
    check('a split point moves on the keyboard and is kept', (await read(`localStorage.getItem('kvadrat.settings') !== null`)) === true);
    await press('close settings', '[data-action="close-settings"]');
    await waitFor('the piano roll again', `document.querySelector('[data-piano-roll]') !== null`);
    await press('step input, on', '[data-action="step-input"]');
    await waitFor('the MIDI strip', `document.querySelector('[data-midi-strip]') !== null`);
    const midiNotesBefore = await read(`Number(document.querySelector('[data-piano-roll]').dataset.noteCount)`);
    // Quarter note (38), the accent velocity (59), then C and E held
    // together and released: one chord, one advance of 480 ticks.
    await read(`window.__kvadratSmokeMidi([0x90, 38, 90])`);
    await waitFor('the duration key read', `document.querySelector('[data-midi-strip]').dataset.midiValue === 'quarter'`);
    await read(`window.__kvadratSmokeMidi([0x90, 59, 90])`);
    await waitFor('the velocity key read', `document.querySelector('[data-midi-strip]').dataset.midiVelocity === '127'`);
    await read(`window.__kvadratSmokeMidi([0x90, 60, 80])`);
    await read(`window.__kvadratSmokeMidi([0x90, 64, 80])`);
    await read(`window.__kvadratSmokeMidi([0x80, 60, 0])`);
    check(
      'a chord held partway writes nothing yet',
      (await read(`Number(document.querySelector('[data-piano-roll]').dataset.noteCount)`)) === midiNotesBefore,
    );
    await read(`window.__kvadratSmokeMidi([0x90, 64, 0])`);
    await waitUntil(
      'the chord written on the last release',
      async () =>
        typeof midiNotesBefore === 'number' &&
        (await read(`Number(document.querySelector('[data-piano-roll]').dataset.noteCount)`)) ===
          midiNotesBefore + 2,
    );
    check(
      'split MIDI step input writes a chord and advances one quarter',
      (await read(`document.querySelector('[data-piano-roll]').dataset.stepCursor`)) === '480',
      `${String(midiNotesBefore)} notes before, cursor ${String(await read(`document.querySelector('[data-piano-roll]').dataset.stepCursor`))}`,
    );
    await read(`window.__kvadratSmokeMidi([0x90, 44, 90])`);
    await waitFor('a rest advancing the cursor', `document.querySelector('[data-piano-roll]').dataset.stepCursor === '960'`);
    check('the rest key advances without writing', true);

    // A phone window (ADR 0036), last, so no check above depends on
    // it: 390 by 844 CSS pixels - under the 48rem breakpoint and the
    // 30rem refinements both, an ordinary phone held upright - mobile
    // and touch emulated through the protocol, then a reload, so the
    // page opens at that size as a phone opens it rather than being
    // squeezed mid-session. What stands is the contract, measured,
    // never a screenshot: the page itself never overflows sideways
    // (dense grids scroll inside their own frames, which is theirs to
    // do and not measured here), the four mode tabs stand whole in
    // the window in every mode, Play in Song is a full touch target,
    // and the song sounds. The 44-pixel target is judged at 43, so
    // subpixel rounding cannot fail a target that stands; the
    // measured size is printed either way. Layout failures are
    // checks, not waits, so one mode overflowing still reports the
    // other three. The presses are the protocol's pointer events, as
    // everywhere above: this establishes a narrow Chromium window,
    // not a finger, Safari, or a phone (docs/verification/web.md,
    // W36).
    await page('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await page('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    // The hand stated beside the size, never read from it (ADR 0039):
    // a coarse primary with no hover, as a phone states itself.
    await page('Emulation.setEmulatedMedia', {
      features: [
        { name: 'pointer', value: 'coarse' },
        { name: 'any-pointer', value: 'coarse' },
        { name: 'hover', value: 'none' },
        { name: 'any-hover', value: 'none' },
      ],
    });
    await page('Page.reload');
    await waitFor('the song to open on a phone', titleStands);
    await waitFor(
      'the arrangement at a phone window',
      `document.querySelectorAll('[data-track]').length === 8 && ` +
        `window.innerWidth === 390 && window.innerHeight === 844`,
    );

    /**
     * One mode measured at the phone window, from the top of the page
     * as a hand arrives at it: no page horizontal overflow past a
     * pixel of rounding, and the four mode tabs whole in the window
     * at a touch target's height. A fixed expression written in this
     * file alone; what the page states comes back as numbers and is
     * judged here, never interpolated into evaluated code. The
     * standing returns whole, so Song can judge Play from the same
     * measurement.
     */
    const checkPhoneMode = async (mode: string): Promise<unknown> => {
      await read(`window.scrollTo(0, 0); true`);
      const stood = await read(
        `(() => { const tabs = [...document.querySelectorAll('[role="tab"]')] ` +
          `.map((e) => e.getBoundingClientRect()); ` +
          `const play = document.querySelector('[data-action="play"]')?.getBoundingClientRect(); ` +
          `const inside = (b) => b.width > 0 && b.height > 0 && b.left >= -1 && b.top >= -1 && ` +
          `b.right <= window.innerWidth + 1 && b.bottom <= window.innerHeight + 1; ` +
          `return { innerWidth: window.innerWidth, ` +
          `documentWidth: document.documentElement.scrollWidth, ` +
          `bodyWidth: document.body.scrollWidth, ` +
          `tabs: tabs.length, ` +
          `tabsInside: tabs.length === 4 && tabs.every(inside), ` +
          `tabMinHeight: tabs.length === 0 ? 0 : Math.min(...tabs.map((b) => b.height)), ` +
          `tabMinWidth: tabs.length === 0 ? 0 : Math.min(...tabs.map((b) => b.width)), ` +
          `playInside: play !== undefined && inside(play), ` +
          `playHeight: play?.height ?? 0, playWidth: play?.width ?? 0 }; })()`,
      );
      const width = numberFieldOf(stood, 'innerWidth') ?? 0;
      check(
        `no page horizontal overflow on a phone in ${mode}`,
        width === 390 &&
          (numberFieldOf(stood, 'documentWidth') ?? 999) <= width + 1 &&
          (numberFieldOf(stood, 'bodyWidth') ?? 999) <= width + 1,
        `window ${String(width)}, document ${String(numberFieldOf(stood, 'documentWidth') ?? -1)}, ` +
          `body ${String(numberFieldOf(stood, 'bodyWidth') ?? -1)}`,
      );
      check(
        `the four mode tabs stand in the phone window in ${mode}`,
        numberFieldOf(stood, 'tabs') === 4 &&
          fieldOf(stood, 'tabsInside') === true &&
          (numberFieldOf(stood, 'tabMinHeight') ?? 0) >= 43,
        `${String(numberFieldOf(stood, 'tabs') ?? 0)} tabs, smallest ` +
          `${String(Math.round(numberFieldOf(stood, 'tabMinWidth') ?? 0))} by ` +
          `${String(Math.round(numberFieldOf(stood, 'tabMinHeight') ?? 0))} pixels`,
      );
      return stood;
    };

    const phoneSong = await checkPhoneMode('Song');
    check(
      'Play stands in the phone window at a touch target',
      fieldOf(phoneSong, 'playInside') === true &&
        (numberFieldOf(phoneSong, 'playHeight') ?? 0) >= 43,
      `${String(Math.round(numberFieldOf(phoneSong, 'playWidth') ?? 0))} by ` +
        `${String(Math.round(numberFieldOf(phoneSong, 'playHeight') ?? 0))} pixels`,
    );
    await press('the sounds mode, on a phone', '[data-action="mode-sounds"]');
    await waitFor(
      'the preset editor on a phone',
      `document.querySelector('[data-preset-editor]') !== null`,
    );
    await checkPhoneMode('Sounds');
    await press('the clips mode, on a phone', '[data-action="mode-clips"]');
    await waitFor(
      'the clip library on a phone',
      `document.querySelector('[data-clip-library]') !== null`,
    );
    await checkPhoneMode('Clips');
    await press('the sections mode, on a phone', '[data-action="mode-sections"]');
    await waitFor(
      'the parts on a phone',
      `document.querySelectorAll('[data-section-open]').length >= 2`,
    );
    await checkPhoneMode('Sections');
    await press('the song mode, on a phone', '[data-action="mode-song"]');
    await waitFor(
      'the arrangement returned to, on a phone',
      `document.querySelectorAll('[data-track]').length === 8`,
    );
    await checkPhoneMode('Song, returned to');

    // Playback at that window, the one thing a phone must do whole:
    // the same analyser floor as the desktop run, no counter read,
    // because what the transport may put away at this width is the
    // layout's to decide and the sound is not.
    await read('window.__kvadratSmokeReset()');
    await press('Play, on a phone', '[data-action="play"]');
    await waitFor(
      'the transport to play on a phone',
      `document.querySelector('[data-action="play"]').textContent.includes('Pause')`,
    );
    const phoneSound = await waitForSound('the song on a phone');
    check('the song is non-silent on a phone', true, audioWords(phoneSound));
    await press('Stop, on a phone', '[data-action="stop"]');
    await waitFor(
      'the transport to stop on a phone',
      `document.querySelector('[data-action="play"]').textContent.includes('Play')`,
    );

    // Below the large window the menubar stands down (ADR 0052):
    // a menu is a mouse's shape, and the tablet's width does not
    // make it a finger's. Its verbs stand as tool buttons in the
    // row instead - the four file verbs a hand reaches for as
    // pictograms, the rest behind one overflow menu - and a modal
    // dialog is the whole window, a sheet from edge to edge. The
    // tablet states the same standing at its own window below.
    const phoneTools = await read(
      `(() => ({ menubar: document.querySelector('[role="menubar"][aria-label="Kvadrat"]') !== null, ` +
        `newSong: document.querySelector('[data-action="file-new"]') !== null, ` +
        `open: document.querySelector('[data-action="file-open"]') !== null, ` +
        `save: document.querySelector('[data-action="file-save"]') !== null, ` +
        `wav: document.querySelector('[data-action="file-export-wav"]') !== null, ` +
        `overflow: document.querySelector('[data-overflow-menu="file-tools"]') !== null }))()`,
    );
    check(
      'no menubar on a phone: the file verbs stand as tool buttons',
      fieldOf(phoneTools, 'menubar') === false &&
        fieldOf(phoneTools, 'newSong') === true &&
        fieldOf(phoneTools, 'open') === true &&
        fieldOf(phoneTools, 'save') === true &&
        fieldOf(phoneTools, 'wav') === true &&
        fieldOf(phoneTools, 'overflow') === true,
    );
    await press('the file tools overflow, on a phone', '[data-overflow-menu="file-tools"]');
    await waitFor(
      'the overflow menu to open on a phone',
      `[...document.querySelectorAll('[role="menuitem"]')].some((e) => e.textContent.trim() === 'Paste JSON...')`,
    );
    await pressPoint(
      'Paste JSON, in the overflow menu',
      `(() => { const e = [...document.querySelectorAll('[role="menuitem"]')] ` +
        `.find((b) => b.textContent.trim() === 'Paste JSON...'); ` +
        `const b = e.getBoundingClientRect(); ` +
        `return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`,
    );
    await waitFor('the paste dialog on a phone', `document.querySelector('[data-paste-dialog]') !== null`);
    const phoneDialog = await read(
      `(() => { const box = document.querySelector('[data-paste-dialog]')` +
        `.closest('[role="dialog"]').getBoundingClientRect(); ` +
        `return { left: box.left, top: box.top, right: box.right, bottom: box.bottom }; })()`,
    );
    check(
      'a dialog on a phone is the whole window, edge to edge',
      Math.abs(numberFieldOf(phoneDialog, 'left') ?? 99) <= 1 &&
        Math.abs(numberFieldOf(phoneDialog, 'top') ?? 99) <= 1 &&
        Math.abs((numberFieldOf(phoneDialog, 'right') ?? 0) - 390) <= 1 &&
        Math.abs((numberFieldOf(phoneDialog, 'bottom') ?? 0) - 844) <= 1,
      `dialog ${String(Math.round(numberFieldOf(phoneDialog, 'left') ?? -1))},` +
        `${String(Math.round(numberFieldOf(phoneDialog, 'top') ?? -1))} to ` +
        `${String(Math.round(numberFieldOf(phoneDialog, 'right') ?? -1))},` +
        `${String(Math.round(numberFieldOf(phoneDialog, 'bottom') ?? -1))} of 390 by 844`,
    );
    await press('Close Paste JSON, on a phone', '[aria-label="Close Paste JSON"]');
    await waitFor(
      'the paste dialog closed on a phone',
      `document.querySelector('[data-paste-dialog]') === null`,
    );
    await press('the file tools overflow, for Settings', '[data-overflow-menu="file-tools"]');
    await waitFor(
      'the Settings item in the overflow',
      `document.querySelector('[data-menu-item="app-settings"]') !== null`,
    );
    await press('Settings, in the overflow', '[data-menu-item="app-settings"]');
    await waitFor('the settings screen on a phone', `document.querySelector('[data-app-settings]') !== null`);
    check('Settings stands from the overflow menu on a phone', true);
    await press('close settings, on a phone', '[data-action="close-settings"]');
    await waitFor(
      'the settings screen closed on a phone',
      `document.querySelector('[data-app-settings]') === null`,
    );

    // The playhead followed by the page (ADR 0038), at the window
    // where it matters: this timeline holds a few bars, so a cue
    // eight bars in stands far past it. Nothing here waits a
    // duration. The cue is stated stopped, by the focused handle's
    // arrows, a bar a press and each press waited for in the tick
    // the handle states, because a seek is answered by the audio
    // thread and arrows stated faster than it answers would read
    // one place eight times. The handle's focus is stated and
    // waited for again before every press, because a press can set
    // off a re-render that replaces the handle and drops the
    // focus, and an arrow with no focused handle goes nowhere.
    // The view is put back at the start
    // while stopped - a stopped screen is never scrolled by follow,
    // and the scroll is remembered, not read as a hand taking a run
    // that is not sounding - then Play, and the page must turn to
    // the music: the condition is the scroller standing well past
    // the start, however the browser eases it there. Stop returns
    // to the cue, so the same standing states the refusal: Follow
    // off, the view at the start, Play again, the tick waited for
    // well past the cue, and the scroller still where it was put.
    // Last, the switch over a reload, because it is the
    // application's and kept in the browser. What this does not
    // state: a hand scrolling mid-run suspending it, a gesture
    // holding a page, the roll's instant flip, a part's timeline,
    // reduced motion, or any feel - the pure reading is tested
    // whole beside it, and the rest is owed a person
    // (docs/verification/web.md, W38). Every expression is fixed
    // in this file; the ticks and pixels the page states are judged
    // in this process, never interpolated into evaluated code.
    const arrangementLeft = `document.querySelector('section[aria-label="Song timeline"]').scrollLeft`;
    /** The tick the playhead handle states, or a place no song stands at. */
    const handleTick = async (): Promise<number> => {
      const tick = await read(
        `Number(document.querySelector('[data-playhead-handle]').dataset.tick)`,
      );
      return typeof tick === 'number' ? tick : -1;
    };
    /** Where the arrangement scroller stands, in pixels. */
    const arrangementPixels = async (): Promise<number> => {
      const pixels = await read(arrangementLeft);
      return typeof pixels === 'number' ? pixels : -1;
    };
    /** The cue walked the stated bars, each seek waited for before the next. */
    const cueBars = async (rest: number): Promise<void> => {
      if (rest === 0) {
        return;
      }
      await read(`document.querySelector('[data-playhead-handle]').focus(); true`);
      await waitFor(
        'the handle holding the keyboard',
        `document.activeElement === document.querySelector('[data-playhead-handle]')`,
      );
      const before = await handleTick();
      await keyPress('ArrowRight', 'ArrowRight');
      await waitUntil(
        `the cue a bar later (press ${String(8 - rest + 1)} of 8, from tick ${String(before)})`,
        async () => (await handleTick()) > before,
      );
      return cueBars(rest - 1);
    };
    await cueBars(8);
    const cuedTick = await handleTick();
    await read(
      `document.querySelector('section[aria-label="Song timeline"]').scrollLeft = 0; true`,
    );
    await waitFor('the timeline back at its start, stopped', `${arrangementLeft} === 0`);
    check(
      'a cue far past a phone timeline, the view still at the start',
      cuedTick > 10_000,
      `cue tick ${String(cuedTick)}`,
    );
    await press('Play, to be followed', '[data-action="play"]');
    await waitFor(
      'the transport to play, to be followed',
      `document.querySelector('[data-action="play"]').textContent.includes('Pause')`,
    );
    await waitFor('the page turned to the playhead', `${arrangementLeft} > 400`);
    check(
      'the timeline turns the page to a sounding playhead',
      true,
      `scroller at ${String(Math.round(await arrangementPixels()))} pixels`,
    );
    await press('Stop, followed', '[data-action="stop"]');
    await waitFor(
      'the transport to stop, followed',
      `document.querySelector('[data-action="play"]').textContent.includes('Play')`,
    );
    check(
      'Follow states by its icon color too, a filled tile while on',
      (await read(
        `(() => { const e = document.querySelector('[data-action="follow-playhead"]'); ` +
          `const style = getComputedStyle(e); ` +
          `return style.backgroundColor === 'rgb(240, 230, 210)' && style.color === 'rgb(16, 16, 19)' && ` +
          `e.querySelector('[data-led]') === null && e.dataset.pressedTone === 'icon'; })()`,
      )) === true,
    );
    await press('Follow, off', '[data-action="follow-playhead"]');
    await waitFor(
      'Follow off',
      `document.querySelector('[data-action="follow-playhead"]').getAttribute('aria-pressed') === 'false'`,
    );
    check(
      'Follow unfilled and dim when off, no lamp in its box',
      (await read(
        `(() => { const e = document.querySelector('[data-action="follow-playhead"]'); ` +
          `const style = getComputedStyle(e); ` +
          `return style.color === 'rgb(185, 176, 160)' && style.backgroundColor === 'rgba(0, 0, 0, 0)' && ` +
          `e.querySelector('[data-led]') === null && e.dataset.pressedTone === 'icon'; })()`,
      )) === true,
    );
    await read(
      `document.querySelector('section[aria-label="Song timeline"]').scrollLeft = 0; true`,
    );
    await waitFor('the timeline at its start again', `${arrangementLeft} === 0`);
    await press('Play, unfollowed', '[data-action="play"]');
    await waitFor(
      'the transport to play, unfollowed',
      `document.querySelector('[data-action="play"]').textContent.includes('Pause')`,
    );
    // Put the view back once the run stands, so a nudge the press
    // itself earned - focus, anchoring, a smooth scroll landing
    // late - is not read as following. What is judged is the run.
    await read(
      `document.querySelector('section[aria-label="Song timeline"]').scrollLeft = 0; true`,
    );
    await waitFor('the timeline at its start, sounding', `${arrangementLeft} === 0`);
    await waitUntil(
      'the playhead well past its cue, unfollowed',
      async () => (await handleTick()) > cuedTick + 960,
    );
    check(
      'with Follow off the timeline stands where it was put',
      (await arrangementPixels()) < 5,
      `tick ${String(await handleTick())}, scroller at ${String(await arrangementPixels())} pixels`,
    );
    await press('Stop, unfollowed', '[data-action="stop"]');
    await waitFor(
      'the transport to stop, unfollowed',
      `document.querySelector('[data-action="play"]').textContent.includes('Play')`,
    );
    await page('Page.reload');
    await waitFor('the song to open again, Follow off', titleStands);
    await waitFor(
      'the arrangement again, Follow off',
      `document.querySelectorAll('[data-track]').length === 8 && ` +
        `document.querySelector('[data-action="follow-playhead"]') !== null`,
    );
    check(
      'Follow off is kept over a reload, in the browser and no song',
      (await read(
        `document.querySelector('[data-action="follow-playhead"]').getAttribute('aria-pressed')`,
      )) === 'false',
    );
    await press('Follow, on again', '[data-action="follow-playhead"]');
    await waitFor(
      'Follow on again',
      `document.querySelector('[data-action="follow-playhead"]').getAttribute('aria-pressed') === 'true'`,
    );
    check('Follow turns on again by its toggle', true);


    // The two axes apart (ADR 0039), measured where ADR 0036 could
    // not tell them apart: a tablet is a wide window under a finger,
    // a small window under a mouse stays compact, and a large window
    // under a finger still gets the targets. The size and the hand
    // are emulated separately through the protocol, because that is
    // the whole claim; the gestures are scripted pointer events of
    // the stated type, which establishes the wiring and nothing
    // about a finger, Safari, or hardware (docs/verification/web.md,
    // W39). Every expression is fixed in this file.
    /** One window and one hand, stated separately, the page reloaded under both. */
    const axesWindow = async (
      name: string,
      width: number,
      height: number,
      hand: 'touch' | 'pointer',
    ): Promise<void> => {
      await page('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: hand === 'touch',
      });
      await page('Emulation.setTouchEmulationEnabled', {
        enabled: hand === 'touch',
        maxTouchPoints: 5,
      });
      await page('Emulation.setEmulatedMedia', {
        features:
          hand === 'touch'
            ? [
                { name: 'pointer', value: 'coarse' },
                { name: 'any-pointer', value: 'coarse' },
                { name: 'hover', value: 'none' },
                { name: 'any-hover', value: 'none' },
              ]
            : [
                { name: 'pointer', value: 'fine' },
                { name: 'any-pointer', value: 'fine' },
                { name: 'hover', value: 'hover' },
                { name: 'any-hover', value: 'hover' },
              ],
      });
      await page('Page.reload');
      await waitFor(`the song to open, ${name}`, titleStands);
      await waitFor(
        `the arrangement, ${name}`,
        `document.querySelectorAll('[data-track]').length === 8 && ` +
          `window.innerWidth === ${String(width)}`,
      );
    };
    /** The standing both axes are judged from: targets, header, overflow, queries. */
    const axesStanding = async (): Promise<unknown> =>
      read(
        `(() => { const tabs = [...document.querySelectorAll('[role="tab"]')] ` +
          `.map((e) => e.getBoundingClientRect()); ` +
          `const play = document.querySelector('[data-action="play"]').getBoundingClientRect(); ` +
          `const header = document.querySelector('[data-track]').firstElementChild.getBoundingClientRect(); ` +
          `return { innerWidth: window.innerWidth, ` +
          `documentWidth: document.documentElement.scrollWidth, ` +
          `tabMinHeight: Math.min(...tabs.map((b) => b.height)), ` +
          `playHeight: play.height, headerWidth: header.width, ` +
          `coarse: matchMedia('(pointer: coarse)').matches, ` +
          `hoverNone: matchMedia('(hover: none)').matches }; })()`,
      );

    await axesWindow('a tablet upright', 820, 1180, 'touch');
    const tablet = await axesStanding();
    check(
      'a tablet upright: the wide layout at a finger size, not the phone',
      (numberFieldOf(tablet, 'documentWidth') ?? 9999) <= 821 &&
        (numberFieldOf(tablet, 'tabMinHeight') ?? 0) >= 43 &&
        (numberFieldOf(tablet, 'playHeight') ?? 0) >= 43 &&
        Math.round(numberFieldOf(tablet, 'headerWidth') ?? 0) === 220 &&
        fieldOf(tablet, 'coarse') === true &&
        fieldOf(tablet, 'hoverNone') === true,
      `tabs ${String(Math.round(numberFieldOf(tablet, 'tabMinHeight') ?? 0))}, ` +
        `Play ${String(Math.round(numberFieldOf(tablet, 'playHeight') ?? 0))}, ` +
        `header ${String(Math.round(numberFieldOf(tablet, 'headerWidth') ?? 0))} pixels`,
    );
    // The menubar stands down at the tablet's width too (ADR
    // 0052): the bar is past 72rem, this window is under it, so
    // the file verbs stand as the same tool buttons the phone
    // showed, and no menu bar stands to be missed by a finger.
    const tabletTools = await read(
      `(() => ({ menubar: document.querySelector('[role="menubar"][aria-label="Kvadrat"]') !== null, ` +
        `fileButtons: ['file-new', 'file-open', 'file-save', 'file-export-wav']` +
        `.every((a) => document.querySelector('[data-action="' + a + '"]') !== null), ` +
        `overflow: document.querySelector('[data-overflow-menu="file-tools"]') !== null }))()`,
    );
    check(
      'no menubar on a tablet either: the file verbs stand as tool buttons',
      fieldOf(tabletTools, 'menubar') === false &&
        fieldOf(tabletTools, 'fileButtons') === true &&
        fieldOf(tabletTools, 'overflow') === true,
    );
    await press('the sounds mode, on a tablet', '[data-action="mode-sounds"]');
    await waitFor('the preset editor on a tablet', `document.querySelector('[data-preset-editor]') !== null`);
    const tabletSounds = await read(
      `(() => { const slots = document.querySelector('section[aria-label="Preset slots"]').getBoundingClientRect(); ` +
        `const panel = document.querySelector('section[aria-label="Preset editor"]').getBoundingClientRect(); ` +
        `const slot = document.querySelector('[data-preset-slot]').getBoundingClientRect(); ` +
        `return { beside: slots.right <= panel.left + 1, slotHeight: slot.height }; })()`,
    );
    check(
      'Sounds on a tablet: slots beside the panel, each a full target',
      fieldOf(tabletSounds, 'beside') === true &&
        (numberFieldOf(tabletSounds, 'slotHeight') ?? 0) >= 43,
      `slot ${String(Math.round(numberFieldOf(tabletSounds, 'slotHeight') ?? 0))} pixels`,
    );
    await press('the song mode, on a tablet', '[data-action="mode-song"]');
    await waitFor('the arrangement on a tablet again', `document.querySelectorAll('[data-track]').length === 8`);

    // A tap is answered on its release, never its landing (ADR
    // 0042). One unselected block, three presses scripted as the
    // touches they are, each stating the click a platform may state
    // for its release: a swipe across the block selects nothing, a
    // pinch beginning on it selects nothing, and a clean tap - down,
    // still, up - selects it. Each press is one scripted word, so no
    // hold timer or scroll frame stands between its events; the
    // pinch states no travel, so no zoom and no anchor scroll is
    // owed here either.
    const tapTarget = await read(
      `(() => { const e = [...document.querySelectorAll('[data-placement]')] ` +
        `.find((b) => b.getAttribute('aria-pressed') !== 'true'); ` +
        `window.__kvadratSmokeTap = e.dataset.placement; return e.dataset.placement; })()`,
    );
    /** One scripted touch press on the tap target, its release click included. */
    const tapPress = async (body: string): Promise<unknown> =>
      read(
        `(() => { const e = document.querySelector( ` +
          `'[data-placement="' + window.__kvadratSmokeTap + '"]'); ` +
          `const r = e.getBoundingClientRect(); const x = r.left + 20; const y = r.top + 10; ` +
          `const at = (type, id, px, primary) => e.dispatchEvent(new PointerEvent(type, ` +
          `{ bubbles: true, pointerId: id, pointerType: 'touch', isPrimary: primary, ` +
          `button: 0, clientX: px, clientY: y })); ` +
          `const click = () => e.dispatchEvent(new MouseEvent('click', ` +
          `{ bubbles: true, detail: 1, clientX: x, clientY: y })); ` +
          body +
          ` return new Promise((done) => requestAnimationFrame(() => ` +
          `requestAnimationFrame(() => done(e.getAttribute('aria-pressed'))))); })()`,
      );
    const swiped = await tapPress(
      `at('pointerdown', 41, x, true); at('pointermove', 41, x + 70, true); ` +
        `at('pointerup', 41, x + 70, true); click();`,
    );
    check(
      'a swipe beginning on a block selects nothing',
      swiped !== 'true',
      `block ${String(tapTarget)} aria-pressed ${String(swiped)}`,
    );
    const pinched = await tapPress(
      `at('pointerdown', 42, x, true); at('pointerdown', 43, x + 120, false); ` +
        `at('pointerup', 42, x, true); at('pointerup', 43, x + 120, false); click();`,
    );
    check(
      'a pinch beginning on a block selects nothing',
      pinched !== 'true',
      `block ${String(tapTarget)} aria-pressed ${String(pinched)}`,
    );
    await tapPress(`at('pointerdown', 44, x, true); at('pointerup', 44, x + 3, true); click();`);
    await waitFor(
      'the tapped block selected',
      `document.querySelector('[data-placement="' + window.__kvadratSmokeTap + '"]')` +
        `.getAttribute('aria-pressed') === 'true'`,
    );
    check('a clean tap selects on its release', true, `block ${String(tapTarget)}`);

    // A pinch, scripted as the two touches it is: the span more than
    // doubling states a wider level, and the timeline's own width is
    // the measurement. The gesture is not over when the width lands:
    // the zoom keeps the music under the hand by a scroll stated in
    // an animation frame, and its scroll event is delivered later
    // still, in no order against the render a poll can see. A real
    // pinch earns that frame while the fingers stand; this one is
    // scripted in no time at all, so the run waits for the scroll
    // itself, heard by a listener standing before the touches, and
    // then two frames, which flush any scroll the render queued
    // beside it. Without that, a slow runner delivers the anchor
    // scroll inside the long press below, a scroll cancels a hold
    // as it should - the view moved under the finger - and the menu
    // never stands, however long the run waits for it.
    const widthBefore = await read(
      `document.querySelector('section[aria-label="Song timeline"]').scrollWidth`,
    );
    await read(
      `(() => { const e = document.querySelector('section[aria-label="Song timeline"]'); ` +
        `window.__kvadratSmokePinchScrolled = false; ` +
        `e.addEventListener('scroll', () => { window.__kvadratSmokePinchScrolled = true; }, ` +
        `{ once: true }); ` +
        `const r = e.getBoundingClientRect(); const y = r.top + 120; ` +
        `const at = (type, id, x) => e.dispatchEvent(new PointerEvent(type, ` +
        `{ bubbles: true, pointerId: id, pointerType: 'touch', clientX: x, clientY: y })); ` +
        `at('pointerdown', 11, r.left + 300); at('pointerdown', 12, r.left + 400); ` +
        `at('pointermove', 11, r.left + 240); at('pointermove', 12, r.left + 460); ` +
        `at('pointerup', 11, r.left + 240); at('pointerup', 12, r.left + 460); return true; })()`,
    );
    await waitUntil(
      'the timeline wider after a pinch',
      async () =>
        Number(await read(`document.querySelector('section[aria-label="Song timeline"]').scrollWidth`)) >
        Number(widthBefore),
    );
    await waitFor(
      'the pinch anchor scroll to land',
      `window.__kvadratSmokePinchScrolled === true`,
    );
    await read(
      `new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))`,
    );
    check(
      'two fingers pinch the Song timeline a level wider',
      true,
      `scroll width ${String(widthBefore)} to ` +
        String(await read(`document.querySelector('section[aria-label="Song timeline"]').scrollWidth`)) +
        `, scroller at ${String(await read(`document.querySelector('section[aria-label="Song timeline"]').scrollLeft`))} pixels`,
    );

    // A long press, scripted as the still touch it is: the block's
    // own menu, the same one a right press opens, and no click
    // stated on the work when the finger leaves.
    await read(
      `(() => { const e = document.querySelector('[data-placement]'); ` +
        `const r = e.getBoundingClientRect(); ` +
        `e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 21, ` +
        `pointerType: 'touch', clientX: r.left + 20, clientY: r.top + 10 })); return true; })()`,
    );
    await waitFor('the long-press menu', `document.querySelector('[data-context-menu]') !== null`);
    check(
      'a long press opens the block menu a right press opens',
      true,
      String(await read(`document.querySelector('[data-context-menu]').dataset.contextMenu`)),
    );
    await read(
      `(() => { const e = document.querySelector('[data-placement]'); ` +
        `e.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 21, ` +
        `pointerType: 'touch' })); return true; })()`,
    );
    await keyPress('Escape', 'Escape');
    await waitFor('the menu closed', `document.querySelector('[data-context-menu]') === null`);

    await axesWindow('a tablet on its side', 1180, 820, 'touch');
    const landscape = await axesStanding();
    check(
      'a tablet on its side: large layout, finger targets, no overflow',
      (numberFieldOf(landscape, 'documentWidth') ?? 9999) <= 1181 &&
        (numberFieldOf(landscape, 'playHeight') ?? 0) >= 43 &&
        Math.round(numberFieldOf(landscape, 'headerWidth') ?? 0) === 220,
      `Play ${String(Math.round(numberFieldOf(landscape, 'playHeight') ?? 0))} pixels`,
    );
    await axesWindow('a large window under a finger', 1400, 900, 'touch');
    const largeTouch = await axesStanding();
    check(
      'a large window under a finger still gets the targets',
      (numberFieldOf(largeTouch, 'tabMinHeight') ?? 0) >= 43 &&
        (numberFieldOf(largeTouch, 'playHeight') ?? 0) >= 43,
      `tabs ${String(Math.round(numberFieldOf(largeTouch, 'tabMinHeight') ?? 0))} pixels`,
    );
    await axesWindow('a small window under a mouse', 390, 844, 'pointer');
    const smallPointer = await axesStanding();
    check(
      'a small window under a mouse: stacked, compact, no finger density',
      (numberFieldOf(smallPointer, 'documentWidth') ?? 9999) <= 391 &&
        (numberFieldOf(smallPointer, 'tabMinHeight') ?? 99) < 43 &&
        Math.round(numberFieldOf(smallPointer, 'headerWidth') ?? 0) === 28 &&
        fieldOf(smallPointer, 'coarse') === false,
      `tabs ${String(Math.round(numberFieldOf(smallPointer, 'tabMinHeight') ?? 0))}, ` +
        `header ${String(Math.round(numberFieldOf(smallPointer, 'headerWidth') ?? 0))} pixels`,
    );


    // Compact chrome (ADR 0040). The small window under a mouse
    // above first: compact by size, but its zoom buttons stand,
    // because a mouse has no pinch to fall back on.
    check(
      'a small window under a mouse keeps its zoom buttons and compacts snap',
      (await read(
        `document.querySelector('[aria-label="Zoom in"]') !== null && ` +
          `document.querySelector('[data-field="snap"]') !== null`,
      )) === true,
    );

    // The strip is the size's, not the finger's (ADR 0041): a mouse
    // in a narrow window reads the same two rows, at the compact
    // density its hand states.
    check(
      'a small window under a mouse: the track strip, compact chips',
      (await read(
        `document.querySelectorAll('[data-track-chip]').length === 8 && ` +
          `document.querySelector('[data-track-chip]').getBoundingClientRect().height < 43`,
      )) === true,
    );

    await axesWindow('a phone, compact', 390, 844, 'touch');
    const compact = await read(
      `(() => { const header = document.querySelector('header').getBoundingClientRect(); ` +
        `const timeline = document.querySelector('section[aria-label="Song timeline"]')` +
        `.getBoundingClientRect(); ` +
        `const bar = document.querySelector('[role="toolbar"]'); ` +
        `const logo = document.querySelector('header').firstElementChild.firstElementChild` +
        `.getBoundingClientRect(); ` +
        `return { headerHeight: header.height, timelineHeight: timeline.height, ` +
        `zoom: document.querySelector('[aria-label="Zoom in"]') !== null, ` +
        `bpm: document.querySelector('[data-action="bpm"]') !== null, ` +
        `snap: document.querySelector('[data-field="snap"]')?.dataset.value ?? '', ` +
        `logoLeft: logo.left, barLeft: bar.getBoundingClientRect().left, ` +
        `words: bar.innerText }; })()`,
    );
    // The timeline's floor moved with ADR 0045: the song bar's
    // title row, its taller blocks, and the timeline's own head
    // are the work's frame in Song, bought with timeline height -
    // 440 stood before them, 340 is the floor they leave.
    check(
      'a phone header is at most a quarter of the window, the timeline the rest',
      (numberFieldOf(compact, 'headerHeight') ?? 999) <= 211 &&
        (numberFieldOf(compact, 'timelineHeight') ?? 0) >= 340,
      `header ${String(Math.round(numberFieldOf(compact, 'headerHeight') ?? 0))} of 844, ` +
        `timeline ${String(Math.round(numberFieldOf(compact, 'timelineHeight') ?? 0))} pixels`,
    );
    // The header rows stand off the screen's edge at the shell's
    // inset (2026-12-26): at the quarter rem that stood before,
    // the square and the file tools read clipped against the
    // edge on a real phone. The mark and the bar below it share
    // the one left edge every row in the shell stands on.
    check(
      'the logo and the bar stand off the edge at the one shell inset',
      (numberFieldOf(compact, 'logoLeft') ?? 0) >= 8 &&
        numberFieldOf(compact, 'logoLeft') === numberFieldOf(compact, 'barLeft'),
      `logo ${String(Math.round(numberFieldOf(compact, 'logoLeft') ?? 0))} pixels in, ` +
        `bar ${String(Math.round(numberFieldOf(compact, 'barLeft') ?? 0))}`,
    );
    check(
      'no zoom buttons where pinch stands, tempo one readout, icons and readouts alone',
      fieldOf(compact, 'zoom') === false &&
        fieldOf(compact, 'bpm') === true &&
        ['SOUNDS', 'SECTIONS', 'Snap', 'Settings', 'Beat', 'Off'].every(
          (word) => !(stringFieldOf(compact, 'words') ?? '').includes(word),
        ),
      JSON.stringify(stringFieldOf(compact, 'words') ?? ''),
    );

    // The snap button opens its dialog at this size too (ADR
    // 0056): no tap cycles it, here or anywhere - one press, the
    // choices, one press more.
    await press('the snap button', '[data-field="snap"]');
    await waitFor('the snap choices', `document.querySelector('[data-snap-option="beat"]') !== null`);
    await press('snap beat, in the dialog', '[data-snap-option="beat"]');
    await waitFor(
      'snap beat, stated on the button',
      `document.querySelector('[data-field="snap"]').dataset.value === 'beat'`,
    );
    check('the snap dialog states a choice directly', true);
    await press('the snap button again', '[data-field="snap"]');
    await waitFor('the snap choices again', `document.querySelector('[data-snap-option="off"]') !== null`);
    await press('snap off, in the dialog', '[data-snap-option="off"]');
    await waitFor(
      'snap off, stated on the button',
      `document.querySelector('[data-field="snap"]').dataset.value === 'off'`,
    );
    check('snap off stands from the same dialog', true);

    // The tempo dialog: a slider draft that commits once on Done,
    // and one undo takes the whole change back.
    await press('the tempo readout', '[data-action="bpm"]');
    await waitFor('the tempo slider', `document.querySelector('[data-field="bpm-slider"]') !== null`);
    await read(
      `(() => { const e = document.querySelector('[data-field="bpm-slider"]'); ` +
        `const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; ` +
        `set.call(e, '151'); e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`,
    );
    await waitFor('the tempo draft', `document.querySelector('[data-tempo-draft="151"]') !== null`);
    check(
      'sliding states a draft, not yet the song',
      (await read(`document.querySelector('[data-action="bpm"]').dataset.value`)) !== '151',
    );
    await press('tempo Done', '[data-action="bpm-done"]');
    await waitFor(
      'the tempo stated',
      `document.querySelector('[data-action="bpm"]').dataset.value === '151'`,
    );
    await press('undo, after the tempo', '[data-action="undo"]');
    await waitUntil(
      'one undo taking the tempo back whole',
      async () =>
        (await read(`document.querySelector('[data-action="bpm"]').dataset.value`)) !== '151',
    );
    check('the tempo slider commits one command, undone whole', true);

    // The track strip (ADR 0041): the headers in two rows of four
    // above the timeline, a 28-pixel gutter where the 160-pixel
    // column stood, and the music the column's width wider - at
    // this window and zoom, 353 pixels and about 3.7 bars where
    // 221 and about 2.3 stood, all eight lanes still standing
    // whole. The lanes stand 38 pixels here since ADR 0045's
    // addendum - its song bar's rows spend the height the
    // 44-pixel lanes once had, and the overview is what the
    // strip was bought for. The bar is measured off the ruler's
    // own numbers, never stated here from the zoom the page
    // might not hold.
    const strip = await read(
      `(() => { const chips = [...document.querySelectorAll('[data-track-chip]')]; ` +
        `const boxes = chips.map((e) => e.getBoundingClientRect()); ` +
        `const tops = [...new Set(boxes.map((b) => Math.round(b.top)))]; ` +
        `const timeline = document.querySelector('section[aria-label="Song timeline"]'); ` +
        `const frame = timeline.getBoundingClientRect(); ` +
        `const gutter = document.querySelector('[data-track]').firstElementChild` +
        `.getBoundingClientRect(); ` +
        `const numbers = [...document.querySelector('[data-ruler]').querySelectorAll('span')] ` +
        `.map((e) => e.getBoundingClientRect().left); ` +
        `const rows = [...document.querySelectorAll('[data-track]')]; ` +
        `return { chips: chips.length, rowsOfChips: tops.length, ` +
        `perRow: tops.map((top) => boxes.filter((b) => Math.round(b.top) === top).length).join(','), ` +
        `chipMinHeight: Math.min(...boxes.map((b) => b.height)), ` +
        `gutterWidth: gutter.width, musicWidth: frame.right - gutter.right, ` +
        `barWidth: numbers[1] - numbers[0], ` +
        `lanesWhole: rows.filter((e) => e.getBoundingClientRect().bottom <= frame.bottom + 1).length, ` +
        `laneHeight: rows[0].getBoundingClientRect().height, ` +
        `column: document.querySelector('[data-track] [data-track-sound]') !== null }; })()`,
    );
    check(
      'the track headers stand in two rows of four, a gutter where the column was',
      numberFieldOf(strip, 'chips') === 8 &&
        numberFieldOf(strip, 'rowsOfChips') === 2 &&
        stringFieldOf(strip, 'perRow') === '4,4' &&
        (numberFieldOf(strip, 'chipMinHeight') ?? 0) >= 43 &&
        Math.round(numberFieldOf(strip, 'gutterWidth') ?? 0) === 28 &&
        fieldOf(strip, 'column') === false,
      `chips ${String(numberFieldOf(strip, 'chipMinHeight') ?? 0)} pixels tall, ` +
        `gutter ${String(Math.round(numberFieldOf(strip, 'gutterWidth') ?? 0))}`,
    );
    check(
      'the music keeps the column\'s width: about 3.7 bars, all eight lanes whole',
      (numberFieldOf(strip, 'musicWidth') ?? 0) >= 340 &&
        (numberFieldOf(strip, 'musicWidth') ?? 0) / (numberFieldOf(strip, 'barWidth') ?? 999) >= 3.5 &&
        numberFieldOf(strip, 'lanesWhole') === 8,
      `music ${String(Math.round(numberFieldOf(strip, 'musicWidth') ?? 0))} pixels, ` +
        `${((numberFieldOf(strip, 'musicWidth') ?? 0) / (numberFieldOf(strip, 'barWidth') ?? 1)).toFixed(2)} bars ` +
        `of ${String(Math.round(numberFieldOf(strip, 'barWidth') ?? 0))}, lanes ` +
        `${String(numberFieldOf(strip, 'laneHeight') ?? 0)} pixels`,
    );

    // The strip scrolls nothing, so its gate is what refuses a
    // swipe across a chip (ADR 0042): travelled, released, and the
    // click stated whole, no sheet stands.
    await read(
      `(() => { const e = document.querySelector('[data-track-chip="0"]'); ` +
        `const r = e.getBoundingClientRect(); const x = r.left + 10; const y = r.top + 10; ` +
        `const at = (type, px) => e.dispatchEvent(new PointerEvent(type, ` +
        `{ bubbles: true, pointerId: 51, pointerType: 'touch', isPrimary: true, ` +
        `button: 0, clientX: px, clientY: y })); ` +
        `at('pointerdown', x); at('pointermove', x + 60); at('pointerup', x + 60); ` +
        `e.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); return true; })()`,
    );
    check(
      'a swipe across a track chip opens no sheet',
      (await read(`document.querySelector('[data-bottom-sheet="track"]') === null`)) === true,
    );

    // A chip opens its track's sheet: mute whole, the chip stating
    // the letter and the word, then the same sound dialog the
    // header opens wide.
    await press('the first track chip', '[data-track-chip="0"]');
    await waitFor('the track sheet', `document.querySelector('[data-bottom-sheet="track"]') !== null`);
    await press('Mute, in the track sheet', '[data-track-mute="0"]');
    await waitFor(
      'the chip stating the mute',
      `document.querySelector('[data-track-chip="0"]').dataset.trackState === 'muted'`,
    );
    check(
      'mute in the sheet stands on the chip as a letter and a word',
      (await read(
        `(() => { const chip = document.querySelector('[data-track-chip="0"]'); ` +
          `return chip.innerText.includes('M') && ` +
          `chip.getAttribute('aria-label').includes(', muted.') && ` +
          `document.querySelector('[data-track-mute="0"]').getAttribute('aria-pressed') === 'true' && ` +
          `document.querySelector('[data-track-solo="0"]') !== null; })()`,
      )) === true,
      String(await read(`document.querySelector('[data-track-chip="0"]').getAttribute('aria-label')`)),
    );
    await press('Mute again, the track back on', '[data-track-mute="0"]');
    await waitFor(
      'the track on again',
      `document.querySelector('[data-track-chip="0"]').dataset.trackState === 'on'`,
    );
    await press('Choose sound, in the track sheet', '[data-bottom-sheet="track"] [data-track-sound="0"]');
    await waitFor(
      'the track sound dialog from the sheet',
      `document.querySelector('[data-track-sound-dialog="0"]') !== null && ` +
        `document.querySelector('[data-bottom-sheet="track"]') === null`,
    );
    check('the sheet hands over to the one sound dialog, never stacking', true);
    await press('Cancel, the sound unchanged', '[data-action="cancel-track-sound"]');
    await waitFor('the sound dialog closed', `document.querySelector('[data-track-sound-dialog]') === null`);

    // The instance exceptions as a full modal in a small window
    // (ADR 0040, addendum 2026-12-26): the half sheet squeezed
    // the timeline's head under its red rule on a real phone, so
    // the inspector takes the whole window here - a dialog, the
    // page behind it inert - and the grid and its dialogs work
    // inside it as they did in the sheet. Closing returns to the
    // map with the instance put down. The track and block sheets
    // keep the half form, above and below.
    await press('an instance, on a phone', '[data-instance]');
    await waitFor('the instance dialog', `document.querySelector('[data-screen-sheet="instance"]') !== null`);
    const instanceDialog = await read(
      `(() => { const sheet = document.querySelector('[data-screen-sheet="instance"]'); ` +
        `const box = sheet.getBoundingClientRect(); ` +
        `return { role: sheet.getAttribute('role'), modal: document.querySelector('[data-screen-overlay="instance"]') !== null, ` +
        `top: box.top, left: box.left, width: box.width, height: box.height, ` +
        `cells: sheet.querySelectorAll('[data-exception-cell]').length, ` +
        `halfSheet: document.querySelector('[data-bottom-sheet="instance"]') !== null }; })()`,
    );
    check(
      'instance settings are the whole small window, a modal dialog with its grid',
      stringFieldOf(instanceDialog, 'role') === 'dialog' &&
        fieldOf(instanceDialog, 'modal') === true &&
        (numberFieldOf(instanceDialog, 'top') ?? 9) === 0 &&
        (numberFieldOf(instanceDialog, 'left') ?? 9) === 0 &&
        (numberFieldOf(instanceDialog, 'width') ?? 0) === 390 &&
        (numberFieldOf(instanceDialog, 'height') ?? 0) === 844 &&
        (numberFieldOf(instanceDialog, 'cells') ?? 0) > 0 &&
        fieldOf(instanceDialog, 'halfSheet') === false,
      `dialog ${String(Math.round(numberFieldOf(instanceDialog, 'width') ?? 0))} by ` +
        `${String(Math.round(numberFieldOf(instanceDialog, 'height') ?? 0))} of 390 by 844, ` +
        `${String(numberFieldOf(instanceDialog, 'cells') ?? 0)} cells`,
    );
    // The grid works inside the modal: a cell opens its exception
    // dialog over the screen, and the part pick - the standing
    // state - closes it with the screen still standing.
    await press('a grid cell, in the dialog', '[data-screen-sheet="instance"] [data-exception-cell]');
    await waitFor('the exception dialog, over the screen', `document.querySelector('[data-exception-dialog]') !== null`);
    // The nested modal's layer settles a beat after it stands -
    // for about a frame's worth of milliseconds its own overlay
    // is the hit target over the picks (measured at about 55ms),
    // which no hand can catch but a scripted press can. The
    // precondition is the pick standing as the hit target, as the
    // split handle's focus was in its own fix.
    await waitFor(
      'the pick pressable',
      `(() => { const e = document.querySelector('[data-exception-pick="own"]'); ` +
        `if (e === null) return false; const r = e.getBoundingClientRect(); ` +
        `const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); ` +
        `return top !== null && (top === e || e.contains(top)); })()`,
    );
    await press('the part itself, in the exception dialog', '[data-exception-pick="own"]');
    await waitFor(
      'the exception dialog closed, the screen standing',
      `document.querySelector('[data-exception-dialog]') === null && ` +
        `document.querySelector('[data-screen-sheet="instance"]') !== null`,
    );
    check('the exception grid and its dialog work inside the modal', true);
    await press('the dialog close', '[data-action="sheet-close"]');
    await waitFor('the dialog put away', `document.querySelector('[data-screen-sheet]') === null`);
    check(
      'closing the dialog returns to the map, the instance put down',
      (await read(
        `document.querySelector('[data-instance-hint]') !== null && ` +
          `document.querySelector('[data-instance-inspector]') === null`,
      )) === true,
    );

    // A placed clip in a part, the same sheet.
    await press('the sections mode, compact', '[data-action="mode-sections"]');
    await waitFor('the parts, compact', `document.querySelector('[data-section-open]') !== null`);
    await press('a part, compact', '[data-section-open]');
    await waitFor('a part open, compact', `document.querySelector('[data-section-placement]') !== null`);
    check(
      'a part on a phone: no zoom buttons, snap one button',
      (await read(
        `document.querySelector('[aria-label="Zoom in"]') === null && ` +
          `document.querySelector('[data-compact-selection="Snap"]') !== null`,
      )) === true,
    );
    // The same strip in a part (ADR 0041), its press the track's
    // menu there - the blocks are the part's, the sound is Song's.
    const partStrip = await read(
      `(() => { const row = document.querySelector('[data-section-track]'); ` +
        `return { chips: document.querySelectorAll('[data-track-chip]').length, ` +
        `gutterWidth: row.firstElementChild.getBoundingClientRect().width }; })()`,
    );
    check(
      'a part on a phone: the track strip above, the gutter beside',
      numberFieldOf(partStrip, 'chips') === 8 &&
        Math.round(numberFieldOf(partStrip, 'gutterWidth') ?? 0) === 28,
      `gutter ${String(Math.round(numberFieldOf(partStrip, 'gutterWidth') ?? 0))} pixels, where 104 stood`,
    );
    await press('a track chip in the part', '[data-track-chip="0"]');
    await waitFor('the track menu in the part', `document.querySelector('[data-context-menu]') !== null`);
    check(
      'a chip in a part opens the track menu its header carried',
      true,
      String(await read(`document.querySelector('[data-context-menu]').dataset.contextMenu`)),
    );
    await keyPress('Escape', 'Escape');
    await waitFor('the track menu closed', `document.querySelector('[data-context-menu]') === null`);
    await press('a placed clip, compact', '[data-section-placement]');
    await waitFor('the block sheet', `document.querySelector('[data-bottom-sheet="block"]') !== null`);
    const blockSheet = await read(
      `(() => { const sheet = document.querySelector('[data-bottom-sheet="block"]')` +
        `.getBoundingClientRect(); return { sheetHeight: sheet.height, ` +
        `edit: document.querySelector('[data-action="section-block-edit"]') !== null }; })()`,
    );
    check(
      'a placed clip answers in a bottom sheet, its verbs whole',
      (numberFieldOf(blockSheet, 'sheetHeight') ?? 999) <= 844 * 0.54 &&
        fieldOf(blockSheet, 'edit') === true,
      `sheet ${String(Math.round(numberFieldOf(blockSheet, 'sheetHeight') ?? 0))} pixels`,
    );
    await press('the block sheet close', '[data-action="sheet-close"]');
    await waitFor('the block sheet put away', `document.querySelector('[data-bottom-sheet]') === null`);

    // A phone on its side (ADR 0040, addendum 2026-12-26): 844
    // wide and 390 tall, a window whose width is a tablet's and
    // whose height is nothing. The fixed rows alone exceeded
    // that height, the timeline frame - the column's one
    // flexible child - was sized to nothing under the shell's
    // clipped edge, and no scroll could reach it. The work
    // column scrolls as one column under this height and the
    // frame states a floor; the header, outside the column,
    // never scrolls away.
    await axesWindow('a phone, landscape', 844, 390, 'touch');
    const landscapePhone = await read(
      `(() => { const root = document.documentElement; ` +
        `const play = document.querySelector('[data-action="play"]').getBoundingClientRect(); ` +
        `const tabs = [...document.querySelectorAll('[role="tab"]')] ` +
        `.map((e) => e.getBoundingClientRect()); ` +
        `const inside = (b) => b.top >= 0 && b.left >= 0 && b.bottom <= 390 && b.right <= 844; ` +
        `const hit = (b) => { const e = document.elementFromPoint(b.left + b.width / 2, ` +
        `b.top + b.height / 2); return e !== null && e.closest('button') !== null; }; ` +
        `const timeline = document.querySelector('section[aria-label="Song timeline"]'); ` +
        `return { docWidth: root.scrollWidth, docHeight: root.scrollHeight, ` +
        `playInside: inside(play), playHit: hit(play), ` +
        `tabsInside: tabs.length === 4 && tabs.every(inside), tabHit: hit(tabs[0]), ` +
        `timelineHeight: timeline.getBoundingClientRect().height }; })()`,
    );
    check(
      'a phone on its side: the page itself never scrolls',
      (numberFieldOf(landscapePhone, 'docWidth') ?? 9999) <= 844 &&
        (numberFieldOf(landscapePhone, 'docHeight') ?? 9999) <= 390,
      `page ${String(numberFieldOf(landscapePhone, 'docWidth') ?? 0)} by ` +
        `${String(numberFieldOf(landscapePhone, 'docHeight') ?? 0)} in an 844 by 390 window`,
    );
    check(
      'the transport and the modes stand in the short window, under the finger',
      fieldOf(landscapePhone, 'playInside') === true &&
        fieldOf(landscapePhone, 'playHit') === true &&
        fieldOf(landscapePhone, 'tabsInside') === true &&
        fieldOf(landscapePhone, 'tabHit') === true,
    );
    await press('Play, in a short window', '[data-action="play"]');
    await waitFor(
      'playing, in a short window',
      `document.querySelector('[data-action="play"]').textContent.includes('Pause')`,
    );
    await press('Stop, in a short window', '[data-action="stop"]');
    await waitFor(
      'stopped, in a short window',
      `document.querySelector('[data-action="play"]').textContent.includes('Play')`,
    );
    check('Play answers in a short window and Stop stands it down', true);
    check(
      'the timeline keeps a usable height in a short window',
      (numberFieldOf(landscapePhone, 'timelineHeight') ?? 0) >= 120,
      `timeline ${String(Math.round(numberFieldOf(landscapePhone, 'timelineHeight') ?? 0))} of 390 pixels`,
    );
    // The column's scroll brings the frame into the window; the
    // frame's own scroll then brings its last lane into itself.
    await read(
      `(() => { const timeline = document.querySelector('section[aria-label="Song timeline"]'); ` +
        `timeline.scrollIntoView({ block: 'end', behavior: 'instant' }); ` +
        `timeline.scrollTop = timeline.scrollHeight; return true; })()`,
    );
    const lastLane = await read(
      `(() => { const timeline = document.querySelector('section[aria-label="Song timeline"]'); ` +
        `const frame = timeline.getBoundingClientRect(); ` +
        `const lane = document.querySelector('[data-track="7"]').getBoundingClientRect(); ` +
        `return { frameTop: frame.top, frameBottom: frame.bottom, ` +
        `laneTop: lane.top, laneBottom: lane.bottom }; })()`,
    );
    check(
      'the last lane, drums, scrolls into the timeline frame in a short window',
      (numberFieldOf(lastLane, 'laneTop') ?? -9) >= (numberFieldOf(lastLane, 'frameTop') ?? 0) - 1 &&
        (numberFieldOf(lastLane, 'laneBottom') ?? 9999) <=
          (numberFieldOf(lastLane, 'frameBottom') ?? 0) + 1 &&
        (numberFieldOf(lastLane, 'frameBottom') ?? 9999) <= 391,
      `lane ${String(Math.round(numberFieldOf(lastLane, 'laneTop') ?? 0))} to ` +
        `${String(Math.round(numberFieldOf(lastLane, 'laneBottom') ?? 0))} in a frame ` +
        `${String(Math.round(numberFieldOf(lastLane, 'frameTop') ?? 0))} to ` +
        String(Math.round(numberFieldOf(lastLane, 'frameBottom') ?? 0)),
    );

    // The desktop whole: the snap one button (ADR 0056), the
    // tempo one readout and its dialog there too (ADR 0055),
    // zoom buttons - and the modes as icons there too
    // (ADR 0051), their words in the accessible names alone.
    await axesWindow('a desktop, after the phone', 1440, 950, 'pointer');
    const desktop = await read(
      `(() => ({ snap: document.querySelector('[data-field="snap"]')?.dataset.value ?? '', ` +
        `compact: document.querySelector('[data-compact-selection]') !== null, ` +
        `stepper: document.querySelector('[data-stepper="transport-tempo"]') !== null, ` +
        `bpm: document.querySelector('[data-action="bpm"]') !== null, ` +
        `zoom: document.querySelector('[aria-label="Zoom in"]') !== null, ` +
        `strip: document.querySelector('[data-track-strip]') !== null, ` +
        `headerWidth: document.querySelector('[data-track]').firstElementChild` +
        `.getBoundingClientRect().width, ` +
        `laneHeight: document.querySelector('[data-track]').getBoundingClientRect().height, ` +
        `trackColor: getComputedStyle(document.querySelector('[data-track="0"]'))` +
        `.getPropertyValue('--track').trim(), ` +
        `headerPresses: document.querySelectorAll('[data-track] [data-track-sound]').length + ` +
        `document.querySelectorAll('[data-track] button[aria-label^="Mute"]').length + ` +
        `document.querySelectorAll('[data-track] button[aria-label^="Solo"]').length, ` +
        `words: document.querySelector('[role="toolbar"]').innerText, ` +
        `tabNames: [...document.querySelectorAll('[role="tab"]')].map((t) => t.getAttribute('aria-label')).join(',') }))()`,
    );
    check(
      'a wide pointer window: the desktop layout, the modes as icons',
      stringFieldOf(desktop, 'snap') === 'bar' &&
        fieldOf(desktop, 'compact') === false &&
        fieldOf(desktop, 'stepper') === false &&
        fieldOf(desktop, 'bpm') === true &&
        fieldOf(desktop, 'zoom') === true &&
        !(stringFieldOf(desktop, 'words') ?? '').includes('SOUNDS') &&
        stringFieldOf(desktop, 'tabNames') === 'Sounds,Clips,Sections,Song',
      JSON.stringify((stringFieldOf(desktop, 'words') ?? '').slice(0, 90)),
    );
    // No transport control is sliced by the bar (ADR 0055): the
    // loop and follow buttons, the ones that stand right of the
    // tempo, lie whole inside the bar's box at this size.
    const barBoxes = await read(
      `(() => { const bar = document.querySelector('[role="toolbar"]').getBoundingClientRect(); ` +
        `const whole = (selector) => { const box = document.querySelector(selector)` +
        `.getBoundingClientRect(); ` +
        `return box.left >= bar.left - 1 && box.right <= bar.right + 1 && ` +
        `box.top >= bar.top - 1 && box.bottom <= bar.bottom + 1; }; ` +
        `return { loop: whole('[data-action="loop"]'), follow: whole('[data-action="follow-playhead"]'), ` +
        `tempo: whole('[data-action="bpm"]') }; })()`,
    );
    check(
      'the loop, follow, and tempo stand whole inside the bar, none sliced',
      fieldOf(barBoxes, 'loop') === true &&
        fieldOf(barBoxes, 'follow') === true &&
        fieldOf(barBoxes, 'tempo') === true,
    );
    // The readout's own arrows step the tempo, committed at once
    // (ADR 0055): the keyboard route the stepper's keys stated,
    // kept on the one button the tempo now is.
    await read(`document.querySelector('[data-action="bpm"]').focus(); true`);
    const tempoBeforeArrows = Number(
      await read(`document.querySelector('[data-action="bpm"]').dataset.value`),
    );
    await keyPress('ArrowUp', 'ArrowUp');
    await waitUntil(
      'the tempo stepped up by the readout arrow',
      async () =>
        Number(await read(`document.querySelector('[data-action="bpm"]').dataset.value`)) ===
        tempoBeforeArrows + 1,
    );
    await keyPress('ArrowDown', 'ArrowDown');
    await waitUntil(
      'the tempo stepped back down by the readout arrow',
      async () =>
        Number(await read(`document.querySelector('[data-action="bpm"]').dataset.value`)) ===
        tempoBeforeArrows,
    );
    check('the readout arrows step the tempo one beat, committed at once', true);
    check(
      'the wide column stands whole: no strip, 220 pixels, sound and mute and solo in it',
      fieldOf(desktop, 'strip') === false &&
        Math.round(numberFieldOf(desktop, 'headerWidth') ?? 0) === 220 &&
        Math.round(numberFieldOf(desktop, 'laneHeight') ?? 0) === 48 &&
        numberFieldOf(desktop, 'headerPresses') === 24 &&
        stringFieldOf(desktop, 'trackColor') === '#e69f00',
      `header ${String(Math.round(numberFieldOf(desktop, 'headerWidth') ?? 0))}, ` +
        `lanes ${String(Math.round(numberFieldOf(desktop, 'laneHeight') ?? 0))}, ` +
        `presses ${String(numberFieldOf(desktop, 'headerPresses') ?? 0)}, ` +
        `track one ${stringFieldOf(desktop, 'trackColor') ?? ''}`,
    );

    // The AI composition entrance (ADR 0047), last in the run
    // because it replaces the song everything before it stood on:
    // a refused paste states its errors in the dialog, in the
    // author's own names, and leaves the standing song alone; a
    // valid paste opens after the confirmation Open asks - stated
    // above as this run's one expected native dialog, and answered
    // - and replaces the autosave with the song, as Open does.
    const pastedSong = JSON.stringify({
      clips: { melody: { bars: 1, notes: 'C5 4n E5 G5 E5' } },
      format: 'kvadrat',
      sections: [{ bars: 4, clips: { lead: 'melody' }, name: 'main' }],
      tempo: 120,
      title: 'Pasted Square',
      tracks: [{ id: 'lead', preset: 'square-lead', role: 'lead' }],
      formatVersion: '0.2',
    });
    const pastedRefused = pastedSong.replace('square-lead', 'squar-lead');
    await pressPoint(
      'the File menu',
      `(() => { const e = [...document.querySelectorAll('[role="menubar"] button')] ` +
        `.find((b) => b.textContent.trim() === 'File'); ` +
        `const b = e.getBoundingClientRect(); ` +
        `return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`,
    );
    await waitFor(
      'the File menu to open',
      `[...document.querySelectorAll('[role="menuitem"]')].some((e) => e.textContent.trim() === 'Paste JSON...')`,
    );
    await pressPoint(
      'Paste JSON, in the File menu',
      `(() => { const e = [...document.querySelectorAll('[role="menuitem"]')] ` +
        `.find((b) => b.textContent.trim() === 'Paste JSON...'); ` +
        `const b = e.getBoundingClientRect(); ` +
        `return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`,
    );
    await waitFor('the paste dialog', `document.querySelector('[data-paste-dialog]') !== null`);
    await read(`document.querySelector('[data-field="paste-json-text"]').focus(); true`);
    await page('Input.insertText', { text: pastedRefused });
    await press('Open song, over a refused paste', '[data-action="paste-open"]');
    await waitFor(
      'the refusal in the paste dialog',
      `document.querySelector('[data-paste-refusal]') !== null`,
    );
    check(
      'a refused paste states its errors where the text stands, and the song is untouched',
      (await read(
        `document.querySelector('[data-paste-refusal]').textContent.includes('tracks[0] ("lead").preset')`,
      )) === true &&
        (await read(
          `document.querySelector('[data-song-title]').textContent.includes('Pasted Square')`,
        )) === false,
    );
    await read(`document.querySelector('[data-field="paste-json-text"]').focus(); true`);
    await keyPress('a', 'KeyA', 2);
    await page('Input.insertText', { text: pastedSong });
    expectedDialog = 'accept';
    await press('Open song, over a valid paste', '[data-action="paste-open"]');
    const pastedStands =
      `document.querySelector('[data-song-title]') !== null && ` +
      `document.querySelector('[data-song-title]').textContent.includes('Song - Pasted Square')`;
    await waitFor(
      'the pasted song to stand',
      `${pastedStands} && document.querySelector('[data-paste-dialog]') === null`,
    );
    check('a valid paste opens its song and closes the dialog', true);
    await page('Page.navigate', { url: `${origin}/` });
    await waitFor('the pasted song to be restored', pastedStands);
    check('the paste replaced the autosave: a reload restores the pasted song', true);

    check(
      'no console, exception, log, or dialog error in the whole run',
      pageErrors.length === 0,
      pageErrors.join(' | '),
    );
  } catch (failure) {
    if (capturePage !== undefined && !isSetupFailure(failure)) {
      // The page as it stood, where the protocol still answers. A fresh
      // mkdtemp directory (0700, unpredictable name) and an exclusive
      // 0600 create, never a predictable path in the shared temp dir:
      // a fixed name there could be pre-planted as a symlink. The
      // directory is left standing on purpose, so the shot can be read
      // after the run; the printed path is the only handle to it.
      const captured = await capturePage().catch(() => undefined);
      if (captured !== undefined) {
        const directory = await mkdtemp(join(tmpdir(), 'kvadrat-smoke-failure-')).catch(
          () => undefined,
        );
        if (directory !== undefined) {
          const shot = join(directory, 'page.png');
          const written = await writeFile(shot, Buffer.from(captured, 'base64'), {
            flag: 'wx',
            mode: 0o600,
          }).then(
            () => true,
            () => false,
          );
          if (written) say(`  the page as it stood: ${shot}`);
        }
      }
    }
    throw failure;
  } finally {
    socket?.close();
    browser.kill('SIGTERM');
    await new Promise<void>((done) => {
      const timer = setTimeout(() => {
        browser.kill('SIGKILL');
        done();
      }, 5_000);
      browser.once('exit', () => {
        clearTimeout(timer);
        done();
      });
      if (browser.exitCode !== null) {
        clearTimeout(timer);
        done();
      }
    });
    server.close();
    await rm(profile, { recursive: true, force: true }).catch(() => undefined);
  }
};

const started = Date.now();
try {
  await run();
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  if (failures.length === 0) {
    say(`Browser smoke passed: ${String(checks)} checks in ${seconds} seconds.`);
  } else {
    process.stderr.write(
      `Browser smoke failed (${String(failures.length)} of ${String(checks)} checks, ${seconds} seconds):\n${failures.map((failure) => `  - ${failure}`).join('\n')}\n`,
    );
    process.exitCode = 1;
  }
} catch (failure) {
  if (isSetupFailure(failure)) {
    process.stderr.write(`Browser smoke could not start: ${failure.message}\n`);
    process.exitCode = 2;
  } else {
    process.stderr.write(
      `Browser smoke failed: ${failure instanceof Error ? failure.message : String(failure)}\n`,
    );
    process.exitCode = 1;
  }
}
