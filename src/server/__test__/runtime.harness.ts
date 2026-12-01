import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { beforeEach } from "node:test";

import {
  contextWith,
  fakeExec,
  fakeSource,
  fakeTimers,
  settle,
  sourceWith,
} from "../../../test/helpers.ts";
import type { EnrichItem, Enricher } from "../../core/pipeline/types.ts";
import type { Source } from "../../core/pipeline/types.ts";
import type { Context } from "../../core/platform/types.ts";
import type { fixOne } from "../../sources/github/fix/run.ts";
import type { postReview } from "../../sources/github/review/post.ts";
import { isOwnHost, tokenMatches } from "../guard.ts";
import type { Timers } from "../live.ts";
import { type Answer, createRuntime } from "../runtime.ts";

interface Asked {
  method: string;
  path: string;
  headers: Record<string, string | undefined>;
  body: string;
}

const answered = (status: number, value: unknown) => ({ status, body: JSON.stringify(value) });

/**
 * A runtime, reached the way these tests have always reached the server: a path and a
 * JSON body in, a status and a JSON body out. It stands in for the app's edge: it makes
 * the two checks the middleware makes (the host, and the token on anything that acts),
 * then calls the runtime method that the server function for that path calls. The real
 * edge is tested end to end, in `e2e/`; what a method does is tested here.
 */
export function createApp(
  base: Context,
  sources: Source<any>[],
  token: string,
  timers?: Timers,
  deps: { fix?: typeof fixOne; post?: typeof postReview } = {},
) {
  const runtime = createRuntime(base, sources, timers, deps);
  const said = (answer: Answer) =>
    answer.ok
      ? answered(answer.started ? 202 : 200, answer.status)
      : answered(answer.code, { error: answer.error });

  async function handle(asked: Asked) {
    if (!isOwnHost(asked.headers.host)) {
      return answered(403, { error: "wrong host" });
    }
    if (asked.method === "POST" && !tokenMatches(asked.headers["x-divination-token"], token)) {
      return answered(403, { error: "missing or wrong token" });
    }
    const fields = (asked.body === "" ? {} : JSON.parse(asked.body)) as Record<string, unknown>;
    switch (asked.path) {
      case "/":
        return answered(200, runtime.view());
      case "/api/status":
        return answered(200, runtime.status());
      case "/api/activity":
        return answered(200, { lines: runtime.activity.lines() });
      case "/api/live":
        return said(runtime.setLive(fields.on));
      case "/api/tick":
        return said(runtime.refresh());
      case "/api/feed":
        return said(runtime.readNow(fields.source));
      case "/api/reads":
        return said(runtime.setReads(fields.source, fields.on));
      case "/api/done":
        return said(runtime.setDone(fields.key, fields.done));
      case "/api/enrich":
        return said(runtime.enrich(fields.enricher, fields.key, fields.again));
      case "/api/enrich/stop":
        return said(runtime.stopEnrich());
      case "/api/fix":
        return said(runtime.fix(fields.key));
      case "/api/fix/stop":
        return said(runtime.stopFix());
      case "/api/review/post": {
        const posted = await runtime.postReview(fields);
        return posted.ok
          ? answered(200, posted.posted)
          : answered(posted.code, { error: posted.error });
      }
      default:
        throw new Error(`a test asked for ${asked.path}, which nothing here answers`);
    }
  }

  return { handle, live: runtime.live, status: runtime.status, busy: runtime.busy, runtime };
}

export type App = ReturnType<typeof createApp>;

export let ctx: Context;

export let app: App;

export let runs: EnrichItem[][];

export let exec: ReturnType<typeof fakeExec>;

export let timers: ReturnType<typeof fakeTimers>;

beforeEach(() => {
  exec = fakeExec({});
  ctx = contextWith({ sources: ["fake"] }, { exec });
  runs = [];
  timers = fakeTimers();
  const enricher: Enricher<unknown> = {
    id: "fake-enricher",
    items: () => [{ key: "a", hash: "hash-a", input: 1 }],
    run: async (items) => {
      runs.push(items);
      return { a: "out-a" };
    },
  };
  const slow: Enricher<unknown> = {
    id: "slow-enricher",
    items: () => [{ key: "a", hash: "slow-a", input: 1 }],
    run: () => new Promise(() => {}), // never finishes during a test
  };
  const source = { ...sourceWith(ctx, enricher), enrichers: [enricher, slow] };
  app = createApp(ctx, [source], "tok", timers);
});

export const req = (
  method: string,
  path: string,
  over: { headers?: Record<string, string>; body?: string } = {},
) => ({
  method,
  path,
  headers: {
    host: "127.0.0.1:4815",
    ...(method === "POST" ? { "x-divination-token": "tok" } : {}),
    ...over.headers,
  },
  body: over.body ?? "",
});

export const json = async (r: ReturnType<typeof req>) => {
  const res = await app.handle(r);
  return { status: res.status, body: JSON.parse(res.body) };
};

// Refresh now can ask Claude to do the hand-fed reads

export function feeding(local: object, feed: () => Promise<unknown>) {
  const c = contextWith({ sources: ["fake"], fake: { transport: "inbox" }, ...local }, { exec });
  let asked = 0;
  const source = fakeSource({
    feed: () => {
      asked++;
      return feed();
    },
    fromInbox: (dropped) => dropped,
  });
  return { app: createApp(c, [source], "tok", timers), asked: () => asked };
}

// ---- Fixing a PR ----

/** An app whose GitHub source has two fixable PRs, with a fix that waits to be let go. */
export function fixApp(local: object = {}) {
  const c = contextWith({ sources: ["github"], ...local }, { exec: fakeExec({}) });
  const pr = (number: number) => ({
    key: `o/r#${number}`,
    repo: "o/r",
    number,
    title: `My change ${number}`,
    url: `https://git.example.com/o/r/pull/${number}`,
    headSha: `sha${number}`,
    createdAt: c.now() - 1000,
    updatedAt: c.now() - 1000,
    draft: false,
    additions: 1,
    deletions: 1,
    ci: "fail",
    review: "none",
    conflicts: false,
    unanswered: 0,
    waits: { on: "fix", reasons: ["CI failing"] },
    fix: { can: true, spent: false },
  });
  const data = { login: "me", prs: [], mine: [pr(8), pr(9)] };
  mkdirSync(dirname(c.paths.data("github")), { recursive: true });
  writeFileSync(
    c.paths.data("github"),
    JSON.stringify({
      source: "github",
      ok: true,
      collectedAt: c.now(),
      attemptedAt: c.now(),
      data,
    }),
  );
  const fixed: string[] = [];
  const release: (() => void)[] = [];
  const fix = (_ctx: Context, key: string) =>
    new Promise<{ key: string; outcome: "pushed"; text: string }>((resolve) => {
      fixed.push(key);
      release.push(() => resolve({ key, outcome: "pushed", text: "done" }));
    });
  const fixing = createApp(
    c,
    [fakeSource({ id: "github", collect: async () => data })],
    "tok",
    fakeTimers(),
    { fix },
  );
  const post = async (path: string, body = "") => {
    const res = await fixing.handle(req("POST", path, { body }));
    return { status: res.status, body: JSON.parse(res.body) };
  };
  const letGo = async () => {
    release.shift()!();
    await settle();
  };
  return { ctx: c, app: fixing, fixed, post, letGo, status: () => fixing.status() };
}
