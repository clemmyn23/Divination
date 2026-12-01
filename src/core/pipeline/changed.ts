import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { renderSite } from "../../render/site.ts";
import type { Context } from "../platform/types.ts";
import type { Source } from "./types.ts";

const stamp = (ctx: Context) => join(ctx.paths.out, "changed");

/**
 * Say that what the page shows has changed: something was gathered, ticked off, drafted,
 * fixed or posted. An open page sees the stamp move and asks for the page again. Whoever
 * changes what the page shows calls this, whether it is the server or a command run by
 * hand, which is how a page hears of a change made outside the server.
 *
 * Until the old page is retired this also redraws its file, which is how that page hears.
 */
export function markChanged(ctx: Context, sources: Source<any>[]): void {
  renderSite(ctx, sources);
  mkdirSync(dirname(stamp(ctx)), { recursive: true });
  writeFileSync(stamp(ctx), `${ctx.now()}\n`);
}

/** When the page last changed, in epoch milliseconds; 0 if it never has. */
export function changedAt(ctx: Context): number {
  try {
    return statSync(stamp(ctx)).mtimeMs;
  } catch {
    return 0;
  }
}
