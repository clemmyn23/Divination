import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { beforeEach, test } from "node:test";

import {
  NOW,
  captureLog,
  contextWith,
  fakeExec,
  fakeSource,
  sourceWith,
} from "../../../../test/helpers.ts";
import { changedAt } from "../../../core/pipeline/changed.ts";
import { pageModelFor } from "../../../core/pipeline/model.ts";
import type { EnrichItem, Source } from "../../../core/pipeline/types.ts";
import type { Context } from "../../../core/platform/types.ts";
import { tick, tickCommand } from "../tick.ts";

let ctx: Context;
let collects: number;
let counting: Source<any>;

beforeEach(() => {
  ctx = contextWith({ sources: ["fake"] });
  collects = 0;
  counting = fakeSource({
    collect: async () => {
      collects++;
      return {};
    },
  });
});

function placeLock(c: Context, ageMs: number) {
  mkdirSync(dirname(c.paths.lock), { recursive: true });
  writeFileSync(c.paths.lock, "");
  const at = new Date(c.now() - ageMs);
  utimesSync(c.paths.lock, at, at);
}

test("outside working hours nothing is collected", async () => {
  const saturday = contextWith({}, { now: () => Date.parse("2026-11-27T22:00:00Z") }); // Saturday 09:00 in Sydney
  assert.equal(await tick(saturday, [counting]), "outside-hours");
  assert.equal(collects, 0);
});

test("force runs anyway", async () => {
  const saturday = contextWith({}, { now: () => Date.parse("2026-11-27T22:00:00Z") });
  assert.equal(await tick(saturday, [counting], { force: true }), "ran");
  assert.equal(collects, 1);
});

test("a tick collects, renders, logs and clears the lock", async () => {
  assert.equal(await tick(ctx, [counting]), "ran");
  assert.equal(collects, 1);
  assert.ok(changedAt(ctx) > 0); // an open page is told to look again
  assert.ok(!existsSync(ctx.paths.lock));
  const line = JSON.parse(readFileSync(join(ctx.paths.logs, "ticks.jsonl"), "utf8").trim());
  assert.deepEqual(line.sources, { fake: true });
  assert.equal(line.at, NOW);
  assert.equal(typeof line.ms, "number");
});

test("a failing source is logged as failing and the tick still finishes", async () => {
  const failing = fakeSource({
    collect: async () => {
      throw new Error("host unreachable");
    },
  });
  assert.equal(await tick(ctx, [failing]), "ran");
  const line = JSON.parse(readFileSync(join(ctx.paths.logs, "ticks.jsonl"), "utf8").trim());
  assert.deepEqual(line.sources, { fake: false });
  assert.deepEqual(pageModelFor(ctx, [failing]).sections[0].errors, ["host unreachable"]);
});

test("a tick never calls the LLM", async () => {
  const exec = fakeExec({});
  const c = contextWith({ sources: ["fake"] }, { exec });
  const runs: EnrichItem[][] = [];
  const withEnricher = sourceWith(c, {
    id: "fake-enricher",
    items: () => [{ key: "a", hash: "hash-a", input: 1 }],
    run: async (items) => {
      runs.push(items);
      return {};
    },
  });
  assert.equal(await tick(c, [withEnricher]), "ran");
  assert.equal(runs.length, 0);
  assert.ok(!exec.calls.some((call) => call[0] === "claude"));
});

test("a fresh lock blocks", async () => {
  placeLock(ctx, 60_000);
  assert.equal(await tick(ctx, [counting]), "locked");
  assert.equal(collects, 0);
  assert.ok(existsSync(ctx.paths.lock)); // it is someone else's lock; leave it
});

test("stale lock is ignored", async () => {
  placeLock(ctx, 11 * 60_000);
  assert.equal(await tick(ctx, [counting]), "ran");
  assert.ok(!existsSync(ctx.paths.lock));
});

test("the lock is cleared when the page cannot be told of the change", async () => {
  // A folder where the stamp should be: it cannot be written.
  mkdirSync(join(ctx.paths.out, "changed"), { recursive: true });
  await assert.rejects(tick(ctx, [fakeSource({ collect: async () => ({}) })]));
  assert.ok(!existsSync(ctx.paths.lock));
});

test("a source whose panel throws no longer fails the tick: the page shows the error instead", async () => {
  const broken = fakeSource({
    collect: async () => ({}),
    model: () => {
      throw new Error("bad panel");
    },
  });
  assert.equal(await tick(ctx, [broken]), "ran");
  assert.deepEqual(pageModelFor(ctx, [broken]).sections[0].errors, [
    "could not draw this panel: bad panel",
  ]);
});

test("the tick command says what happened", async () => {
  const out = captureLog();
  try {
    assert.equal(await tickCommand(() => ctx, [counting]).run([]), 0);
    const saturday = contextWith(
      { sources: ["fake"] },
      { now: () => Date.parse("2026-11-27T22:00:00Z") },
    );
    assert.equal(await tickCommand(() => saturday, [counting]).run([]), 0);
    assert.equal(await tickCommand(() => saturday, [counting]).run(["--force"]), 0);
  } finally {
    out.restore();
  }
  assert.deepEqual(out.lines, ["ran", "outside-hours", "ran"]);
});

test("a refresh is logged when it starts and when it ends, saying how it was started and how it went", async () => {
  const logged: [string, Record<string, unknown>][] = [];
  const ctx = contextWith(
    { sources: ["fake"] },
    { log: (event, fields) => logged.push([event, { ...(fields as object) }]) },
  );
  assert.equal(await tick(ctx, [fakeSource()], { force: true }), "ran");
  const events = logged.map(([event]) => event);
  assert.deepEqual([events[0], events.at(-1)], ["tick-start", "tick"]);
  assert.deepEqual(logged[0][1], { forced: true });
  assert.equal(logged.at(-1)![1].result, "ran");
  assert.equal(typeof logged.at(-1)![1].ms, "number");
});

test("outside working hours nothing is collected, but the page is redrawn so its dates and staleness stay true", async () => {
  const saturday = contextWith(
    { sources: ["fake"] },
    { now: () => Date.parse("2026-11-27T23:00:00Z") },
  ); // Saturday 10:00 in Sydney
  let collected = 0;
  const source = fakeSource({
    collect: async () => {
      collected++;
      return {};
    },
  });
  assert.equal(changedAt(saturday), 0);
  assert.equal(await tick(saturday, [source]), "outside-hours");
  assert.equal(collected, 0);
  // The page is still told to look again, so its date line moves on with the day.
  assert.ok(changedAt(saturday) > 0);
  assert.equal(pageModelFor(saturday, [source]).today, "Saturday 28 November");
});
