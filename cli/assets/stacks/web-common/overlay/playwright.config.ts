import { defineConfig, devices } from '@playwright/test';

try {
  process.loadEnvFile('../../.env');
} catch {
  // Optional: CI provides the variables directly.
}

// The tests write data and run migrations, so they refuse anything but a "_test" database.
function testDatabaseUrl(): string {
  const url = process.env.DATABASE_URL_TEST;
  if (!url || !new URL(url).pathname.endsWith('_test')) {
    throw new Error('DATABASE_URL_TEST must point to a database whose name ends with "_test"');
  }
  return url;
}

// Set E2E_BASE_URL to test an already running stack (for example docker compose).
const external = process.env.E2E_BASE_URL;
const WEB_PORT = 3100;
const API_PORT = 3101;

export default defineConfig({
  testDir: './e2e',
  use: { baseURL: external ?? `http://localhost:${WEB_PORT}` },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // Otherwise start both apps on their own ports, against the test database only.
  webServer: external
    ? undefined
    : [
        {
          command: 'pnpm --filter api db:deploy && pnpm --filter api start:prod',
          url: `http://localhost:${API_PORT}/api/health`,
          env: { PORT: String(API_PORT), DATABASE_URL: testDatabaseUrl() },
          reuseExistingServer: false,
        },
        {
          command: `pnpm dev --port ${WEB_PORT}`,
          url: `http://localhost:${WEB_PORT}`,
          env: { API_URL: `http://localhost:${API_PORT}` },
          reuseExistingServer: false,
        },
      ],
});
