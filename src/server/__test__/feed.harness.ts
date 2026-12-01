import { NOW, contextWith, fakeSource } from "../../../test/helpers.ts";
import type { Source } from "../../core/pipeline/types.ts";
import type { Context } from "../../core/platform/types.ts";

export const MINUTE = 60_000;

export function setup(local: object = {}) {
  let now = NOW;
  const logged: [string, Record<string, unknown>][] = [];
  const ctx = contextWith(
    {
      fake: { transport: "inbox" },
      other: { transport: "inbox" },
      claudeReads: { onRefresh: true },
      ...local,
    },
    { now: () => now, log: (event, fields) => logged.push([event, { ...(fields as object) }]) },
  );
  return {
    ctx,
    logged,
    events: () => logged.map(([event]) => event),
    wait: (ms: number) => (now += ms),
  };
}

/** A source whose Claude read answers `{ n }` and counts how often it was asked. */
export function fed(over: Partial<Source<any>> = {}) {
  const calls: Context[] = [];
  const source = fakeSource({
    feed: async (ctx) => {
      calls.push(ctx);
      return { n: calls.length };
    },
    fromInbox: (dropped) => {
      const n = (dropped as { n?: unknown }).n;
      if (typeof n !== "number") {
        throw new Error("fake inbox: n must be a number");
      }
      return { doubled: n * 2 };
    },
    model: (data: { doubled: number }) => [
      { id: "fake", title: "Fake", tint: "mint", kind: "fake", body: { doubled: data.doubled } },
    ],
    ...over,
  });
  return { source, calls };
}
