/**
 * The Kvadrat command line interface, as a pure function over injected
 * output sinks.
 *
 * M0 ships the skeleton only: usage, version, and honest refusal. The
 * format commands (`validate`, `json-to-binary`, `binary-to-json`) arrive
 * with the project formats in M1, and until then they say so plainly
 * instead of pretending to work.
 */

/**
 * The CLI version, kept in step with the workspace version.
 */
export const CLI_VERSION = '0.0.0';

/**
 * Usage text shown for `--help` and for a bare invocation.
 */
export const USAGE = `kvadrat - project file tools for the Kvadrat chiptune DAW

Usage:
  kvadrat --help                 Show this usage
  kvadrat --version              Show the version
  kvadrat validate <file>        Validate a JSON project (planned, M1)
  kvadrat json-to-binary <file>  Convert JSON to .kvadrat (planned, M1)
  kvadrat binary-to-json <file>  Convert .kvadrat to JSON (planned, M1)
`;

/**
 * The format commands planned for M1, named here so usage, dispatch, and
 * tests cannot drift apart.
 */
export const PLANNED_COMMANDS = ['validate', 'json-to-binary', 'binary-to-json'] as const;

/**
 * A planned format command name.
 */
export type PlannedCommand = (typeof PLANNED_COMMANDS)[number];

/**
 * What an invocation asks for, parsed from raw arguments.
 */
export type CliRequest =
  | { readonly kind: 'help' }
  | { readonly kind: 'version' }
  | { readonly kind: 'planned'; readonly command: PlannedCommand }
  | { readonly kind: 'unknown'; readonly command: string };

/**
 * The output port of the CLI. The process entry point wires these to
 * stdout and stderr; tests wire them to memory.
 */
export type CliOutput = {
  readonly writeOut: (text: string) => unknown;
  readonly writeErr: (text: string) => unknown;
};

/**
 * Type predicate for planned command names.
 *
 * @param value - The first argument, if any.
 * @returns Whether the value names a planned format command.
 */
const isPlannedCommand = (value: string): value is PlannedCommand =>
  PLANNED_COMMANDS.some((command) => command === value);

/**
 * Parses raw arguments into a {@link CliRequest}.
 *
 * @param args - The arguments after the program name.
 * @returns The request; a bare invocation asks for help.
 */
export const parseCliRequest = (args: readonly string[]): CliRequest => {
  const first = args[0];
  if (first === undefined || first === '--help' || first === '-h') {
    return { kind: 'help' };
  }
  if (first === '--version' || first === '-v') {
    return { kind: 'version' };
  }
  return isPlannedCommand(first)
    ? { kind: 'planned', command: first }
    : { kind: 'unknown', command: first };
};

/**
 * Runs one CLI invocation against injected output sinks.
 *
 * Exit codes: 0 for help and version, 1 for a planned command that is
 * not implemented yet, 2 for an unknown command.
 *
 * @param args - The arguments after the program name.
 * @param output - The stdout and stderr sinks.
 * @returns The process exit code.
 */
export const runCli = (args: readonly string[], output: CliOutput): number => {
  const request = parseCliRequest(args);
  switch (request.kind) {
    case 'help':
      output.writeOut(USAGE);
      return 0;
    case 'version':
      output.writeOut(`kvadrat ${CLI_VERSION}\n`);
      return 0;
    case 'planned':
      output.writeErr(
        `kvadrat ${request.command}: not implemented yet (planned for M1, see docs/MILESTONES.md)\n`,
      );
      return 1;
    case 'unknown':
      output.writeErr(`kvadrat: unknown command "${request.command}"\n\n${USAGE}`);
      return 2;
  }
};
