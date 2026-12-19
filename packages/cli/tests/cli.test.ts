import { describe, expect, it } from 'vitest';

import { runCli } from '../src/cli.js';

/**
 * Runs the CLI against in-memory output sinks and returns what it did.
 *
 * @param args - The arguments after the program name.
 * @returns The exit code and everything written to each sink.
 */
const run = (
  args: readonly string[],
): { readonly code: number; readonly out: string; readonly err: string } => {
  const out: string[] = [];
  const err: string[] = [];
  const code = runCli(args, {
    writeOut: (text) => out.push(text),
    writeErr: (text) => err.push(text),
  });
  return { code, out: out.join(''), err: err.join('') };
};

describe('runCli', () => {
  it('prints usage and succeeds for --help', () => {
    const result = run(['--help']);
    expect(result.code).toBe(0);
    expect(result.out).toContain('kvadrat');
    expect(result.out).toContain('validate');
  });

  it('prints usage and succeeds with no arguments', () => {
    expect(run([]).code).toBe(0);
  });

  it('prints the version for --version', () => {
    const result = run(['--version']);
    expect(result.code).toBe(0);
    expect(result.out.trim()).toMatch(/^kvadrat \d+\.\d+\.\d+$/);
  });

  it('says plainly that format commands are not implemented yet', () => {
    const result = run(['validate', 'song.json']);
    expect(result.code).toBe(1);
    expect(result.err).toContain('not implemented yet');
  });

  it('rejects unknown commands', () => {
    const result = run(['explode']);
    expect(result.code).toBe(2);
    expect(result.err).toContain('explode');
  });
});
