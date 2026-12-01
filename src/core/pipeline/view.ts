import { cacheGet } from "../platform/cache.ts";
import type { Context } from "../platform/types.ts";
import { readDone } from "./done.ts";
import { readEnvelope } from "./sources.ts";
import type { Source, View } from "./types.ts";

/**
 * What panels are drawn from: the clock, the config, and whatever enrichment is already
 * in the cache for the items each source has right now. Reading the cache never calls
 * an LLM.
 */
export function buildView(ctx: Context, sources: Source<any>[]): View {
  const enrich: View["enrich"] = {};
  for (const source of sources) {
    if (!source.enrichers || source.enrichers.length === 0) {
      continue;
    }
    const envelope = readEnvelope(source, ctx);
    if (envelope.data === null) {
      continue;
    }
    for (const enricher of source.enrichers) {
      for (const item of enricher.items(envelope.data, ctx)) {
        const output = cacheGet(ctx, enricher.id, item.hash);
        if (output !== undefined) {
          (enrich[enricher.id] ??= {})[item.key] = output;
        }
      }
    }
  }
  return { now: ctx.now(), config: ctx.config, enrich, done: readDone(ctx) };
}
