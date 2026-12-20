import { randomUUID } from 'node:crypto';
import { readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';

import type { CliFiles, IoError } from './cli.js';
import { runCli, SHIPPED_FACTORY_CATALOG } from './cli.js';

/**
 * Process entry point: the imperative shell around {@link runCli}.
 *
 * This file wires `process` and the file system into the tested core and
 * carries no command behavior of its own. What it does own is the file
 * port's contract, which only a real file system can state: a write is a
 * whole file beside its destination renamed over it, so a failure leaves
 * no partial output and an earlier file untouched, and path identity is
 * resolved paths plus inodes, so a symlink, a hard link, or a case-only
 * spelling of the input is still the input.
 */

/** A thrown system failure as the reason a person acts on. */
const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** One file read whole, or the failure as data. */
const read = (path: string): Either<IoError, Uint8Array> => {
  try {
    return E.right(readFileSync(path));
  } catch (error) {
    return E.left({ kind: 'io-error', operation: 'read', path, reason: reasonOf(error) });
  }
};

/** A temporary file removed where it stands; absence is not a failure. */
const discard = (path: string): void => {
  try {
    unlinkSync(path);
  } catch {
    // The write already failed and says why; a missing temporary adds nothing.
  }
};

/**
 * One whole file, atomically: written under a fresh name in the
 * destination directory, then renamed over the destination. The rename
 * is the only moment the output changes, and it changes whole.
 */
const write = (path: string, bytes: Uint8Array): Either<IoError, 'written'> => {
  const destination = resolve(path);
  const temporary = join(
    dirname(destination),
    `.${basename(destination)}.kvadrat-${String(process.pid)}-${randomUUID()}`,
  );
  try {
    writeFileSync(temporary, bytes, { flag: 'wx' });
    renameSync(temporary, destination);
    return E.right('written');
  } catch (error) {
    discard(temporary);
    return E.left({ kind: 'io-error', operation: 'write', path, reason: reasonOf(error) });
  }
};

/**
 * Whether two paths are one file: the same resolved path, or two paths
 * the file system gives one device and inode. A path that does not stand
 * yet is only itself, which the resolved comparison already judged.
 */
const sameFile = (first: string, second: string): 'same-file' | 'different-files' => {
  if (resolve(first) === resolve(second)) {
    return 'same-file';
  }
  try {
    const one = statSync(first);
    const other = statSync(second);
    return one.ino !== 0 && one.dev === other.dev && one.ino === other.ino
      ? 'same-file'
      : 'different-files';
  } catch {
    return 'different-files';
  }
};

/**
 * Where the acoustic kit's samples stand, resolved from the audio
 * core package itself rather than from the working directory, so the
 * CLI renders the same kit wherever it is run from: the package's
 * entry point states where the package is, and the assets stand
 * beside its sources. A package that cannot be resolved at all falls
 * back to the checkout layout beside this file, and a directory that
 * holds no samples is the render command's named refusal, never a
 * startup crash for a command that needs no kit.
 */
const acousticKitDirectory = (): string => {
  try {
    return fileURLToPath(
      new URL('../assets/acoustic-kit/', import.meta.resolve('@kvadrat/audio-core/drums')),
    );
  } catch {
    return fileURLToPath(new URL('../../audio-core/assets/acoustic-kit/', import.meta.url));
  }
};

/** The real file port. */
const files: CliFiles = { read, write, sameFile };

process.exit(
  runCli(process.argv.slice(2), {
    catalog: SHIPPED_FACTORY_CATALOG,
    files,
    acousticKitDirectory: acousticKitDirectory(),
    output: {
      writeOut: (text) => process.stdout.write(text),
      writeErr: (text) => process.stderr.write(text),
    },
  }),
);
