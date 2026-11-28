import { defineConfig, devices } from '@playwright/test';

/**
 * Browser tests run against the real Worker (`wrangler dev`) serving the built
 * site, not the Astro dev server: redirects, headers, the API routes and the
 * KV sold-flag only exist there.
 *
 * The server is started with its own env file and its own storage directory,
 * so a test run can never read your .dev.vars (no real Stripe key, no real
 * email) and never leaves a "sold" flag behind in your local KV.
 */
const PORT = 8799;

export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1, // the webhook test changes server state; keep the order fixed
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'off',
    // Set PW_CHROMIUM to use a browser that is already installed.
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] }, testMatch: /cart\.spec\.ts/ },
  ],
  webServer: {
    command:
      `rm -rf .wrangler/e2e && npx wrangler dev --port ${PORT} --persist-to .wrangler/e2e --env-file tests/e2e/e2e.env`,
    url: `http://localhost:${PORT}/robots.txt`,
    reuseExistingServer: false,
    timeout: 90_000,
  },
});
