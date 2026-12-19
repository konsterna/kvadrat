import { defineConfig } from 'vitest/config';

/**
 * Vitest configuration for the pure packages.
 *
 * Coverage is measured over package sources. The CLI process entry point
 * (`main.ts`) is the imperative shell that wires `process` into the tested
 * `runCli` function, so it is excluded here rather than tested through a
 * fake process.
 */
export default defineConfig({
  test: {
    globals: false,
    environment: 'node',
    include: ['packages/*/tests/**/*.test.ts', 'packages/*/src/**/*.test.ts'],
    clearMocks: true,
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      enabled: true,
      reporter: ['text', 'json-summary'],
      include: ['packages/*/src/**/*.ts'],
      exclude: ['packages/*/src/**/*.test.ts', 'packages/cli/src/main.ts'],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});
