import babel from "@rolldown/plugin-babel";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact, { reactCompilerPreset } from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

import { loadConfig } from "./src/core/config/load.ts";

const { port } = loadConfig(process.cwd()).server;

export default defineConfig({
  // This machine only, on the configured port. The port is taken or it is an error: the
  // dashboard never moves to another one by itself.
  server: { host: "127.0.0.1", port, strictPort: true },
  // Named up front: a dependency the dev server finds only once a page is open makes it
  // reload that page, and for a moment the page holds two copies of React.
  optimizeDeps: { include: ["@tanstack/react-form", "@tanstack/react-query", "zod"] },
  // Start's plugin goes first; React's must come after it.
  plugins: [tanstackStart(), nitro(), viteReact(), babel({ presets: [reactCompilerPreset()] })],
});
