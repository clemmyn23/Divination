import { statSync } from "node:fs";

import { readDropped, writeJson } from "../platform/store.ts";
import type { Context } from "../platform/types.ts";
import { errorMessage } from "../util/text.ts";
import { transportOf } from "./reads.ts";
import { readEnvelope } from "./sources.ts";
import type { Envelope, Source } from "./types.ts";

/** The source's data and when it was gathered. Inbox data is as old as the file it came from. */
async function gather(source: Source<any>, ctx: Context): Promise<{ data: unknown; at: number }> {
  if (transportOf(ctx.config, source.id) !== "inbox") {
    return { data: await source.collect(ctx), at: ctx.now() };
  }
  const path = ctx.paths.inbox(source.id);
  const dropped = readDropped(path, "inbox file");
  if (dropped === undefined || dropped === null) {
    throw new Error("inbox file missing");
  }
  return {
    data: source.fromInbox ? source.fromInbox(dropped, ctx) : dropped,
    at: Math.round(statSync(path).mtimeMs),
  };
}

/**
 * Collect one source and write its envelope. This never throws for a source's own
 * failure: the last good data is kept and the error is recorded beside it.
 */
export async function collectSource(source: Source<any>, ctx: Context): Promise<Envelope<unknown>> {
  const previous = readEnvelope(source, ctx);
  const now = ctx.now();
  const started = performance.now();
  ctx.log("collect-start", { source: source.id });

  let envelope: Envelope<unknown>;
  try {
    const { data, at } = await gather(source, ctx);
    const problems = source.validate(data);
    if (problems.length > 0) {
      throw new Error(problems.join("; "));
    }
    envelope = { source: source.id, ok: true, collectedAt: at, attemptedAt: now, data };
  } catch (e) {
    envelope = {
      source: source.id,
      ok: false,
      error: errorMessage(e),
      collectedAt: previous.collectedAt,
      attemptedAt: now,
      data: previous.data,
    };
  }

  writeJson(ctx.paths.data(source.id), envelope);
  ctx.log("collect", {
    source: source.id,
    ok: envelope.ok,
    ms: Math.round(performance.now() - started),
    at: envelope.collectedAt,
    ...(envelope.error ? { error: envelope.error } : {}),
  });
  return envelope;
}

/** Collect every source. One failing source does not stop the others. */
export function collectAll(sources: Source<any>[], ctx: Context): Promise<Envelope<unknown>[]> {
  return Promise.all(sources.map((source) => collectSource(source, ctx)));
}
