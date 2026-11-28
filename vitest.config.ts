import { defineConfig } from 'vitest/config';

// Unit tests cover the pure rules: pricing, shipping zones, stock edits.
// Browser tests live in tests/e2e and run under Playwright (npm run test:e2e).
export default defineConfig({
  test: { include: ['tests/unit/**/*.test.ts'] },
});
