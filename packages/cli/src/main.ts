import { runCli } from './cli.js';

/**
 * Process entry point: the imperative shell around {@link runCli}.
 *
 * This file only wires `process` into the tested core and carries no
 * behavior of its own.
 */
process.exit(runCli(process.argv.slice(2), {
  writeOut: (text) => process.stdout.write(text),
  writeErr: (text) => process.stderr.write(text),
}));
