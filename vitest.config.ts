import { defineConfig } from 'vitest/config';

/**
 * Vitest configuration for the pure packages and the pure script logic.
 *
 * Coverage is measured over package sources and the pure script
 * modules (the English guard, the browser smoke readings of
 * ADR 0026, and the service worker plan and install icons of
 * ADR 0037). The process entry points (the CLI's `main.ts`,
 * `scripts/check-english.mts`, `scripts/browser-smoke.mts`, whose
 * check is the browser run itself, and `scripts/emit-service-worker.mts`,
 * whose check is the built export) are the imperative shells that wire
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
        'scripts/browser-smoke-helpers.mts',
        'scripts/service-worker-plan.mts',
        'scripts/pwa-icons.mts',
        'scripts/deployed-check.mts',
        'apps/web/src/audio/worklet-core.ts',
        'apps/web/src/audio/display.ts',
        'apps/web/src/audio/audio-support.ts',
        'apps/web/src/audio/audition.ts',
        'apps/web/src/state/editor-state.ts',
        'apps/web/src/state/new-project.ts',
        'apps/web/src/state/autosave.ts',
        'apps/web/src/state/demos.ts',
        'apps/web/src/state/keyboard-guard.ts',
        'apps/web/src/state/window-axes.ts',
        'apps/web/src/state/touch-gestures.ts',
        'apps/web/src/files/project-files.ts',
        'apps/web/src/arrange/*.ts',
        'apps/web/src/piano-roll/*.ts',
        'apps/web/src/drums/*.ts',
        'apps/web/src/presets/*.ts',
        'apps/web/src/settings/*.ts',
        'apps/web/src/midi/message.ts',
        'apps/web/src/midi/split-step.ts',
      ],
      exclude: ['packages/*/src/**/*.test.ts', 'packages/cli/src/main.ts'],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});
