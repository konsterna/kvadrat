import { parseSampleRate } from '@kvadrat/audio-core/dsp-options';
import type { DrumKitDefinition } from '@kvadrat/audio-core/drums';
import { FACTORY_PRESETS } from '@kvadrat/audio-core/factory-presets';
import type { RenderError } from '@kvadrat/audio-core/plan';
import { defaultRenderOptions, renderProject } from '@kvadrat/audio-core/render';
import { encodeWavPcm16 } from '@kvadrat/audio-core/wav';
import type { Project } from '@kvadrat/domain/project';
import { decodeBinaryProject } from '@kvadrat/project-format/binary-decode';
import { encodeBinaryProject } from '@kvadrat/project-format/binary-encode';
import { renderBinaryEncodeError, renderBinaryError } from '@kvadrat/project-format/binary-errors';
import { BINARY_MAGIC } from '@kvadrat/project-format/binary-format';
import type { FactoryPresetCatalog } from '@kvadrat/project-format/factory-catalog';
import { createFactoryPresetCatalog } from '@kvadrat/project-format/factory-catalog';
import { exportJsonSong, exportJsonSongLossy } from '@kvadrat/project-format/json-export';
import {
  renderJsonExportChange,
  renderJsonExportErrors,
} from '@kvadrat/project-format/json-export-errors';
import { parseJsonSongBytes, parseJsonSongText } from '@kvadrat/project-format/json-song';
import { renderSongErrors } from '@kvadrat/project-format/song-errors';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import type { Option } from 'fp-ts/lib/Option.js';

/**
 * Project files as pure data: bytes a picker read judged by content,
 * and downloads stated whole before any browser effect. The same
 * parsers, encoder, exporter, and renderer the CLI runs, so the web
 * app and the CLI cannot disagree about a file. Downloading and
 * picking are the browser shell beside this module.
 */

/** One file ready to download: name, type, and every byte. */
export type DownloadFile = {
  readonly fileName: string;
  readonly mimeType: string;
  readonly bytes: Uint8Array;
};

/** A project opened, and which format its bytes actually were. */
export type OpenedProject = {
  readonly format: 'binary' | 'json';
  readonly project: Project;
};

/**
 * Why a file operation was refused: which stage, and the words of
 * the layer that refused it, every reason where that layer lists
 * them. Screens show `message` as it stands.
 */
export type FileRefusal = {
  readonly kind: 'binary-open' | 'json-open' | 'binary-encode' | 'json-export' | 'render' | 'wav-encode';
  readonly message: string;
};

/** A JSON download and, for a lossy one, every change it cost, in words. */
export type JsonDownload = {
  readonly file: DownloadFile;
  readonly changes: readonly string[];
};

/**
 * The factory preset catalog the web app injects, the same 64
 * presets the CLI ships. Refusal would be a broken build, stated.
 */
export const webFactoryCatalog = (): Either<string, FactoryPresetCatalog> => {
  const catalog = createFactoryPresetCatalog(FACTORY_PRESETS);
  return E.isLeft(catalog) ? E.left(`factory presets: ${catalog.left.kind}`) : catalog;
};

/**
 * A download name from a title: letters, digits, dash, and
 * underscore kept, every other run one dash, never empty, never a
 * path. Character by character, because a title is uncontrolled
 * text. Non-ASCII letters fall to dashes, so a song titled only in
 * another script downloads as `untitled` - plain, and the title
 * inside the file is untouched.
 */
export const projectFileName = (title: string, extension: string): string => {
  const kept = Array.from(title).reduce((name, character) => {
    const code = character.codePointAt(0) ?? 0;
    const legal =
      (code >= 48 && code <= 57) ||
      (code >= 65 && code <= 90) ||
      (code >= 97 && code <= 122) ||
      character === '_' ||
      character === '-';
    return legal ? name + character : name.endsWith('-') || name === '' ? name : `${name}-`;
  }, '');
  const trimmed = kept.endsWith('-') ? kept.slice(0, -1) : kept;
  return `${trimmed === '' ? 'untitled' : trimmed}.${extension}`;
};

/**
 * Bytes as a project, by content and never by file name: the binary
 * magic no JSON document can begin with, JSON otherwise, exactly
 * the CLI's rule.
 */
export const openProjectBytes = (
  catalog: FactoryPresetCatalog,
  bytes: Uint8Array,
): Either<FileRefusal, OpenedProject> => {
  if (BINARY_MAGIC.every((byte, index) => bytes[index] === byte)) {
    const project = decodeBinaryProject(bytes);
    return E.isLeft(project)
      ? E.left({ kind: 'binary-open', message: renderBinaryError(project.left) })
      : E.right({ format: 'binary', project: project.right });
  }
  const project = parseJsonSongBytes(catalog, bytes);
  return E.isLeft(project)
    ? E.left({ kind: 'json-open', message: renderSongErrors(project.left) })
    : E.right({ format: 'json', project: project.right });
};

/**
 * Pasted text as a project: the AI composition entrance (ADR 0047).
 * The text is judged by the JSON import alone - a paste is a
 * document, never binary - through the same parser a JSON file
 * takes, so the page and a file can never disagree about it, and a
 * refusal states every error in the author's own names, exactly as
 * a file's refusal does. An empty paste is refused before the
 * parser, in words that say what to do instead.
 */
export const openPastedJson = (
  catalog: FactoryPresetCatalog,
  text: string,
): Either<FileRefusal, OpenedProject> => {
  if (text.trim() === '') {
    return E.left({
      kind: 'json-open',
      message: 'Nothing was pasted. Paste one JSON song document, then open it.',
    });
  }
  const project = parseJsonSongText(catalog, text);
  return E.isLeft(project)
    ? E.left({ kind: 'json-open', message: renderSongErrors(project.left) })
    : E.right({ format: 'json', project: project.right });
};

/** The canonical binary project as a download, exact or refused. */
export const binaryProjectFile = (project: Project): Either<FileRefusal, DownloadFile> => {
  const encoded = encodeBinaryProject(project);
  return E.isLeft(encoded)
    ? E.left({ kind: 'binary-encode', message: renderBinaryEncodeError(encoded.left) })
    : E.right({
        fileName: projectFileName(project.title, 'kvadrat'),
        mimeType: 'application/octet-stream',
        bytes: encoded.right,
      });
};

/**
 * The JSON composition document as a download. `exact` refuses
 * listing every unrepresentable item (ADR 0014); `lossy` is the
 * explicit second choice a screen offers after that refusal, and
 * its changes come back to be stated, never applied quietly.
 */
export const jsonProjectFile = (
  catalog: FactoryPresetCatalog,
  project: Project,
  mode: 'exact' | 'lossy',
): Either<FileRefusal, JsonDownload> => {
  /** The download one exported document makes. */
  const file = (text: string): DownloadFile => ({
    fileName: projectFileName(project.title, 'json'),
    mimeType: 'application/json',
    bytes: new TextEncoder().encode(text),
  });
  if (mode === 'exact') {
    const exported = exportJsonSong(catalog, project);
    return E.isLeft(exported)
      ? E.left({ kind: 'json-export', message: renderJsonExportErrors(exported.left) })
      : E.right({ file: file(exported.right), changes: [] });
  }
  const exported = exportJsonSongLossy(catalog, project);
  return E.isLeft(exported)
    ? E.left({ kind: 'json-export', message: renderJsonExportErrors(exported.left) })
    : E.right({
        file: file(exported.right.text),
        changes: exported.right.changes.map(renderJsonExportChange),
      });
};

/** A render refusal in words. */
const renderRenderError = (error: RenderError): string =>
  error.kind === 'drum-kit-not-supplied'
    ? `The song sounds the ${error.kit} drum kit, and its samples are not loaded.`
    : `A render tail of ${String(error.seconds)} seconds is not a length.`;

/**
 * The song as stereo 16-bit PCM WAV at the CLI's fixed 48000 hertz,
 * default character, seed, and tail: the same engine playback runs,
 * so the file is what playback sounds like. The acoustic kit is the
 * caller's to supply where the song sounds it - the browser shell
 * fetches the bundled samples only then - and a sounding kit nobody
 * supplied is refused by name, never replaced quietly. Synchronous:
 * a long song blocks the calling thread for the render, which a
 * screen states rather than hides; a worker is a later decision.
 */
export const wavProjectFile = (
  project: Project,
  acoustic: Option<DrumKitDefinition>,
): Either<FileRefusal, DownloadFile> => {
  const rate = parseSampleRate(48000);
  if (E.isLeft(rate)) {
    throw new Error('48000 was refused as a sample rate');
  }
  const defaults = defaultRenderOptions(rate.right);
  const rendered = renderProject(project, {
    ...defaults,
    kits: { acoustic, electronic: defaults.kits.electronic },
  });
  if (E.isLeft(rendered)) {
    return E.left({ kind: 'render', message: renderRenderError(rendered.left) });
  }
  const encoded = encodeWavPcm16(rendered.right);
  return E.isLeft(encoded)
    ? E.left({
        kind: 'wav-encode',
        message: `Rendered channels of ${String(encoded.left.left)} and ${String(encoded.left.right)} frames; no file was made.`,
      })
    : E.right({
        fileName: projectFileName(project.title, 'wav'),
        mimeType: 'audio/wav',
        bytes: encoded.right,
      });
};
