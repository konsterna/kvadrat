import type { Project } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import { loadAcousticKit } from '../audio/player';
import type { DownloadFile } from './project-files';
import { wavProjectFile } from './project-files';

/**
 * The browser shell for files: a download, a picker, and the WAV
 * export that fetches the bundled kit only where the song sounds
 * it. Judging bytes is the pure module beside this one; nothing
 * here decides what a file means.
 */

/** A file the user picked: its name for messages, and its bytes whole. */
export type PickedFile = {
  readonly name: string;
  readonly bytes: Uint8Array;
};

/**
 * Downloads one stated file through an object URL, revoked after
 * the click. Call from a user gesture.
 */
export const downloadFile = (file: DownloadFile): void => {
  const url = URL.createObjectURL(new Blob([file.bytes.slice()], { type: file.mimeType }));
  const anchor = document.createElement('a');
  anchor.setAttribute('href', url);
  anchor.setAttribute('download', file.fileName);
  anchor.click();
  URL.revokeObjectURL(url);
};

/**
 * Asks for one project file, binary or JSON - the content decides,
 * so the picker only suggests - or absent where the user cancels.
 * Call from a user gesture.
 */
export const pickProjectFile = (): Promise<Option<PickedFile>> =>
  new Promise((resolve) => {
    const input = document.createElement('input');
    input.setAttribute('type', 'file');
    input.setAttribute('accept', '.kvadrat,.json,application/json,application/octet-stream');
    input.addEventListener('cancel', () => {
      resolve(O.none);
    });
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (file === undefined) {
        resolve(O.none);
        return;
      }
      void file
        .arrayBuffer()
        .then((bytes) => {
          resolve(O.some({ name: file.name, bytes: new Uint8Array(bytes) }));
        })
        .catch(() => {
          resolve(O.none);
        });
    });
    input.click();
  });

/**
 * Copies one stated text to the system clipboard: the text a JSON
 * download would carry, without the file (Copy JSON, ADR 0047).
 * A refusal - no clipboard in this browser, a permission declined -
 * comes back as words, never swallowed. Call from a user gesture.
 */
export const copyTextToClipboard = async (text: string): Promise<Either<string, void>> => {
  try {
    await navigator.clipboard.writeText(text);
    return E.right(undefined);
  } catch {
    return E.left('The browser refused the clipboard; Export JSON writes the same text as a file.');
  }
};

/**
 * The WAV download for a project: rendered without the acoustic
 * kit first, and only the renderer's own refusal by name - the
 * drums actually sound, judged by the core that owns audibility -
 * fetches the bundled samples, the CLI's exact rule. Refusal words
 * are the layer that refused.
 */
export const exportWavFile = async (
  project: Project,
): Promise<Either<string, DownloadFile>> => {
  const first = wavProjectFile(project, O.none);
  if (E.isRight(first) || first.left.kind !== 'render' || project.drumKit !== 'acoustic') {
    return E.isRight(first) ? first : E.left(first.left.message);
  }
  const kit = await loadAcousticKit();
  if (E.isLeft(kit)) {
    return kit;
  }
  const done = wavProjectFile(project, O.some(kit.right));
  return E.isRight(done) ? done : E.left(done.left.message);
};
