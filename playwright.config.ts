import { defineConfig } from "@playwright/test";
import { E2E_URL } from "./e2e/env.ts";

// End-to-end tests: `npm run test:e2e` builds the app, then e2e/serve.ts
// starts it on its own database (beai_e2e, recreated and seeded on every run)
// with the worker and simulated AI. One worker: the specs share that database.
//
// Browser: the Microsoft Edge installed on the machine by default, so no
// browser download is needed. E2E_BROWSER_CHANNEL=chrome uses Google Chrome;
// E2E_BROWSER_CHANNEL=chromium uses Playwright's own build (after
// `npx playwright install chromium`).

const channel = process.env.E2E_BROWSER_CHANNEL || "msedge";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: E2E_URL,
    locale: "fr-FR",
    timezoneId: "Europe/Paris",
    channel: channel === "chromium" ? undefined : channel,
    // WebGL without a GPU (the 3D classroom), in headless mode too.
    launchOptions: { args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "sessions", testMatch: /sessions\.setup\.ts/ },
    { name: "parcours", dependencies: ["sessions"], testMatch: /\.spec\.ts/ },
  ],
  webServer: {
    command: "node e2e/serve.ts",
    url: `${E2E_URL}/connexion`,
    timeout: 240_000,
    reuseExistingServer: false,
    stdout: process.env.E2E_SERVER_LOGS ? "pipe" : "ignore",
    stderr: "pipe",
  },
});
