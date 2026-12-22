import { defineConfig, devices } from '@playwright/test';

/** Smoke tests against the production build (service worker included), with chess-site APIs mocked. */
export default defineConfig({
  testDir: 'e2e',
  // accounts need the local Supabase stack: npm run e2e:accounts
  testIgnore: 'accounts.spec.ts',
  timeout: 120_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { baseURL: 'http://localhost:4173', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
