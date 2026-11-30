import babel from "@rolldown/plugin-babel";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact, { reactCompilerPreset } from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

export default defineConfig({
  // This machine only. Port 3000 until the Start app takes over from the old server,
  // which keeps the configured port until then.
  server: { host: "127.0.0.1", port: 3000, strictPort: true },
  // Start's plugin goes first; React's must come after it.
  plugins: [tanstackStart(), nitro(), viteReact(), babel({ presets: [reactCompilerPreset()] })],
});
