import { defineConfig } from 'vitest/config';

/**
 * Vitest configuration for the pure packages and the pure script logic.
 *
 * Coverage is measured over package sources and the English guard's pure
 * module. The process entry points (the CLI's `main.ts` and
 * `scripts/check-english.mts`) are the imperative shells that wire
 * `process` into tested functions, so they are excluded here rather than
 * tested through a fake process.
 */
export default defineConfig({
  test: {
    globals: false,
    environment: 'node',
    include: [
      'packages/*/tests/**/*.test.ts',
      'packages/*/src/**/*.test.ts',
      'scripts/tests/**/*.test.mts',
      'apps/web/tests/**/*.test.ts',
    ],
    clearMocks: true,
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      enabled: true,
      reporter: ['text', 'json-summary'],
      include: [
        'packages/*/src/**/*.ts',
        'scripts/english-guard.mts',
        'apps/web/src/audio/worklet-core.ts',
        'apps/web/src/audio/display.ts',
        'apps/web/src/audio/audio-support.ts',
        'apps/web/src/audio/audition.ts',
        'apps/web/src/state/editor-state.ts',
        'apps/web/src/state/new-project.ts',
        'apps/web/src/state/autosave.ts',
        'apps/web/src/state/demos.ts',
        'apps/web/src/files/project-files.ts',
        'apps/web/src/arrange/*.ts',
        'apps/web/src/piano-roll/*.ts',
        'apps/web/src/drums/*.ts',
        'apps/web/src/presets/*.ts',
      ],
      exclude: ['packages/*/src/**/*.test.ts', 'packages/cli/src/main.ts'],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});
