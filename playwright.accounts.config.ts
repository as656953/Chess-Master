import { defineConfig, devices } from '@playwright/test';

/**
 * Accounts end to end against the local Supabase stack: `npm run e2e:accounts` (see tools/accounts-e2e.mjs).
 * Builds the app with accounts switched on into dist-accounts and serves it on 4174.
 */
export default defineConfig({
  testDir: 'e2e',
  testMatch: 'accounts.spec.ts',
  // its own artifacts folder, so it never clears the main suite's (they share test-results/ otherwise)
  outputDir: 'test-results-accounts',
  timeout: 120_000,
  workers: 1,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4174', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npx vite build --outDir dist-accounts && npx vite preview --outDir dist-accounts --port 4174 --strictPort',
    url: 'http://localhost:4174',
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
