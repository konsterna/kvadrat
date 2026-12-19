import { readFileSync } from 'node:fs';

import { parseTick } from '@kvadrat/domain/primitives';
import { createEmptyProject, createProject } from '@kvadrat/domain/project';
import { decodeBinaryProject } from '@kvadrat/project-format/binary-decode';
import { encodeBinaryProject } from '@kvadrat/project-format/binary-encode';
import type { FactoryPresetCatalog } from '@kvadrat/project-format/factory-catalog';
import { createFactoryPresetCatalog } from '@kvadrat/project-format/factory-catalog';
import { parseJsonSongBytes } from '@kvadrat/project-format/json-song';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import { describe, expect, it } from 'vitest';

import type { CliEnvironment } from '../src/cli.js';
import { parseCliRequest, runCli, SHIPPED_FACTORY_CATALOG } from '../src/cli.js';

/** The value of a result a test states must succeed, or a loud failure. */
const rightOf = <Left, Right>(result: Either<Left, Right>): Right => {
  if (E.isLeft(result)) {
    throw new Error(`Expected success, got ${JSON.stringify(result.left)}`);
  }
  return result.right;
};

/** Text as the bytes a file port carries. */
const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text);

/** Bytes a test wrote as text, read back. */
const textOf = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);

/** The hand-written song fixture: custom presets only, beside the shipped factory catalog. */
const HAND_WRITTEN = readFileSync(new URL('../fixtures/hand-written.json', import.meta.url));

/** A repository example that names a factory preset. */
const FACTORY_EXAMPLE = readFileSync(
  new URL('../../project-format/fixtures/json/valid/minimal.json', import.meta.url),
);

/** Every valid repository JSON example, by file name: all name factory presets. */
const REPOSITORY_EXAMPLES: Readonly<Record<string, Uint8Array>> = Object.fromEntries(
  ['minimal.json', 'neon-commute.json', 'odd-meter.json'].map((name) => [
    name,
    readFileSync(new URL(`../../project-format/fixtures/json/valid/${name}`, import.meta.url)),
  ]),
);

/** One invocation's result, as a person at a terminal meets it. */
type Invocation = { readonly code: number; readonly out: string; readonly err: string };

/** An in-memory world: files by path, paths whose write fails, and a catalog. */
type World = {
  readonly files: Map<string, Uint8Array>;
  readonly run: (args: readonly string[]) => Invocation;
};

/**
 * A CLI wired to memory. Path identity here is the plain one a test can
 * state: a leading `./` is the same file. The process shell judges
 * identity by resolved path and inode instead, which no in-memory port
 * can state; what these tests own is that the core asks and refuses.
 */
const worldOf = (
  initial: Readonly<Record<string, Uint8Array>>,
  options: {
    readonly catalog?: FactoryPresetCatalog;
    readonly unwritable?: readonly string[];
  } = {},
): World => {
  const files = new Map(Object.entries(initial));
  /** One spelling per in-memory file. */
  const normalize = (path: string): string => (path.startsWith('./') ? path.slice(2) : path);
  /** The ports of one invocation, over the shared files. */
  const environment = (out: string[], err: string[]): CliEnvironment => ({
    catalog: options.catalog ?? SHIPPED_FACTORY_CATALOG,
    files: {
      read: (path) => {
        const found = files.get(normalize(path));
        return found === undefined
          ? E.left({ kind: 'io-error', operation: 'read', path, reason: 'no such file' })
          : E.right(found);
      },
      write: (path, bytes) => {
        if ((options.unwritable ?? []).includes(normalize(path))) {
          return E.left({ kind: 'io-error', operation: 'write', path, reason: 'permission denied' });
        }
        files.set(normalize(path), bytes);
        return E.right('written');
      },
      sameFile: (first, second) =>
        normalize(first) === normalize(second) ? 'same-file' : 'different-files',
    },
    output: { writeOut: (text) => out.push(text), writeErr: (text) => err.push(text) },
  });
  return {
    files,
    run: (args) => {
      const out: string[] = [];
      const err: string[] = [];
      const code = runCli(args, environment(out, err));
      return { code, out: out.join(''), err: err.join('') };
    },
  };
};

/** The hand-written song as a binary project, made by the pure formats alone. */
const handWrittenBinary = (): Uint8Array =>
  rightOf(encodeBinaryProject(rightOf(parseJsonSongBytes(SHIPPED_FACTORY_CATALOG, HAND_WRITTEN))));

/**
 * A binary project JSON cannot say: one placement nudged 100 ticks off
 * the bar line, the piano-roll edit of `docs/json-format.md` section 11.
 */
const nudgedBinary = (): Uint8Array => {
  const project = rightOf(parseJsonSongBytes(SHIPPED_FACTORY_CATALOG, HAND_WRITTEN));
  const first = project.placements[0];
  if (first === undefined) {
    throw new Error('The fixture states placements');
  }
  const nudged = rightOf(
    createProject({
      ...project,
      placements: [{ ...first, start: rightOf(parseTick(100)) }],
    }),
  );
  return rightOf(encodeBinaryProject(nudged));
};

describe('help and version', () => {
  it('prints usage, the flags, and the exit codes for --help, -h, and no arguments', () => {
    const world = worldOf({});
    ([['--help'], ['-h'], []] as const).forEach((args) => {
      const result = world.run(args);
      expect(result.code).toBe(0);
      expect(result.err).toBe('');
      expect(result.out).toContain('kvadrat validate <input>');
      expect(result.out).toContain('kvadrat json-to-binary <input.json> <output.kvadrat>');
      expect(result.out).toContain('--lossy');
      expect(result.out).toContain('Exit codes');
      expect(result.out).toContain('custom presets');
    });
  });

  it('prints usage for a command asked for help alone', () => {
    const result = worldOf({}).run(['binary-to-json', '--help']);
    expect(result.code).toBe(0);
    expect(result.out).toContain('--lossy');
  });

  it('prints the version for --version and -v', () => {
    const world = worldOf({});
    ['--version', '-v'].forEach((flag) => {
      const result = world.run([flag]);
      expect(result.code).toBe(0);
      expect(result.out.trim()).toMatch(/^kvadrat \d+\.\d+\.\d+$/);
    });
  });
});

describe('usage errors are exit 2, on stderr, with the usage', () => {
  it.each([
    [['explode'], 'unknown command "explode"'],
    [['validate'], 'validate takes exactly'],
    [['validate', 'a.json', 'b.json'], 'validate takes exactly'],
    [['json-to-binary', 'a.json'], 'json-to-binary takes exactly'],
    [['binary-to-json', 'a.kvadrat', 'b.json', 'c.json'], 'binary-to-json takes exactly'],
    [['validate', '--lossy', 'a.json'], 'unknown option "--lossy" for validate'],
    [['json-to-binary', '--lossy', 'a.json', 'b.kvadrat'], 'unknown option "--lossy"'],
    [['binary-to-json', '--force', 'a.kvadrat', 'b.json'], 'unknown option "--force"'],
    [['binary-to-json', '--lossy', '--lossy', 'a.kvadrat', 'b.json'], '"--lossy" is stated twice'],
    [['--help', 'validate'], '--help takes no other arguments'],
    [['--version', 'extra'], '--version takes no other arguments'],
  ])('%j', (args, message) => {
    const result = worldOf({}).run(args);
    expect(result.code).toBe(2);
    expect(result.out).toBe('');
    expect(result.err).toContain(message);
    expect(result.err).toContain('Usage:');
  });

  it('parses arguments as data: -- ends options, and --lossy may stand anywhere', () => {
    expect(rightOf(parseCliRequest(['validate', '--', '--lossy']))).toEqual({
      kind: 'validate',
      input: '--lossy',
    });
    expect(rightOf(parseCliRequest(['binary-to-json', 'a.kvadrat', 'b.json', '--lossy']))).toEqual(
      { kind: 'binary-to-json', input: 'a.kvadrat', output: 'b.json', mode: 'lossy' },
    );
    expect(rightOf(parseCliRequest(['binary-to-json', 'a.kvadrat', 'b.json']))).toEqual({
      kind: 'binary-to-json',
      input: 'a.kvadrat',
      output: 'b.json',
      mode: 'exact',
    });
    expect(E.isLeft(parseCliRequest(['explode']))).toBe(true);
  });
});

describe('validate', () => {
  it('accepts the hand-written JSON song and says so on stdout', () => {
    const result = worldOf({ 'song.json': HAND_WRITTEN }).run(['validate', 'song.json']);
    expect(result).toEqual({ code: 0, out: 'song.json: valid\n', err: '' });
  });

  it('judges a .kvadrat file by its magic, not its name', () => {
    const world = worldOf({ 'song.json': handWrittenBinary() });
    expect(world.run(['validate', 'song.json']).code).toBe(0);
  });

  it('reports every JSON error in the format renderer words, exit 1', () => {
    const broken = textOf(HAND_WRITTEN).replace('"lead": "melody"', '"lead": "melodi"');
    const result = worldOf({ 'song.json': bytesOf(broken) }).run(['validate', 'song.json']);
    expect(result.code).toBe(1);
    expect(result.out).toBe('');
    expect(result.err).toContain('song.json: invalid\n');
    expect(result.err).toContain('unknown clip "melodi"');
    expect(result.err).toContain('[semantic]');
  });

  it('refuses malformed JSON at the syntax layer', () => {
    const result = worldOf({ 'song.json': bytesOf('{') }).run(['validate', 'song.json']);
    expect(result.code).toBe(1);
    expect(result.err).toContain('[syntax]');
  });

  it('refuses a corrupt binary by name', () => {
    const bytes = Uint8Array.from(handWrittenBinary());
    bytes[bytes.length - 20] = (bytes[bytes.length - 20] ?? 0) ^ 0xff;
    const result = worldOf({ 'song.kvadrat': bytes }).run(['validate', 'song.kvadrat']);
    expect(result.code).toBe(1);
    expect(result.err).toContain('song.kvadrat:');
    expect(result.err).toMatch(/corrupt|CRC/);
  });

  it('ships the 64 factory presets, and every repository example validates', () => {
    expect(SHIPPED_FACTORY_CATALOG.presets).toHaveLength(64);
    const names = SHIPPED_FACTORY_CATALOG.presets.map((preset) => preset.name);
    expect(names).toEqual(
      expect.arrayContaining(['square-lead', 'pulse-arp', 'soft-pad', 'triangle-bass']),
    );
    const world = worldOf(REPOSITORY_EXAMPLES);
    Object.keys(REPOSITORY_EXAMPLES).forEach((name) => {
      expect(world.run(['validate', name]), name).toEqual({
        code: 0,
        out: `${name}: valid\n`,
        err: '',
      });
    });
  });

  it('refuses a preset name that is neither factory nor custom, by name', () => {
    const unknown = textOf(FACTORY_EXAMPLE).replace('square-lead', 'no-such-lead');
    const result = worldOf({ 'minimal.json': bytesOf(unknown) }).run(['validate', 'minimal.json']);
    expect(result.code).toBe(1);
    expect(result.err).toContain('unknown preset "no-such-lead"');
  });

  it('takes its catalog from the shell: an injected empty catalog refuses a factory name', () => {
    const catalog = rightOf(createFactoryPresetCatalog([]));
    const result = worldOf({ 'minimal.json': FACTORY_EXAMPLE }, { catalog }).run([
      'validate',
      'minimal.json',
    ]);
    expect(result.code).toBe(1);
    expect(result.err).toContain('unknown preset "square-lead"');
  });

  it('a missing file is exit 2, not an invalid song', () => {
    const result = worldOf({}).run(['validate', 'gone.json']);
    expect(result.code).toBe(2);
    expect(result.err).toBe('kvadrat: cannot read "gone.json": no such file\n');
  });
});

describe('json-to-binary and binary-to-json', () => {
  it('round-trips the hand-written song: validates, converts, loads back identically, and the text is stable', () => {
    const world = worldOf({ 'song.json': HAND_WRITTEN });
    expect(world.run(['validate', 'song.json']).code).toBe(0);
    const converted = world.run(['json-to-binary', 'song.json', 'song.kvadrat']);
    expect(converted).toEqual({ code: 0, out: 'song.kvadrat: written\n', err: '' });
    expect(world.run(['validate', 'song.kvadrat']).code).toBe(0);
    expect(world.run(['binary-to-json', 'song.kvadrat', 'back.json']).code).toBe(0);
    expect(world.run(['validate', 'back.json']).code).toBe(0);
    expect(world.run(['json-to-binary', 'back.json', 'back.kvadrat']).code).toBe(0);
    expect(world.run(['binary-to-json', 'back.kvadrat', 'again.json']).code).toBe(0);

    const first = world.files.get('song.kvadrat');
    const second = world.files.get('back.kvadrat');
    if (first === undefined || second === undefined) {
      throw new Error('Both conversions wrote a file');
    }
    expect(rightOf(decodeBinaryProject(second))).toEqual(rightOf(decodeBinaryProject(first)));
    expect(world.files.get('again.json')).toEqual(world.files.get('back.json'));
    expect(textOf(world.files.get('back.json') ?? bytesOf(''))).toContain('"my-lead"');
  });

  it('writes no file for an invalid song, and leaves an earlier output untouched', () => {
    const earlier = bytesOf('earlier');
    const world = worldOf({ 'song.json': bytesOf('{'), 'song.kvadrat': earlier });
    const result = world.run(['json-to-binary', 'song.json', 'song.kvadrat']);
    expect(result.code).toBe(1);
    expect(result.err).toContain('no file was written');
    expect(world.files.get('song.kvadrat')).toBe(earlier);
    const fresh = worldOf({ 'song.json': bytesOf('{') });
    expect(fresh.run(['json-to-binary', 'song.json', 'song.kvadrat']).code).toBe(1);
    expect(fresh.files.has('song.kvadrat')).toBe(false);
  });

  it('judges each command by its stated format, whatever the name says', () => {
    const world = worldOf({ 'song.json': HAND_WRITTEN, 'song.kvadrat': handWrittenBinary() });
    const notBinary = world.run(['binary-to-json', 'song.json', 'out.json']);
    expect(notBinary.code).toBe(1);
    expect(notBinary.err).toContain('not a Kvadrat project file');
    expect(world.files.has('out.json')).toBe(false);
    expect(world.run(['json-to-binary', 'song.kvadrat', 'out.kvadrat']).code).toBe(1);
    expect(world.files.has('out.kvadrat')).toBe(false);
  });

  it('refuses an unrepresentable project by default, lists why, and writes nothing', () => {
    const earlier = bytesOf('earlier');
    const world = worldOf({ 'song.kvadrat': nudgedBinary(), 'song.json': earlier });
    const result = world.run(['binary-to-json', 'song.kvadrat', 'song.json']);
    expect(result.code).toBe(1);
    expect(result.out).toBe('');
    expect(result.err).toContain('not representable in JSON; no file was written');
    expect(result.err).toContain('--lossy');
    expect(result.err).toContain('not in whole bars');
    expect(world.files.get('song.json')).toBe(earlier);
  });

  it('loses only on --lossy, reports every change on stderr, and the file validates', () => {
    const world = worldOf({ 'song.kvadrat': nudgedBinary() });
    const result = world.run(['binary-to-json', '--lossy', 'song.kvadrat', 'song.json']);
    expect(result.code).toBe(0);
    expect(result.out).toBe('song.json: written\n');
    expect(result.err).toContain('lossy export made 1 change');
    expect(result.err).toContain('quantized from start 100');
    expect(world.run(['validate', 'song.json']).code).toBe(0);
  });

  it('a lossy export of a representable project says it changed nothing', () => {
    const world = worldOf({ 'song.kvadrat': handWrittenBinary() });
    const result = world.run(['binary-to-json', '--lossy', 'song.kvadrat', 'song.json']);
    expect(result.code).toBe(0);
    expect(result.err).toContain('made no changes');
  });

  it('still refuses what loss cannot repair: an empty project has no clips', () => {
    const empty = rightOf(encodeBinaryProject(rightOf(createEmptyProject('Empty'))));
    const world = worldOf({ 'empty.kvadrat': empty });
    const result = world.run(['binary-to-json', '--lossy', 'empty.kvadrat', 'empty.json']);
    expect(result.code).toBe(1);
    expect(result.err).toContain('even with loss');
    expect(result.err).toContain('no clips');
    expect(world.files.has('empty.json')).toBe(false);
  });

  it('refuses to overwrite its own input, by either spelling, before reading it', () => {
    const world = worldOf({ 'song.json': HAND_WRITTEN });
    ['song.json', './song.json'].forEach((output) => {
      const result = world.run(['json-to-binary', 'song.json', output]);
      expect(result.code).toBe(2);
      expect(result.err).toContain('the same file');
    });
    expect(world.files.get('song.json')).toBe(HAND_WRITTEN);
  });

  it('a failed write is exit 2 and leaves no partial file', () => {
    const world = worldOf(
      { 'song.json': HAND_WRITTEN },
      { unwritable: ['song.kvadrat'] },
    );
    const result = world.run(['json-to-binary', 'song.json', 'song.kvadrat']);
    expect(result.code).toBe(2);
    expect(result.err).toBe('kvadrat: cannot write "song.kvadrat": permission denied\n');
    expect(world.files.has('song.kvadrat')).toBe(false);
  });

  it('overwrites an earlier output whole on success', () => {
    const world = worldOf({ 'song.json': HAND_WRITTEN, 'song.kvadrat': bytesOf('earlier') });
    expect(world.run(['json-to-binary', 'song.json', 'song.kvadrat']).code).toBe(0);
    expect(world.run(['validate', 'song.kvadrat']).code).toBe(0);
  });
});
