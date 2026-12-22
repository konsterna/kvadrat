import { readFileSync } from 'node:fs';

import { ACOUSTIC_KIT_ASSETS } from '@kvadrat/audio-core/acoustic-kit';
import { parseSampleRate } from '@kvadrat/audio-core/dsp-options';
import { decodeWavPcm16, encodeWavPcm16 } from '@kvadrat/audio-core/wav';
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

import type { CliEnvironment } from '../src/cli.ts';
import { CLI_VERSION, parseCliRequest, runCli, SHIPPED_FACTORY_CATALOG } from '../src/cli.ts';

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
    readonly acousticKitDirectory?: string;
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
    acousticKitDirectory: options.acousticKitDirectory ?? 'assets/acoustic-kit',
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
  if (first === undefined || first.start < 0) {
    throw new Error('The fixture states placements');
  }
  const nudged = rightOf(
    createProject({
      ...project,
      sectionDefinitions: project.sectionDefinitions.map((section, index) => ({
        ...section,
        placements:
          index === 0 && section.placements[0] !== undefined
            ? [{ ...section.placements[0], start: rightOf(parseTick(100)) }]
            : [],
      })),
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
      expect(result.out).toBe(`kvadrat ${CLI_VERSION}\n`);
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

/**
 * A two-bar song that sounds its drums, small enough to render in a
 * test: four seconds at 120 BPM, plus the render's two-second tail.
 * The kit is stated, so a test can state the other one by name.
 */
const RENDER_SONG = `{
  "format": "kvadrat",
  "formatVersion": "0.2",
  "title": "Render Test",
  "tempo": 120,
  "drumKit": "acoustic",
  "tracks": [
    { "id": "lead", "preset": "square-lead", "role": "lead" },
    { "id": "drums", "role": "drums" }
  ],
  "clips": {
    "melody": { "bars": 1, "notes": "C5 4n E5 G5 E5" },
    "drums-a": {
      "bars": 1,
      "steps": {
        "kick": "x.....x.x.....x.",
        "snare": "....x.......x...",
        "hat": "x.x.x.x.x.x.x.x>",
        "crash": "x..............."
      }
    }
  },
  "sections": [
    { "name": "main", "bars": 2, "clips": { "lead": "melody", "drums": "drums-a" } }
  ]
}`;

/**
 * One synthetic kit sample at a stated rate: a short decaying burst,
 * stereo. The suite never reads the bundled binaries, so it is green
 * in a checkout they have not landed in, and what they sound like is
 * an audition rather than a test.
 */
const syntheticSample = (hertz: number): Uint8Array =>
  rightOf(
    encodeWavPcm16({
      sampleRate: rightOf(parseSampleRate(hertz)),
      left: Float32Array.from({ length: 4800 }, (_, index) =>
        (index % 2 === 0 ? 1 : -1) * 0.7 * Math.exp(-index / 600),
      ),
      right: Float32Array.from({ length: 4800 }, (_, index) =>
        (index % 2 === 0 ? 1 : -1) * 0.35 * Math.exp(-index / 600),
      ),
    }),
  );

/** All twelve synthetic assets where the in-memory shell states they stand. */
const syntheticAssets = (): Readonly<Record<string, Uint8Array>> =>
  Object.fromEntries(
    ACOUSTIC_KIT_ASSETS.map((asset) => [
      `assets/acoustic-kit/${asset.fileName}`,
      syntheticSample(48000),
    ]),
  );

/** The largest absolute sample of a written WAV, decoded by the pure core. */
const wavPeak = (bytes: Uint8Array): number => {
  const decoded = rightOf(decodeWavPcm16(bytes));
  if (decoded.channels.kind !== 'stereo') {
    throw new Error('A render is stereo');
  }
  return decoded.channels.left.reduce(
    (largest, sample) => Math.max(largest, Math.abs(sample)),
    0,
  );
};

describe('render', () => {
  it('renders an electronic JSON song to 48 kHz WAV, reading no assets at all', () => {
    const electronic = RENDER_SONG.replace('"acoustic"', '"electronic"');
    const world = worldOf({ 'song.json': bytesOf(electronic) });
    const result = world.run(['render', 'song.json', 'song.wav']);
    expect(result).toEqual({ code: 0, out: 'song.wav: written\n', err: '' });
    const wav = world.files.get('song.wav');
    if (wav === undefined) {
      throw new Error('The WAV stands');
    }
    // Two bars of 4/4 at 120 BPM are four seconds; the default tail
    // is two more. Six seconds at 48000, four bytes a stereo frame,
    // and the canonical 44-byte header.
    expect(wav.length).toBe(44 + 6 * 48000 * 4);
    expect(rightOf(decodeWavPcm16(wav)).sampleRate).toBe(48000);
    expect(wavPeak(wav)).toBeGreaterThan(0.05);
    expect(wavPeak(wav)).toBeLessThanOrEqual(1);
  });

  it('renders an acoustic song from the supplied assets, and it is not the electronic file', () => {
    const world = worldOf({ 'song.json': bytesOf(RENDER_SONG), ...syntheticAssets() });
    expect(world.run(['render', 'song.json', 'acoustic.wav']).code).toBe(0);
    const electronic = worldOf({
      'song.json': bytesOf(RENDER_SONG.replace('"acoustic"', '"electronic"')),
    });
    expect(electronic.run(['render', 'song.json', 'electronic.wav']).code).toBe(0);
    const acoustic = world.files.get('acoustic.wav');
    const synthesized = electronic.files.get('electronic.wav');
    if (acoustic === undefined || synthesized === undefined) {
      throw new Error('Both WAVs stand');
    }
    expect(acoustic.length).toBe(synthesized.length);
    // Byte by byte, not a deep equality over two million-element arrays:
    // that comparison alone could time the test out under coverage.
    expect(acoustic.some((byte, index) => byte !== synthesized[index])).toBe(true);
    expect(wavPeak(acoustic)).toBeGreaterThan(0.05);
  });

  it('judges the input by content: a binary project renders whatever it is called', () => {
    const binary = rightOf(
      encodeBinaryProject(rightOf(parseJsonSongBytes(SHIPPED_FACTORY_CATALOG, bytesOf(RENDER_SONG)))),
    );
    const world = worldOf({ 'song.json': binary, ...syntheticAssets() });
    expect(world.run(['render', 'song.json', 'song.wav']).code).toBe(0);
    expect(world.files.get('song.wav')?.length).toBe(44 + 6 * 48000 * 4);
  });

  it('needs no assets for an acoustic project whose drums never sound', () => {
    const empty = rightOf(encodeBinaryProject(rightOf(createEmptyProject('Empty'))));
    const world = worldOf({ 'empty.kvadrat': empty });
    expect(world.run(['render', 'empty.kvadrat', 'empty.wav']).code).toBe(0);
    const wav = world.files.get('empty.wav');
    if (wav === undefined) {
      throw new Error('The WAV stands');
    }
    expect(wavPeak(wav)).toBe(0);
  });

  it('names every missing asset at once, exit 2, and writes no file', () => {
    const earlier = bytesOf('earlier');
    const world = worldOf({ 'song.json': bytesOf(RENDER_SONG), 'song.wav': earlier });
    const result = world.run(['render', 'song.json', 'song.wav']);
    expect(result.code).toBe(2);
    expect(result.out).toBe('');
    expect(result.err).toContain('acoustic kit');
    ACOUSTIC_KIT_ASSETS.forEach((asset) => {
      expect(result.err, asset.fileName).toContain(asset.fileName);
    });
    expect(result.err).toContain('no file was written');
    expect(world.files.get('song.wav')).toBe(earlier);
  });

  it('refuses a broken asset by name and reason, exit 2, no file', () => {
    const world = worldOf({
      'song.json': bytesOf(RENDER_SONG),
      ...syntheticAssets(),
      'assets/acoustic-kit/kick.wav': syntheticSample(44100),
      'assets/acoustic-kit/ride.wav': bytesOf('not a wav at all'),
    });
    const result = world.run(['render', 'song.json', 'song.wav']);
    expect(result.code).toBe(2);
    expect(result.err).toContain('kick.wav');
    expect(result.err).toContain('44100');
    expect(result.err).toContain('ride.wav');
    expect(world.files.has('song.wav')).toBe(false);
  });

  it('states the asset directory as the shell gives it, trailing slash or not', () => {
    const world = worldOf(
      { 'song.json': bytesOf(RENDER_SONG), ...syntheticAssets() },
      { acousticKitDirectory: 'assets/acoustic-kit///' },
    );
    expect(world.run(['render', 'song.json', 'song.wav']).code).toBe(0);
    const rootAssets = Object.fromEntries(
      ACOUSTIC_KIT_ASSETS.map((asset) => [`/${asset.fileName}`, syntheticSample(48000)]),
    );
    const root = worldOf(
      { 'song.json': bytesOf(RENDER_SONG), ...rootAssets },
      { acousticKitDirectory: '///' },
    );
    expect(root.run(['render', 'song.json', 'song.wav']).code).toBe(0);
    const missing = worldOf(
      { 'song.json': bytesOf(RENDER_SONG) },
      { acousticKitDirectory: '/' },
    );
    const refusal = missing.run(['render', 'song.json', 'song.wav']);
    expect(refusal.code).toBe(2);
    expect(refusal.err).toContain('could not be read from "/"');
    expect(refusal.err).toContain('cannot read "/kick.wav"');
  });

  it('an invalid song is exit 1 and a corrupt binary is exit 1, neither writes', () => {
    const broken = RENDER_SONG.replace('"lead": "melody"', '"lead": "melodi"');
    const world = worldOf({ 'song.json': bytesOf(broken), ...syntheticAssets() });
    const invalid = world.run(['render', 'song.json', 'song.wav']);
    expect(invalid.code).toBe(1);
    expect(invalid.err).toContain('unknown clip "melodi"');
    expect(world.files.has('song.wav')).toBe(false);
    const corrupt = Uint8Array.from(handWrittenBinary());
    corrupt[corrupt.length - 20] = (corrupt[corrupt.length - 20] ?? 0) ^ 0xff;
    const other = worldOf({ 'song.kvadrat': corrupt });
    expect(other.run(['render', 'song.kvadrat', 'song.wav']).code).toBe(1);
    expect(other.files.has('song.wav')).toBe(false);
  });

  it('never overwrites its input, takes exactly two files, and states no options', () => {
    const world = worldOf({ 'song.json': bytesOf(RENDER_SONG) });
    expect(world.run(['render', 'song.json', './song.json']).code).toBe(2);
    expect(world.run(['render', 'song.json']).err).toContain('render takes exactly');
    expect(world.run(['render', '--lossy', 'song.json', 'song.wav']).err).toContain(
      'unknown option "--lossy" for render',
    );
    expect(world.run(['render', '--rate', '44100', 'song.json', 'song.wav']).code).toBe(2);
    expect(rightOf(parseCliRequest(['render', 'a.json', 'a.wav']))).toEqual({
      kind: 'render',
      input: 'a.json',
      output: 'a.wav',
    });
  });

  it('a failed write is exit 2, and the usage states the command', () => {
    const world = worldOf(
      { 'song.json': bytesOf(RENDER_SONG.replace('"acoustic"', '"electronic"')) },
      { unwritable: ['song.wav'] },
    );
    const result = world.run(['render', 'song.json', 'song.wav']);
    expect(result.code).toBe(2);
    expect(result.err).toContain('cannot write "song.wav"');
    expect(world.run(['--help']).out).toContain('kvadrat render <input> <output.wav>');
    expect(world.run(['--help']).out).toContain('48000');
  });
});
