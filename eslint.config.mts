import eslint from '@eslint/js';
import { defineConfig } from 'eslint/config';
import functional from 'eslint-plugin-functional';
import tseslint from 'typescript-eslint';

import kvadrat from './tools/eslint-plugin-kvadrat.mts';

/**
 * Lint configuration: the conventions in AGENTS.md, enforced.
 *
 * Deviation, recorded deliberately: `functional/no-throw-statements` is
 * off because `assertNever` throws by design (it is the exhaustiveness
 * guard for programmer bugs). Expected errors are still data, returned
 * in `Either`; review, not this rule, keeps that line.
 *
 * This file is TypeScript, and it is linted and typechecked like the
 * rest of the repository, the local documentation-comment rule over
 * itself included. ESLint loads a TypeScript config through `jiti` by
 * default, which would be a dependency bought to read one file; Node
 * strips types itself, so the `lint` script states ESLint's
 * `unstable_native_nodejs_ts_config` flag instead. The caveat is real
 * and is the price of that: a bare `eslint` run, and an editor
 * extension that starts ESLint without the flag, will ask for `jiti`
 * and lint nothing. Run `pnpm lint`, or state the flag in the editor's
 * ESLint arguments. When ESLint makes native TypeScript config the
 * default, the flag and this paragraph go together.
 *
 * `defineConfig` is ESLint's own, which typescript-eslint now
 * recommends over its deprecated `tseslint.config`; it is also what
 * typechecks the blocks below, this repository's plugin included.
 */
export default defineConfig(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.next/**',
      '**/out/**',
      'coverage/**',
      'apps/web/next-env.d.ts',
    ],
  },
  eslint.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  {
    // `.mts` is stated beside `.ts` because `**/*.ts` does not match it:
    // the config, the local rule, the scripts, and the CLI runner are
    // `.mts`, and they stand under the same rules as the packages, with
    // no block of their own and nothing ignored.
    files: ['**/*.ts', '**/*.tsx', '**/*.mts'],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    plugins: { functional, kvadrat },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unsafe-argument': 'error',
      '@typescript-eslint/no-unsafe-assignment': 'error',
      '@typescript-eslint/no-unsafe-call': 'error',
      '@typescript-eslint/no-unsafe-member-access': 'error',
      '@typescript-eslint/no-unsafe-return': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/ban-ts-comment': [
        'error',
        { 'ts-ignore': true, 'ts-expect-error': true, 'ts-nocheck': true, 'ts-check': false },
      ],
      '@typescript-eslint/consistent-type-assertions': ['error', { assertionStyle: 'never' }],
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        { allowDefaultCaseForExhaustiveSwitch: false, requireDefaultForNonUnion: true },
      ],
      '@typescript-eslint/consistent-type-definitions': ['error', 'type'],
      '@typescript-eslint/strict-boolean-expressions': [
        'error',
        {
          allowString: false,
          allowNumber: false,
          allowNullableObject: false,
          allowNullableBoolean: false,
          allowNullableString: false,
          allowNullableNumber: false,
          allowAny: false,
        },
      ],
      'prefer-const': 'error',
      'no-var': 'error',
      'no-param-reassign': 'error',
      'functional/no-let': 'error',
      'functional/immutable-data': ['error', { ignoreImmediateMutation: true }],
      'functional/prefer-readonly-type': [
        'error',
        { allowLocalMutation: false, ignoreClass: false },
      ],
      'functional/no-loop-statements': 'error',
      'functional/no-classes': 'error',
      'functional/no-this-expressions': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/only-throw-error': 'error',
      'no-console': 'error',
      'kvadrat/require-doc-comment': 'error',
    },
  },
  {
    // The one marked DSP kernel, by ADR 0015: per-sample loops and
    // mutation of buffers the module itself allocated, behind a pure
    // surface. Every other rule still applies there, and no other
    // file may join this block without its own ADR.
    files: ['packages/audio-core/src/kernel.ts'],
    rules: {
      'functional/no-let': 'off',
      'functional/no-loop-statements': 'off',
      'functional/immutable-data': 'off',
      'functional/prefer-readonly-type': 'off',
    },
  },
  {
    // The English guard's shell states its failure the way Node asks a
    // process to: `process.exitCode`, so the violation list it just
    // wrote is flushed rather than cut off by `process.exit`. That one
    // accessor is the whole exception; the rule still judges the rest
    // of the file, and the judgment itself is pure in
    // `scripts/english-guard.mts`.
    files: ['scripts/check-english.mts'],
    rules: {
      'functional/immutable-data': [
        'error',
        { ignoreImmediateMutation: true, ignoreAccessorPattern: 'process.exitCode' },
      ],
    },
  },
  {
    files: ['**/*.test.ts', '**/*.spec.ts', '**/*.test.mts'],
    // Tests wire mutable in-memory sinks into ports; production code stays immutable.
    rules: { 'functional/immutable-data': 'off', 'functional/prefer-readonly-type': 'off' },
  },
);
