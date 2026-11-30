import viteReact from "@vitejs/plugin-react";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

// Component tests run in a real browser. This is its own file so that they never load
// the Start plugin: a component under test is given a fake of the server, not the server.
export default defineConfig({
  plugins: [viteReact()],
  test: {
    include: ["src/**/__test__/*.test.tsx"],
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: "chromium" }],
    },
  },
});
