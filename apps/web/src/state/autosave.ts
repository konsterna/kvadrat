import type { Project } from '@kvadrat/domain/project';
import { decodeBinaryProject } from '@kvadrat/project-format/binary-decode';
import { encodeBinaryProject } from '@kvadrat/project-format/binary-encode';
import type { BinaryEncodeError, BinaryError } from '@kvadrat/project-format/binary-errors';
import { renderBinaryError } from '@kvadrat/project-format/binary-errors';
import { isRecord } from '@kvadrat/project-format/json-syntax';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import type { Option } from 'fp-ts/lib/Option.js';
import * as O from 'fp-ts/lib/Option.js';

/**
 * Browser autosave as data (ADR 0018): the canonical binary project,
 * base64 inside a small versioned envelope, in `localStorage`
 * behind a port. The binary format is the exact one, so autosave
 * can represent everything the editor can make - JSON could not -
 * and its CRC and version checks judge corruption for free. Pure
 * here; only the adapter touches storage.
 */

/** The envelope version this build writes and the only one it reads. */
export const AUTOSAVE_VERSION = 1;

/** Why a stored autosave was refused, by name, never a bare failure. */
export type AutosaveError =
  | { readonly kind: 'not-json' }
  | { readonly kind: 'not-autosave' }
  | { readonly kind: 'unsupported-version'; readonly version: unknown }
  | { readonly kind: 'malformed-envelope' }
  | { readonly kind: 'invalid-base64' }
  | { readonly kind: 'binary-refused'; readonly error: BinaryError };

/**
 * What opening the app decides: the restored song, a first run on
 * the caller's fallback, or a refused autosave beside that same
 * fallback. Every case carries a project, so a corrupt or old
 * autosave cannot prevent opening by construction; the refusal is
 * for the screen to state, and the stored text stays untouched
 * until the user actually edits or loads something.
 */
export type AutosaveRestore =
  | { readonly kind: 'restored'; readonly project: Project }
  | { readonly kind: 'first-run'; readonly project: Project }
  | {
      readonly kind: 'refused';
      readonly project: Project;
      readonly error: AutosaveError;
      readonly message: string;
    };

/**
 * The narrow storage port: read the one stored text, write it,
 * clear it. Failures (quota, a browser refusing storage) are words,
 * because the platform states nothing more precise to match on.
 */
export type AutosaveStorage = {
  readonly read: () => Either<string, Option<string>>;
  readonly write: (text: string) => Either<string, 'written'>;
  readonly clear: () => Either<string, 'cleared'>;
};

/** An autosave refusal in words a screen can show. */
export const renderAutosaveError = (error: AutosaveError): string => {
  switch (error.kind) {
    case 'not-json':
      return 'The saved autosave is not readable text.';
    case 'not-autosave':
      return 'The saved autosave is not a Kvadrat autosave.';
    case 'unsupported-version':
      return `The saved autosave is version ${JSON.stringify(error.version)}; this build reads version ${String(AUTOSAVE_VERSION)}.`;
    case 'malformed-envelope':
      return 'The saved autosave is missing its project.';
    case 'invalid-base64':
      return 'The saved autosave project is not intact base64.';
    case 'binary-refused':
      return `The saved autosave project was refused: ${renderBinaryError(error.error)}`;
  }
};

/** Bytes as base64, through the platform codec both browser and Node state. */
const base64Of = (bytes: Uint8Array): string =>
  btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));

/** Base64 as bytes, or absent where the codec refuses the text. */
const bytesOf = (text: string): Option<Uint8Array> => {
  try {
    return O.some(Uint8Array.from(atob(text), (character) => character.charCodeAt(0)));
  } catch {
    return O.none;
  }
};

/**
 * The project as the one stored text. Refused only where the binary
 * encoder refuses (a clip denser than the file format holds), in
 * its own data.
 */
export const serializeAutosave = (project: Project): Either<BinaryEncodeError, string> =>
  E.map((bytes: Uint8Array) =>
    JSON.stringify({
      kind: 'kvadrat-autosave',
      version: AUTOSAVE_VERSION,
      encoding: 'base64-binary',
      project: base64Of(bytes),
    }),
  )(encodeBinaryProject(project));

/**
 * Stored text as a project, parsed once at the boundary: envelope
 * judged field by field, then the binary parser judges the song.
 * Nothing is repaired, defaulted, or half-loaded.
 */
export const parseAutosave = (text: string): Either<AutosaveError, Project> => {
  const document: Either<AutosaveError, unknown> = (() => {
    try {
      const parsed: unknown = JSON.parse(text);
      return E.right(parsed);
    } catch {
      return E.left({ kind: 'not-json' });
    }
  })();
  if (E.isLeft(document)) {
    return document;
  }
  const value = document.right;
  if (!isRecord(value) || value['kind'] !== 'kvadrat-autosave') {
    return E.left({ kind: 'not-autosave' });
  }
  if (value['version'] !== AUTOSAVE_VERSION) {
    return E.left({ kind: 'unsupported-version', version: value['version'] });
  }
  if (value['encoding'] !== 'base64-binary' || typeof value['project'] !== 'string') {
    return E.left({ kind: 'malformed-envelope' });
  }
  const bytes = bytesOf(value['project']);
  if (O.isNone(bytes)) {
    return E.left({ kind: 'invalid-base64' });
  }
  const project = decodeBinaryProject(bytes.value);
  return E.isLeft(project) ? E.left({ kind: 'binary-refused', error: project.left }) : project;
};

/**
 * The opening decision, pure: stored text or its absence, and the
 * fallback a first run or a refusal opens on (the example song, or
 * an empty project where even that did not arrive).
 */
export const restoreAutosave = (stored: Option<string>, fallback: Project): AutosaveRestore => {
  if (O.isNone(stored)) {
    return { kind: 'first-run', project: fallback };
  }
  const parsed = parseAutosave(stored.value);
  return E.isLeft(parsed)
    ? {
        kind: 'refused',
        project: fallback,
        error: parsed.left,
        message: renderAutosaveError(parsed.left),
      }
    : { kind: 'restored', project: parsed.right };
};

/**
 * Writes the autosave through a port: serialization and storage
 * refusals both as words, so a screen has one failure to state and
 * never a silent non-save.
 */
export const saveAutosave = (
  storage: AutosaveStorage,
  project: Project,
): Either<string, 'written'> => {
  const text = serializeAutosave(project);
  return E.isLeft(text)
    ? E.left(`Autosave refused: clip "${text.left.clip}" is denser than the file format holds.`)
    : storage.write(text.right);
};
