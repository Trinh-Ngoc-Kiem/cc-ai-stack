import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // assets/ holds the tests of generated projects, not of this CLI.
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/support/temp-dir.ts'],
    // Integration tests start the CLI and git as child processes; 5 s is too tight on a busy 2-core CI runner.
    testTimeout: 30_000,
    coverage: {
      include: ['src/**/*.ts'],
      // The entry point only runs as a child process (integration tests), which v8 cannot measure.
      exclude: ['src/index.ts'],
      thresholds: { lines: 80, branches: 80 },
    },
  },
});
