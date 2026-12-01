import { defineConfig, devices } from "@playwright/test";

const PORT = 3999;

// The whole app, in a browser, against invented data. DIVINATION_FIXTURES=1 is what keeps
// these tests away from Slack, GitHub and Claude: in that mode the app draws the sample
// page, never starts its timer and refuses every action.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  reporter: "list",
  use: { baseURL: `http://127.0.0.1:${PORT}` },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `pnpm dev --port ${PORT}`,
    env: { DIVINATION_FIXTURES: "1" },
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: false,
  },
});
