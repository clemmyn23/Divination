import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import { readEnvelope } from "../core/pipeline/sources.ts";
import type { Source } from "../core/pipeline/types.ts";
import { buildView } from "../core/pipeline/view.ts";
import type { Context } from "../core/platform/types.ts";
import { renderPage } from "./page.ts";

/** Write a page atomically, creating its folder if needed. */
export function writePage(path: string, html: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, html);
  renameSync(tmp, path);
}

/** The page as it stands right now, drawn from the saved envelopes. Writes nothing. */
export function pageHtml(ctx: Context, sources: Source<any>[]): string {
  return renderPage({
    view: buildView(ctx, sources),
    entries: sources.map((source) => ({ source, envelope: readEnvelope(source, ctx) })),
  });
}

/** Render the page from the saved envelopes and write it to `out/site/index.html`. Returns its path. */
export function renderSite(ctx: Context, sources: Source<any>[]): string {
  writePage(ctx.paths.site, pageHtml(ctx, sources));
  return ctx.paths.site;
}
