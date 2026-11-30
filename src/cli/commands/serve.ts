import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import type { Context } from "../../core/platform/types.ts";
import { whenSettled } from "../../server/idle.ts";
import { runtime } from "../../server/runtime.server.ts";
import type { Command } from "../main.ts";

/** Where `pnpm build` leaves the server. */
export const builtServer = (root: string) => join(root, ".output", "server", "index.mjs");

/**
 * What the built server is started with, whatever the environment held before. It
 * listens where these say, so they are set here and not left to chance: this machine
 * only, on the configured port. The app refuses other machines too, should it ever be
 * started without this.
 */
export function serverEnv(ctx: Context): Record<string, string> {
  const port = String(ctx.config.server.port);
  return {
    HOST: "127.0.0.1",
    NITRO_HOST: "127.0.0.1",
    PORT: port,
    NITRO_PORT: port,
    // Where the app finds the config and what was gathered.
    DIVINATION_ROOT: ctx.root,
    // How long the server waits for a request in hand (a review on its way to GitHub)
    // before it closes the connection. A job in hand is waited for without limit, below.
    SERVER_SHUTDOWN_TIMEOUT: "60",
  };
}

/**
 * `serve` runs the built dashboard until it is stopped: the page on 127.0.0.1, the
 * live-update timer if it was left on, and the page's buttons. It runs what `pnpm build`
 * last built; while working on the dashboard itself, `pnpm dev` is the one to run.
 */
export function serveCommand(getCtx: () => Context): Command {
  return {
    summary: "serve: run the built dashboard on 127.0.0.1 (run pnpm build first)",
    async run() {
      const ctx = getCtx();
      const entry = builtServer(ctx.root);
      if (!existsSync(entry)) {
        console.log("the app is not built: run pnpm build");
        return 1;
      }
      Object.assign(process.env, serverEnv(ctx));

      // The timer starts with the server, not with the first visit. The built server
      // finds this same runtime, which is kept where both can reach it.
      const held = runtime();

      // Asked to stop: the timer stops at once, and the process goes when nothing is in
      // hand. A running update, Claude call, fix or review on its way to GitHub finishes first,
      // and its answer has a moment to reach the page.
      const stop = () => {
        held.close();
        whenSettled(
          () => held.busy(),
          () => process.exit(0),
        );
      };
      process.once("SIGTERM", stop);
      process.once("SIGINT", stop);

      await import(pathToFileURL(entry).href);
      console.log(`http://127.0.0.1:${ctx.config.server.port}`);
      if (!held.status().live) {
        console.log("live updates are paused; press Start on the page to resume");
      }
      return new Promise<number>(() => {}); // runs until the process is stopped
    },
  };
}
