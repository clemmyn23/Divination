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
import type { Context } from "../../core/platform/types.ts";
import { createApp } from "../server.ts";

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
