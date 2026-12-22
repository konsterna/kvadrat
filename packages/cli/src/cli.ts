import manifest from '../../../package.json' with { type: 'json' };
import {
  ACOUSTIC_KIT_ASSETS,
  acousticKitFromBytes,
  renderAcousticKitError,
} from '@kvadrat/audio-core/acoustic-kit';
import type { SampleRate } from '@kvadrat/audio-core/dsp-options';
import { parseSampleRate } from '@kvadrat/audio-core/dsp-options';
import type { DrumKitDefinition } from '@kvadrat/audio-core/drums';
import { FACTORY_PRESETS } from '@kvadrat/audio-core/factory-presets';
import type { RenderError } from '@kvadrat/audio-core/plan';
import type { RenderedAudio } from '@kvadrat/audio-core/render';
import { defaultRenderOptions, renderProject } from '@kvadrat/audio-core/render';
import { encodeWavPcm16 } from '@kvadrat/audio-core/wav';
import { applyCommand } from '@kvadrat/domain/commands';
import type { DraftPart, DraftRequest, DraftStyle } from '@kvadrat/domain/draft';
import type { DrumPatternId, DrumPatternRequest } from '@kvadrat/domain/drum-patterns';
import { DRUM_PATTERNS } from '@kvadrat/domain/drum-patterns';
import type { StructureTemplate, StructureTemplateRequest, TemplateHarmony } from '@kvadrat/domain/template';
import { STRUCTURE_TEMPLATES } from '@kvadrat/domain/template';
import { DRAFT_PARTS, DRAFT_STYLES } from '@kvadrat/domain/draft';
import type { DomainError } from '@kvadrat/domain/errors';
import { parseIdentifier } from '@kvadrat/domain/primitives';
import type { Project } from '@kvadrat/domain/project';
import { decodeBinaryProject } from '@kvadrat/project-format/binary-decode';
import { encodeBinaryProject } from '@kvadrat/project-format/binary-encode';
import { renderBinaryEncodeError, renderBinaryError, renderDomainError } from '@kvadrat/project-format/binary-errors';
import { BINARY_MAGIC } from '@kvadrat/project-format/binary-format';
import type { FactoryPresetCatalog } from '@kvadrat/project-format/factory-catalog';
import { createFactoryPresetCatalog } from '@kvadrat/project-format/factory-catalog';
import { exportJsonSong, exportJsonSongLossy } from '@kvadrat/project-format/json-export';
import type { JsonExportChange } from '@kvadrat/project-format/json-export-errors';
import {
  renderJsonExportChanges,
  renderJsonExportErrors,
} from '@kvadrat/project-format/json-export-errors';
import { parseJsonSongBytes } from '@kvadrat/project-format/json-song';
import { renderSongErrors } from '@kvadrat/project-format/song-errors';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';

/**
 * The Kvadrat command line interface: a thin shell over the pure formats,
 * stated as data before anything is done.
 *
 * Arguments parse to a {@link CliRequest} or a {@link UsageError}; a file
 * command and the bytes it read plan to a {@link CliPlan}, which is either
 * a finished invocation or one whole file to write. Nothing here touches a
 * file system, a process, or a clock: reading, writing, path identity,
 * output, and the factory preset catalog are injected ports, and
 * `main.ts` wires the real ones. Domain and format rules live in the pure
 * packages and are never restated here; this module owns argument shape,
 * which parser judges which command, exit codes, and the sentences around
 * the formats' own error renderers.
 *
 * The semantics a caller may rely on, also stated in `docs/cli.md`:
 *
 * - Files are the output. There is no stdin, no stdout data mode, no
 *   inferred file name, and no format guessed from an extension:
 *   `json-to-binary` judges JSON and `binary-to-json` judges binary,
 *   whatever the paths are called. `validate` alone judges by content,
 *   by the binary magic, because a JSON document cannot begin with it.
 * - A conversion computes its whole output before writing, so a refusal
 *   writes no file and leaves an earlier output untouched. Writing is
 *   the port's contract to make atomic. An output may overwrite an
 *   earlier file, never the input.
 * - Loss is explicit. `binary-to-json` refuses what JSON cannot say and
 *   lists every item; `--lossy` writes the lossy song and reports every
 *   change on stderr, where it cannot be mistaken for the file.
 * - `render` judges its input by content, as `validate` does, and writes
 *   the offline render as WAV at a fixed rate through the same pure DSP
 *   playback will use. The acoustic kit's samples are read only when a
 *   song actually sounds them - the renderer itself states that need,
 *   so the shell never restates audibility - and missing or broken
 *   assets are named whole, never a different kit quietly.
 * - draft judges its input by content and writes a draft band from one
section's chord lane as ordinary editable clips, always as a binary
project, so no JSON representability question can lose the draft.
Styles: technopop (default), chiptune, lullaby. Parts default to
bass,arpeggio,pad,drums. Without --replace an occupied track refuses
the whole draft; --replace replaces only the stated tracks' placements
in that section and keeps the old clips. The same input always drafts
the same output.
 * - template judges its input by content and writes one named structure
template - parts and a sequence, no clips - as a binary project, for
the draft's reason. Harmony is empty by default; --harmony=suggested
states the template's progression in the song's key. A part already
holding placed clips refuses the whole template by name.
 * - pattern judges its input by content and adds one named library
pattern as an ordinary drum clip, unplaced, always as a binary
project, for the draft's reason. --pattern is required, because
adding a pattern nobody named would be a guess; --name states the
clip's identifier, the pattern's own name by default. A name already
taken and a fill the meter cannot hold refuse by name. The same
input always adds the same clip, over either kit.

Exit codes: 0 success, 1 a file judged and refused, 2 usage or I/O,
 *   the bundled kit assets included: a song is not at fault for a
 *   checkout whose samples have not landed.
 */

/**
 * The CLI version, read from the root `package.json`, the one place
 * the release version is stated, never restated.
 * `scripts/tests/version.test.mts` holds the page and the CLI to the
 * root version and every other manifest to a meaningless `0.0.0`.
 */
export const CLI_VERSION: string = manifest.version;

/**
 * The factory preset catalog this CLI ships: the 64 factory presets
 * from `audio-core`, in slot order (`docs/factory-presets.md`).
 *
 * The catalog is still an injected port - `project-format` never knows
 * the names, and a test may supply another catalog - but the shell now
 * supplies the real set, so a JSON song may name a factory preset
 * without defining it, the repository examples included, and import
 * places the whole set in slots 0 to 63. A name that is neither
 * factory nor a custom preset defined in `presets` is still refused by
 * name. The presets are a draft for audition; their names and slot
 * order are the part meant to last, and the numbers may move before
 * v1.0.0.
 */
export const SHIPPED_FACTORY_CATALOG: FactoryPresetCatalog = (() => {
  const catalog = createFactoryPresetCatalog(FACTORY_PRESETS);
  if (E.isLeft(catalog)) {
    throw new Error('The factory presets broke the catalog rules');
  }
  return catalog.right;
})();

/** Usage text shown for `--help`, a bare invocation, and every usage error. */
export const USAGE = `kvadrat - project file tools for the Kvadrat chiptune DAW

Usage:
  kvadrat --help
  kvadrat --version
  kvadrat validate <input>
  kvadrat json-to-binary <input.json> <output.kvadrat>
  kvadrat binary-to-json [--lossy] <input.kvadrat> <output.json>
  kvadrat render <input> <output.wav>
  kvadrat draft --section=<id> [--style=<style>] [--parts=<list>] [--replace] <input> <output.kvadrat>
  kvadrat template [--template=<name>] [--harmony=<empty|suggested>] <input> <output.kvadrat>
  kvadrat pattern --pattern=<name> [--name=<clip-id>] <input> <output.kvadrat>

validate judges a JSON song, or a .kvadrat project by its magic bytes.
The conversions judge the format their name states, never the extension,
compute the whole output before writing, and write no file on refusal.
An output may overwrite an earlier file, never the input. Files are the
output: there is no stdin or stdout data mode, and "--" ends options.

binary-to-json refuses what JSON cannot say and lists every item.
--lossy is the explicit request to lose it instead; every change is
reported on stderr. A JSON song may name any of the 64 factory presets,
or define its own custom presets in "presets".

render judges a JSON song, or a .kvadrat project by its magic bytes, and
writes stereo 16-bit PCM WAV at a fixed 48000 hertz: the whole song, the
master limiter, and a two-second tail for delays, reverb, and the last
cymbal. There are no render options yet, on purpose. A song that sounds
the acoustic kit reads its twelve bundled samples; missing or broken
samples are named whole and no file is written.

draft judges its input by content and writes a draft band from one
section's chord lane as ordinary editable clips, always as a binary
project, so no JSON representability question can lose the draft.
Styles: technopop (default), chiptune, lullaby. Parts default to
bass,arpeggio,pad,drums. Without --replace an occupied track refuses
the whole draft; --replace replaces only the stated tracks' placements
in that section and keeps the old clips. The same input always drafts
the same output.
 * - template judges its input by content and writes one named structure
template - parts and a sequence, no clips - as a binary project, for
the draft's reason. Harmony is empty by default; --harmony=suggested
states the template's progression in the song's key. A part already
holding placed clips refuses the whole template by name.

pattern judges its input by content and adds one named library
pattern - four-on-the-floor, eight-beat, sixteen-beat, half-time,
double-time, fill-one-bar, fill-two-bars - as an ordinary drum clip,
unplaced, always as a binary project, for the draft's reason.
--pattern is required; --name states the clip's identifier, the
pattern's own name by default. A name already taken and a fill the
meter cannot hold refuse by name, and the same input always adds
the same clip, over either kit.

Exit codes:
  0  success
  1  a file was judged and refused (invalid, corrupt, or unrepresentable)
  2  usage error, a file could not be read or written, or the acoustic
     kit samples are missing or broken
`;

/** The file commands, named once so usage, dispatch, and tests cannot drift. */
export const COMMANDS = ['validate', 'json-to-binary', 'binary-to-json', 'render', 'draft', 'template', 'pattern'] as const;

/** A file command name. */
export type CommandName = (typeof COMMANDS)[number];

/**
 * How a binary project crosses to JSON: exactly or not at all, or with
 * loss the caller asked for by name and is reported whole.
 */
export type ExportMode = 'exact' | 'lossy';

/** What an invocation asks for, parsed from raw arguments. */
export type CliRequest =
  | { readonly kind: 'help' }
  | { readonly kind: 'version' }
  | { readonly kind: 'validate'; readonly input: string }
  | { readonly kind: 'json-to-binary'; readonly input: string; readonly output: string }
  | {
      readonly kind: 'binary-to-json';
      readonly input: string;
      readonly output: string;
      readonly mode: ExportMode;
    }
  | { readonly kind: 'render'; readonly input: string; readonly output: string }
  | {
      readonly kind: 'draft';
      readonly input: string;
      readonly output: string;
      readonly draft: DraftRequest;
    }
  | {
      readonly kind: 'template';
      readonly input: string;
      readonly output: string;
      readonly template: StructureTemplateRequest;
    }
  | {
      readonly kind: 'pattern';
      readonly input: string;
      readonly output: string;
      readonly pattern: DrumPatternRequest;
    };

/** A request that reads a file: every command but help and version. */
export type FileRequest = Exclude<CliRequest, { readonly kind: 'help' | 'version' }>;

/**
 * Every way arguments can fail to be a request, as data a shell renders
 * and a test states exactly.
 */
export type UsageError =
  | { readonly kind: 'unknown-command'; readonly command: string }
  | { readonly kind: 'flag-takes-nothing'; readonly flag: '--help' | '--version' }
  | {
      readonly kind: 'wrong-arguments';
      readonly command: CommandName;
      readonly expected: string;
      readonly found: readonly string[];
    }
  | { readonly kind: 'unknown-option'; readonly command: CommandName; readonly option: string }
  | { readonly kind: 'duplicate-option'; readonly command: CommandName; readonly option: string };

/**
 * A file operation that failed in the shell, converted to data at the
 * boundary: which operation, which path, and the system's own reason.
 */
export type IoError = {
  readonly kind: 'io-error';
  readonly operation: 'read' | 'write';
  readonly path: string;
  readonly reason: string;
};

/**
 * The file port. `write` states one whole file atomically: on failure no
 * partial file stands where the output was, and an earlier file there is
 * untouched. `sameFile` judges identity as the platform knows it
 * (resolved paths and inodes in the process shell), because two spellings
 * of one path are one file and the core must not guess at that.
 */
export type CliFiles = {
  readonly read: (path: string) => Either<IoError, Uint8Array>;
  readonly write: (path: string, bytes: Uint8Array) => Either<IoError, 'written'>;
  readonly sameFile: (first: string, second: string) => 'same-file' | 'different-files';
};

/** The output port: stdout and stderr sinks, wired to memory in tests. */
export type CliOutput = {
  readonly writeOut: (text: string) => unknown;
  readonly writeErr: (text: string) => unknown;
};

/**
 * Everything an invocation needs from outside: catalog, files, output,
 * and where the acoustic kit's twelve samples stand. The directory is
 * the shell's fact - a checkout, a package, a test's memory - and the
 * file names inside it are the audio core's, so no shell restates them.
 */
export type CliEnvironment = {
  readonly catalog: FactoryPresetCatalog;
  readonly files: CliFiles;
  readonly output: CliOutput;
  readonly acousticKitDirectory: string;
};

/** The documented exit codes: success, a judged refusal, usage or I/O. */
export type ExitCode = 0 | 1 | 2;

/**
 * What a judged command will do, before it does it. A write carries the
 * whole file, so no plan can write part of one, and the words to print
 * once the write has succeeded: a lossy report is never printed for a
 * file that does not stand.
 */
export type CliPlan =
  | {
      readonly kind: 'finish';
      readonly code: ExitCode;
      readonly stdout: string;
      readonly stderr: string;
    }
  | {
      readonly kind: 'write';
      readonly path: string;
      readonly bytes: Uint8Array;
      readonly stdout: string;
      readonly stderr: string;
    };

/** A render request on its own: the command that may need the kit assets. */
export type RenderRequest = Extract<FileRequest, { readonly kind: 'render' }>;

/**
 * What planning a file command states: a plan, or the one need a pure
 * plan cannot meet itself. A song that sounds the acoustic kit is
 * judged whole first - the renderer refuses it by name without the
 * kit, which is how the need is known without restating audibility
 * here - and only then does the shell read twelve files. An electronic
 * song, and an acoustic one whose drums never sound, read no assets.
 */
export type CliStep =
  | CliPlan
  | {
      readonly kind: 'needs-acoustic-kit';
      readonly request: RenderRequest;
      readonly project: Project;
    };

/**
 * The fixed render rate, in hertz. A WAV export states no options yet:
 * one rate, the default character and seed, and the default tail, so
 * the same song renders the same file everywhere. Options arrive when
 * a surface needs them, as a stated decision, not as flags guessed now.
 */
export const RENDER_SAMPLE_RATE: SampleRate = (() => {
  const rate = parseSampleRate(48000);
  if (E.isLeft(rate)) {
    throw new Error('48000 was refused as a sample rate');
  }
  return rate.right;
})();

/** Type predicate for command names. */
const isCommand = (value: string): value is CommandName =>
  COMMANDS.some((command) => command === value);

/** The argument shape each command takes, in the usage's own words. */
const EXPECTED: Readonly<Record<CommandName, string>> = {
  validate: 'exactly one input file: kvadrat validate <input>',
  'json-to-binary':
    'exactly an input and an output file: kvadrat json-to-binary <input.json> <output.kvadrat>',
  'binary-to-json':
    'exactly an input and an output file: kvadrat binary-to-json [--lossy] <input.kvadrat> <output.json>',
  render: 'exactly an input and an output file: kvadrat render <input> <output.wav>',
  draft:
    'a --section=<id>, an optional --style=<technopop|chiptune|lullaby>, --parts=<bass,arpeggio,pad,drums> and --replace, and exactly an input and an output file',
  template:
    'an optional --template=<pop-form|aaba|technopop-form> and --harmony=<empty|suggested>, and exactly an input and an output file',
  pattern:
    'a --pattern=<four-on-the-floor|eight-beat|sixteen-beat|half-time|double-time|fill-one-bar|fill-two-bars>, an optional --name=<clip-id>, and exactly an input and an output file',
};

/** Arguments after a command, split at `--`: options before it, paths after. */
type Split = { readonly before: readonly string[]; readonly after: readonly string[] };

/** Splits arguments at the first `--`, which is itself dropped. */
const splitAtSeparator = (args: readonly string[]): Split => {
  const at = args.indexOf('--');
  return at < 0 ? { before: args, after: [] } : { before: args.slice(0, at), after: args.slice(at + 1) };
};

/** Whether a token states an option: a dash and something after it. */
const isOption = (token: string): boolean => token.startsWith('-') && token.length > 1;


/** The value of one `--name=value` option, or none where unstated. */
const optionValue = (options: readonly string[], name: string): string | undefined =>
  options.find((option) => option.startsWith(`${name}=`))?.slice(name.length + 1);

/**
 * `draft` arguments: stated options in `--name=value` form, `--replace`
 * as the one flag, and exactly two paths. An unknown style, part, or
 * option is a usage error naming it, never a guess; the section is
 * required, because drafting a section nobody named would be one.
 */
const parseDraft = (rest: readonly string[]): Either<UsageError, CliRequest> => {
  const { before, after } = splitAtSeparator(rest);
  const options = before.filter(isOption);
  /** Whether one option is a draft option at all. */
  const known = (option: string): boolean =>
    option === '--replace' ||
    ['--section=', '--style=', '--parts='].some((prefix) => option.startsWith(prefix));
  const unknown = options.find((option) => !known(option));
  if (unknown !== undefined) {
    return E.left({ kind: 'unknown-option', command: 'draft', option: unknown });
  }
  const duplicated = ['--section', '--style', '--parts'].find(
    (name) => options.filter((option) => option.startsWith(`${name}=`)).length > 1,
  );
  if (duplicated !== undefined || options.filter((option) => option === '--replace').length > 1) {
    return E.left({ kind: 'duplicate-option', command: 'draft', option: duplicated ?? '--replace' });
  }
  const paths = [...before.filter((token) => !isOption(token)), ...after];
  const section = optionValue(options, '--section');
  const style = optionValue(options, '--style') ?? 'technopop';
  const partNames = (optionValue(options, '--parts') ?? DRAFT_PARTS.join(',')).split(',');
  const input = paths[0];
  const output = paths[1];
  /** The usage error this invocation is, paths as stated. */
  const wrong = (): Either<UsageError, CliRequest> =>
    E.left({ kind: 'wrong-arguments', command: 'draft', expected: EXPECTED.draft, found: paths });
  if (paths.length !== 2 || input === undefined || output === undefined || section === undefined) {
    return wrong();
  }
  const parsedSection = parseIdentifier(section);
  const parsedStyle: DraftStyle | undefined = DRAFT_STYLES.find((candidate) => candidate === style);
  const parts: readonly (DraftPart | undefined)[] = partNames.map((name) =>
    DRAFT_PARTS.find((candidate) => candidate === name),
  );
  if (E.isLeft(parsedSection) || parsedStyle === undefined || parts.some((part) => part === undefined)) {
    return wrong();
  }
  return E.right({
    kind: 'draft',
    input,
    output,
    draft: {
      section: parsedSection.right,
      style: parsedStyle,
      parts: parts.flatMap((part) => (part === undefined ? [] : [part])),
      mode: options.includes('--replace') ? 'replace' : 'fill-empty',
    },
  });
};

/**
 * `template` arguments: the shape and its harmony as `--name=value`
 * options, and exactly two paths. An unknown template, harmony, or
 * option is a usage error naming it, never a guess.
 */
const parseTemplate = (rest: readonly string[]): Either<UsageError, CliRequest> => {
  const { before, after } = splitAtSeparator(rest);
  const options = before.filter(isOption);
  /** Whether one option is a template option at all. */
  const known = (option: string): boolean =>
    ['--template=', '--harmony='].some((prefix) => option.startsWith(prefix));
  const unknown = options.find((option) => !known(option));
  if (unknown !== undefined) {
    return E.left({ kind: 'unknown-option', command: 'template', option: unknown });
  }
  const duplicated = ['--template', '--harmony'].find(
    (name) => options.filter((option) => option.startsWith(`${name}=`)).length > 1,
  );
  if (duplicated !== undefined) {
    return E.left({ kind: 'duplicate-option', command: 'template', option: duplicated });
  }
  const paths = [...before.filter((token) => !isOption(token)), ...after];
  const input = paths[0];
  const output = paths[1];
  if (paths.length !== 2 || input === undefined || output === undefined) {
    return E.left({ kind: 'wrong-arguments', command: 'template', expected: EXPECTED.template, found: paths });
  }
  const named = optionValue(options, '--template') ?? 'pop-form';
  const harmony = optionValue(options, '--harmony') ?? 'empty';
  const template: StructureTemplate | undefined = STRUCTURE_TEMPLATES.find(
    (candidate) => candidate === named,
  );
  const parsedHarmony: TemplateHarmony | undefined =
    harmony === 'empty' || harmony === 'suggested' ? harmony : undefined;
  if (template === undefined || parsedHarmony === undefined) {
    return E.left({ kind: 'wrong-arguments', command: 'template', expected: EXPECTED.template, found: paths });
  }
  return E.right({ kind: 'template', input, output, template: { template, harmony: parsedHarmony } });
};

/**
 * `pattern` arguments: the pattern and the clip's name as
 * `--name=value` options, and exactly two paths. The pattern is
 * required, because adding a pattern nobody named would be a guess;
 * the name defaults to the pattern's own. An unknown pattern, name,
 * or option is a usage error naming it, never a guess.
 */
const parsePattern = (rest: readonly string[]): Either<UsageError, CliRequest> => {
  const { before, after } = splitAtSeparator(rest);
  const options = before.filter(isOption);
  /** Whether one option is a pattern option at all. */
  const known = (option: string): boolean =>
    ['--pattern=', '--name='].some((prefix) => option.startsWith(prefix));
  const unknown = options.find((option) => !known(option));
  if (unknown !== undefined) {
    return E.left({ kind: 'unknown-option', command: 'pattern', option: unknown });
  }
  const duplicated = ['--pattern', '--name'].find(
    (name) => options.filter((option) => option.startsWith(`${name}=`)).length > 1,
  );
  if (duplicated !== undefined) {
    return E.left({ kind: 'duplicate-option', command: 'pattern', option: duplicated });
  }
  const paths = [...before.filter((token) => !isOption(token)), ...after];
  const input = paths[0];
  const output = paths[1];
  /** The usage error this invocation is, paths as stated. */
  const wrong = (): Either<UsageError, CliRequest> =>
    E.left({ kind: 'wrong-arguments', command: 'pattern', expected: EXPECTED.pattern, found: paths });
  const named = optionValue(options, '--pattern');
  if (paths.length !== 2 || input === undefined || output === undefined || named === undefined) {
    return wrong();
  }
  const pattern: DrumPatternId | undefined = DRUM_PATTERNS.find(
    (candidate) => candidate.id === named,
  )?.id;
  const parsedName = parseIdentifier(optionValue(options, '--name') ?? named);
  if (pattern === undefined || E.isLeft(parsedName)) {
    return wrong();
  }
  return E.right({
    kind: 'pattern',
    input,
    output,
    pattern: { pattern, clip: parsedName.right },
  });
};

/**
 * One file command's arguments as a request: `--lossy` where the command
 * states it, anywhere among the options and at most once, and exactly
 * the paths the command takes.
 */
const parseCommand = (command: CommandName, rest: readonly string[]): Either<UsageError, CliRequest> => {
  if (rest.length === 1 && (rest[0] === '--help' || rest[0] === '-h')) {
    return E.right({ kind: 'help' });
  }
  if (command === 'draft') {
    return parseDraft(rest);
  }
  if (command === 'template') {
    return parseTemplate(rest);
  }
  if (command === 'pattern') {
    return parsePattern(rest);
  }
  const { before, after } = splitAtSeparator(rest);
  const options = before.filter(isOption);
  const unknown = options.find((option) => !(command === 'binary-to-json' && option === '--lossy'));
  if (unknown !== undefined) {
    return E.left({ kind: 'unknown-option', command, option: unknown });
  }
  if (options.length > 1) {
    return E.left({ kind: 'duplicate-option', command, option: '--lossy' });
  }
  const paths = [...before.filter((token) => !isOption(token)), ...after];
  const wanted = command === 'validate' ? 1 : 2;
  const input = paths[0];
  const output = paths[1];
  if (paths.length !== wanted || input === undefined || (wanted === 2 && output === undefined)) {
    return E.left({ kind: 'wrong-arguments', command, expected: EXPECTED[command], found: paths });
  }
  switch (command) {
    case 'validate':
      return E.right({ kind: 'validate', input });
    case 'json-to-binary':
      return output === undefined
        ? E.left({ kind: 'wrong-arguments', command, expected: EXPECTED[command], found: paths })
        : E.right({ kind: 'json-to-binary', input, output });
    case 'binary-to-json':
      return output === undefined
        ? E.left({ kind: 'wrong-arguments', command, expected: EXPECTED[command], found: paths })
        : E.right({
            kind: 'binary-to-json',
            input,
            output,
            mode: options.length === 1 ? 'lossy' : 'exact',
          });
    case 'render':
      return output === undefined
        ? E.left({ kind: 'wrong-arguments', command, expected: EXPECTED[command], found: paths })
        : E.right({ kind: 'render', input, output });
  }
};

/**
 * Parses raw arguments into a request or the usage error they are. A bare
 * invocation asks for help; `--help` and `--version` stand alone.
 */
export const parseCliRequest = (args: readonly string[]): Either<UsageError, CliRequest> => {
  const first = args[0];
  if (first === undefined) {
    return E.right({ kind: 'help' });
  }
  if (first === '--help' || first === '-h') {
    return args.length === 1
      ? E.right({ kind: 'help' })
      : E.left({ kind: 'flag-takes-nothing', flag: '--help' });
  }
  if (first === '--version' || first === '-v') {
    return args.length === 1
      ? E.right({ kind: 'version' })
      : E.left({ kind: 'flag-takes-nothing', flag: '--version' });
  }
  return isCommand(first)
    ? parseCommand(first, args.slice(1))
    : E.left({ kind: 'unknown-command', command: first });
};

/** One usage error as the sentence before the usage text. */
export const renderUsageError = (error: UsageError): string => {
  switch (error.kind) {
    case 'unknown-command':
      return `unknown command "${error.command}"`;
    case 'flag-takes-nothing':
      return `${error.flag} takes no other arguments`;
    case 'wrong-arguments':
      return `${error.command} takes ${error.expected}; got ${error.found.length === 0 ? 'no files' : error.found.map((path) => `"${path}"`).join(', ')}`;
    case 'unknown-option':
      return `unknown option "${error.option}" for ${error.command}`;
    case 'duplicate-option':
      return `"${error.option}" is stated twice for ${error.command}`;
  }
};

/** A finished invocation: a code and what each stream carries. */
const finish = (code: ExitCode, stdout: string, stderr: string): CliPlan => ({
  kind: 'finish',
  code,
  stdout,
  stderr,
});

/** A judged refusal: exit 1, nothing on stdout, the reasons on stderr. */
const refused = (stderr: string): CliPlan => finish(1, '', stderr);

/** Whether bytes begin with the binary magic, which no JSON document can. */
const isBinary = (bytes: Uint8Array): boolean =>
  BINARY_MAGIC.every((byte, index) => bytes[index] === byte);

/** An invalid JSON song: the file, then every error in the format's words. */
const invalidSong = (input: string, errors: string, consequence: string): CliPlan =>
  refused(`${input}: invalid${consequence}\n${errors}\n`);

/** `validate`: binary by magic, JSON otherwise, and the verdict alone. */
const planValidate = (catalog: FactoryPresetCatalog, input: string, bytes: Uint8Array): CliPlan => {
  if (isBinary(bytes)) {
    const project = decodeBinaryProject(bytes);
    return E.isLeft(project)
      ? refused(`${input}: ${renderBinaryError(project.left)}\n`)
      : finish(0, `${input}: valid\n`, '');
  }
  const project = parseJsonSongBytes(catalog, bytes);
  return E.isLeft(project)
    ? invalidSong(input, renderSongErrors(project.left), '')
    : finish(0, `${input}: valid\n`, '');
};

/** `json-to-binary`: the song parsed whole, then the project encoded whole. */
const planJsonToBinary = (
  catalog: FactoryPresetCatalog,
  request: Extract<FileRequest, { readonly kind: 'json-to-binary' }>,
  bytes: Uint8Array,
): CliPlan => {
  const project = parseJsonSongBytes(catalog, bytes);
  if (E.isLeft(project)) {
    return invalidSong(request.input, renderSongErrors(project.left), '; no file was written');
  }
  const encoded = encodeBinaryProject(project.right);
  return E.isLeft(encoded)
    ? refused(`${request.input}: ${renderBinaryEncodeError(encoded.left)} No file was written.\n`)
    : {
        kind: 'write',
        path: request.output,
        bytes: encoded.right,
        stdout: `${request.output}: written\n`,
        stderr: '',
      };
};

/** The lossy report: every change, or the plain statement that there were none. */
const lossyReport = (input: string, changes: readonly JsonExportChange[]): string =>
  changes.length === 0
    ? `${input}: lossy export made no changes; the project was exactly representable.\n`
    : `${input}: lossy export made ${String(changes.length)} ${changes.length === 1 ? 'change' : 'changes'}:\n${renderJsonExportChanges(changes)}\n`;

/**
 * `binary-to-json`: exact refusal listing every unrepresentable item, or
 * the explicit lossy song with its whole report. What loss cannot repair
 * is refused in both modes, and says which mode judged it.
 */
const planBinaryToJson = (
  catalog: FactoryPresetCatalog,
  request: Extract<FileRequest, { readonly kind: 'binary-to-json' }>,
  bytes: Uint8Array,
): CliPlan => {
  const project = decodeBinaryProject(bytes);
  if (E.isLeft(project)) {
    return refused(`${request.input}: ${renderBinaryError(project.left)} No file was written.\n`);
  }
  if (request.mode === 'exact') {
    const exported = exportJsonSong(catalog, project.right);
    return E.isLeft(exported)
      ? refused(
          `${request.input}: not representable in JSON; no file was written. Keep the binary, edit it onto the JSON grid, or re-run with --lossy to lose data explicitly.\n${renderJsonExportErrors(exported.left)}\n`,
        )
      : {
          kind: 'write',
          path: request.output,
          bytes: new TextEncoder().encode(exported.right),
          stdout: `${request.output}: written\n`,
          stderr: '',
        };
  }
  const exported = exportJsonSongLossy(catalog, project.right);
  return E.isLeft(exported)
    ? refused(
        `${request.input}: cannot be exported even with loss; no file was written.\n${renderJsonExportErrors(exported.left)}\n`,
      )
    : {
        kind: 'write',
        path: request.output,
        bytes: new TextEncoder().encode(exported.right.text),
        stdout: `${request.output}: written\n`,
        stderr: lossyReport(request.input, exported.right.changes),
      };
};

/**
 * The project a render input states, judged by content as `validate`
 * judges it - binary by its magic, JSON otherwise - or the refusal
 * plan, in the formats' own words, with no file written.
 */
const judgedProject = (
  catalog: FactoryPresetCatalog,
  request: { readonly input: string },
  bytes: Uint8Array,
): Either<CliPlan, Project> => {
  if (isBinary(bytes)) {
    const project = decodeBinaryProject(bytes);
    return E.isLeft(project)
      ? E.left(refused(`${request.input}: ${renderBinaryError(project.left)} No file was written.\n`))
      : E.right(project.right);
  }
  const project = parseJsonSongBytes(catalog, bytes);
  return E.isLeft(project)
    ? E.left(invalidSong(request.input, renderSongErrors(project.left), '; no file was written'))
    : E.right(project.right);
};

/**
 * A render refusal the defaults cannot state - the tail is the
 * default and the electronic kit is always supplied - kept as a named
 * exit 2 rather than a throw, because a shell does not crash on a song.
 */
const renderFailure = (request: RenderRequest, error: RenderError): CliPlan =>
  finish(
    2,
    '',
    error.kind === 'drum-kit-not-supplied'
      ? `kvadrat: "${request.input}" sounds the ${error.kit} kit and it was not supplied; no file was written.\n`
      : `kvadrat: "${request.input}" states a render tail of ${String(error.seconds)} seconds, which is not a length; no file was written.\n`,
  );

/** A rendered song as the one WAV file to write, encoded whole first. */
const wavPlan = (
  request: RenderRequest,
  rendered: Either<RenderError, RenderedAudio>,
): CliPlan => {
  if (E.isLeft(rendered)) {
    return renderFailure(request, rendered.left);
  }
  const encoded = encodeWavPcm16(rendered.right);
  return E.isLeft(encoded)
    ? finish(
        2,
        '',
        `kvadrat: "${request.input}" rendered channels of ${String(encoded.left.left)} and ${String(encoded.left.right)} frames; no file was written.\n`,
      )
    : {
        kind: 'write',
        path: request.output,
        bytes: encoded.right,
        stdout: `${request.output}: written\n`,
        stderr: '',
      };
};

/**
 * `render` before any asset is read: the song judged, then rendered
 * with the defaults. Success is the WAV plan. The renderer refusing
 * the acoustic kit by name is the one stated need - it refused
 * because the drums sound, judged by the core that owns audibility -
 * and the shell reads the samples only then.
 */
const planRender = (
  catalog: FactoryPresetCatalog,
  request: RenderRequest,
  bytes: Uint8Array,
): CliStep => {
  const project = judgedProject(catalog, request, bytes);
  if (E.isLeft(project)) {
    return project.left;
  }
  const rendered = renderProject(project.right, defaultRenderOptions(RENDER_SAMPLE_RATE));
  return E.isLeft(rendered) &&
    rendered.left.kind === 'drum-kit-not-supplied' &&
    rendered.left.kit === 'acoustic'
    ? { kind: 'needs-acoustic-kit', request, project: project.right }
    : wavPlan(request, rendered);
};

/**
 * The render a supplied acoustic kit completes: the same defaults,
 * the kit beside the electronic one, so the pattern, the mixer, and
 * the master section are exactly what the first attempt judged.
 */
const finishRender = (
  request: RenderRequest,
  project: Project,
  kit: DrumKitDefinition,
): CliPlan => {
  const defaults = defaultRenderOptions(RENDER_SAMPLE_RATE);
  return wavPlan(
    request,
    renderProject(project, {
      ...defaults,
      kits: { acoustic: O.some(kit), electronic: defaults.kits.electronic },
    }),
  );
};

/**
 * A directory as stated, without trailing slashes, found in one linear
 * scan rather than by pattern: the shell's path is uncontrolled text,
 * and a quantified pattern over it is a denial-of-service shape. A
 * directory of slashes alone is the root and stays `/`, never empty,
 * so refusals name where the samples were actually sought.
 */
const withoutTrailingSlashes = (directory: string): string => {
  const end = directory
    .split('')
    .reduce((last, character, index) => (character === '/' ? last : index + 1), 0);
  return end === 0 && directory.startsWith('/') ? '/' : directory.slice(0, end);
};

/**
 * One file inside a directory already stripped of trailing slashes.
 * The root keeps its one slash, so joining never doubles it.
 */
const inDirectory = (directory: string, fileName: string): string =>
  directory === '/' ? `/${fileName}` : `${directory}/${fileName}`;

/**
 * The acoustic kit from the shell's directory, or every reason it is
 * not there: each unreadable file with the system's reason, or each
 * sample the pure assembly refused, in its words. Exit 2 territory -
 * the checkout's fault, never the song's - and the whole list at
 * once, so twelve missing samples are one message, not twelve runs.
 */
const loadAcousticKit = (
  environment: CliEnvironment,
): Either<string, DrumKitDefinition> => {
  const directory = withoutTrailingSlashes(environment.acousticKitDirectory);
  const read = ACOUSTIC_KIT_ASSETS.map((asset) => ({
    asset,
    path: inDirectory(directory, asset.fileName),
    bytes: environment.files.read(inDirectory(directory, asset.fileName)),
  }));
  const unreadable = read.flatMap((entry) =>
    E.isLeft(entry.bytes) ? [{ path: entry.path, reason: entry.bytes.left.reason }] : [],
  );
  if (unreadable.length > 0) {
    return E.left(
      `kvadrat: the song sounds the acoustic kit, and its samples could not be read from "${directory}"; no file was written. The twelve bundled samples stand there in a whole checkout, and a different kit is never played quietly.\n${unreadable
        .map((entry) => `  cannot read "${entry.path}": ${entry.reason}`)
        .join('\n')}\n`,
    );
  }
  const kit = acousticKitFromBytes(
    Object.fromEntries(
      read.flatMap((entry) =>
        E.isRight(entry.bytes) ? [[entry.asset.sound, entry.bytes.right]] : [],
      ),
    ),
  );
  return E.isLeft(kit)
    ? E.left(
        `kvadrat: the song sounds the acoustic kit, and the samples in "${directory}" were refused; no file was written.\n${kit.left
          .map((error) => `  ${renderAcousticKitError(error)}`)
          .join('\n')}\n`,
      )
    : E.right(kit.right);
};


/** A draft refusal in the CLI's words; the domain named the reason. */
const draftRefusal = (error: DomainError): string =>
  error.kind === 'draft-track-occupied'
    ? `track ${String(error.track + 1)} already holds material in that section, so the draft ${error.part} was not written; re-run with --replace to replace it`
    : error.kind === 'draft-no-chords'
      ? `section "${error.section}" states no chords to draft from; state its chord lane first`
      : renderDomainError(error);

/**
 * `draft`: the input judged by content, the one domain command applied
 * whole, and the result written as the canonical binary project. A
 * refusal writes no file. Binary always, stated in the usage: the
 * draft is ordinary clips, and a JSON representability question must
 * never be the reason a draft is lost; `binary-to-json` asks it after,
 * where it belongs.
 */
const planDraft = (
  catalog: FactoryPresetCatalog,
  request: Extract<FileRequest, { readonly kind: 'draft' }>,
  bytes: Uint8Array,
): CliPlan => {
  const project = judgedProject(catalog, request, bytes);
  if (E.isLeft(project)) {
    return project.left;
  }
  const drafted = applyCommand(project.right, { kind: 'generate-draft', draft: request.draft });
  if (E.isLeft(drafted)) {
    return refused(`${request.input}: ${draftRefusal(drafted.left)}. No file was written.\n`);
  }
  const encoded = encodeBinaryProject(drafted.right);
  return E.isLeft(encoded)
    ? refused(`${request.input}: ${renderBinaryEncodeError(encoded.left)} No file was written.\n`)
    : {
        kind: 'write',
        path: request.output,
        bytes: encoded.right,
        stdout: `${request.output}: written\n`,
        stderr: '',
      };
};

/**
 * A file command and the bytes it read, as a step. Pure: the same
 * catalog, request, and bytes always plan the same invocation, which is
 * what makes the shell thin enough to trust. The one step that is not
 * a finished plan states the acoustic kit a sounding song needs.
 */
export const planFileRequest = (
  catalog: FactoryPresetCatalog,
  request: FileRequest,
  bytes: Uint8Array,
): CliStep => {
  switch (request.kind) {
    case 'validate':
      return planValidate(catalog, request.input, bytes);
    case 'json-to-binary':
      return planJsonToBinary(catalog, request, bytes);
    case 'binary-to-json':
      return planBinaryToJson(catalog, request, bytes);
    case 'render':
      return planRender(catalog, request, bytes);
    case 'draft':
      return planDraft(catalog, request, bytes);
    case 'template':
      return planTemplate(catalog, request, bytes);
    case 'pattern':
      return planPattern(catalog, request, bytes);
  }
};

/** A template refusal in the CLI's words; the domain named the reason. */
const templateRefusal = (error: DomainError): string =>
  error.kind === 'template-would-discard'
    ? `section "${error.section}" already holds placed clips, so the template was not applied; a template replaces the arrangement only where no part holds music yet`
    : renderDomainError(error);

/**
 * `template`: the input judged by content, the one domain command
 * applied whole, and the result written as the canonical binary
 * project, for the draft's reason: the skeleton is ordinary data,
 * and no JSON representability question should lose it.
 */
const planTemplate = (
  catalog: FactoryPresetCatalog,
  request: Extract<FileRequest, { readonly kind: 'template' }>,
  bytes: Uint8Array,
): CliPlan => {
  const project = judgedProject(catalog, request, bytes);
  if (E.isLeft(project)) {
    return project.left;
  }
  const applied = applyCommand(project.right, {
    kind: 'apply-structure-template',
    template: request.template,
  });
  if (E.isLeft(applied)) {
    return refused(`${request.input}: ${templateRefusal(applied.left)}. No file was written.\n`);
  }
  const encoded = encodeBinaryProject(applied.right);
  return E.isLeft(encoded)
    ? refused(`${request.input}: ${renderBinaryEncodeError(encoded.left)} No file was written.\n`)
    : {
        kind: 'write',
        path: request.output,
        bytes: encoded.right,
        stdout: `${request.output}: written\n`,
        stderr: '',
      };
};

/** A pattern refusal in the CLI's words; the domain named the reason. */
const patternRefusal = (error: DomainError): string =>
  error.kind === 'pattern-does-not-fit'
    ? `the pattern "${error.pattern}" states more steps than the meter of this song gives it, so no clip was added`
    : renderDomainError(error);

/**
 * `pattern`: the input judged by content, the one domain command
 * applied whole, and the result written as the canonical binary
 * project, for the draft's reason: the pattern is an ordinary clip,
 * and no JSON representability question should lose it.
 */
const planPattern = (
  catalog: FactoryPresetCatalog,
  request: Extract<FileRequest, { readonly kind: 'pattern' }>,
  bytes: Uint8Array,
): CliPlan => {
  const project = judgedProject(catalog, request, bytes);
  if (E.isLeft(project)) {
    return project.left;
  }
  const added = applyCommand(project.right, {
    kind: 'add-drum-pattern',
    pattern: request.pattern,
  });
  if (E.isLeft(added)) {
    return refused(`${request.input}: ${patternRefusal(added.left)}. No file was written.\n`);
  }
  const encoded = encodeBinaryProject(added.right);
  return E.isLeft(encoded)
    ? refused(`${request.input}: ${renderBinaryEncodeError(encoded.left)} No file was written.\n`)
    : {
        kind: 'write',
        path: request.output,
        bytes: encoded.right,
        stdout: `${request.output}: written\n`,
        stderr: '',
      };
};

/** A stated kit need met from the shell's directory, or the whole refusal. */
const planWithKit = (
  environment: CliEnvironment,
  step: Extract<CliStep, { readonly kind: 'needs-acoustic-kit' }>,
): CliPlan => {
  const kit = loadAcousticKit(environment);
  return E.isLeft(kit)
    ? finish(2, '', kit.left)
    : finishRender(step.request, step.project, kit.right);
};

/** Prints a plan's words, stdout first, and answers its code. */
const print = (output: CliOutput, code: ExitCode, stdout: string, stderr: string): ExitCode => {
  if (stdout !== '') {
    output.writeOut(stdout);
  }
  if (stderr !== '') {
    output.writeErr(stderr);
  }
  return code;
};

/** An I/O failure as one line: the operation, the path, the system's reason. */
const ioFailure = (output: CliOutput, error: IoError): ExitCode =>
  print(output, 2, '', `kvadrat: cannot ${error.operation} "${error.path}": ${error.reason}\n`);

/**
 * Runs one invocation against injected ports. The order is the safety:
 * arguments, then input and output identity, then the read, then the
 * whole plan - the kit assets read only where the plan states the
 * need - then at most one write, so nothing is written for an
 * invocation that was never going to succeed.
 */
export const runCli = (args: readonly string[], environment: CliEnvironment): ExitCode => {
  const parsed = parseCliRequest(args);
  if (E.isLeft(parsed)) {
    return print(environment.output, 2, '', `kvadrat: ${renderUsageError(parsed.left)}\n\n${USAGE}`);
  }
  const request = parsed.right;
  if (request.kind === 'help') {
    return print(environment.output, 0, USAGE, '');
  }
  if (request.kind === 'version') {
    return print(environment.output, 0, `kvadrat ${CLI_VERSION}\n`, '');
  }
  if (
    request.kind !== 'validate' &&
    environment.files.sameFile(request.input, request.output) === 'same-file'
  ) {
    return print(
      environment.output,
      2,
      '',
      `kvadrat: "${request.input}" and "${request.output}" are the same file; Kvadrat never overwrites its input. State another output.\n`,
    );
  }
  const bytes = environment.files.read(request.input);
  if (E.isLeft(bytes)) {
    return ioFailure(environment.output, bytes.left);
  }
  const step = planFileRequest(environment.catalog, request, bytes.right);
  const plan = step.kind === 'needs-acoustic-kit' ? planWithKit(environment, step) : step;
  if (plan.kind === 'finish') {
    return print(environment.output, plan.code, plan.stdout, plan.stderr);
  }
  const written = environment.files.write(plan.path, plan.bytes);
  return E.isLeft(written)
    ? ioFailure(environment.output, written.left)
    : print(environment.output, 0, plan.stdout, plan.stderr);
};
