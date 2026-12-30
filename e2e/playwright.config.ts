// The browser acceptance tests. Each test is one row of docs/acceptance.md,
// named by its ID; scripts/check-acceptance.mjs fails when a row has no test.
// Every test starts its own NerdGram on its own data folder (tests/app.ts), so
// tests run side by side and in any order.
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests",
  fullyParallel: true,
  // A GitHub runner has 4 cores. Each worker runs a browser and a server.
  workers: process.env.CI ? 3 : undefined,
  forbidOnly: !!process.env.CI,
  // A row that fails is a bug. No retries hide a flaky one.
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    ...devices["Desktop Chrome"],
    viewport: { width: 1280, height: 800 },
    actionTimeout: 10_000,
    trace: "off",
    screenshot: "only-on-failure",
  },
});
