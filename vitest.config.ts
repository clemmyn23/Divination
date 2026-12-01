import viteReact from "@vitejs/plugin-react";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

// Component tests run in a real browser. This is its own file so that they never load
// the Start plugin: a component under test is given a fake of the server, not the server.
export default defineConfig({
  plugins: [viteReact()],
  // Named up front: a dependency found only once a test is running makes Vite reload it.
  optimizeDeps: {
    include: [
      "react",
      "react-dom",
      "react-dom/client",
      "react/jsx-dev-runtime",
      "@tanstack/react-query",
      "@tanstack/react-form",
      "vitest-browser-react",
    ],
  },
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
