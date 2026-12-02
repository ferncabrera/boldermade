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
    launchOptions: {
      // Set PW_CHROMIUM to use a browser that is already installed.
      ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
      // The test browser can reach this machine and nothing else. A production
      // build carries real analytics tags; without this, every publish would
      // report the tests' page views and pretend purchases as real ones.
      args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1'],
    },
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] }, testMatch: /cart\.spec\.ts/ },
  ],
  // --infer-origin-from-routes=false: with the production route in
  // wrangler.toml, `wrangler dev` otherwise tells the Worker every request came
  // to www.boldermade.ca, and links it builds (the editor's sign-in) point
  // there instead of back at this test server.
  webServer: {
    command:
      `rm -rf .wrangler/e2e && npx wrangler dev --port ${PORT} --persist-to .wrangler/e2e --env-file tests/e2e/e2e.env --infer-origin-from-routes=false`,
    url: `http://localhost:${PORT}/robots.txt`,
    reuseExistingServer: false,
    timeout: 90_000,
  },
});
