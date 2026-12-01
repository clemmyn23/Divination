import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { settle } from "../../../test/helpers.ts";
import { changedAt, markChanged } from "../../core/pipeline/changed.ts";
import { app, ctx, timers } from "./runtime.harness.ts";

// What each method does is tested through the request handler, which is a thin layer
// over the runtime (the `server.*.test.ts` files). These are about the runtime's own
// shape: what it answers, and what it tells an open page.

test("a press that changes nothing outside is answered with the status as it now is", () => {
  const said = app.runtime.setLive(false);
  assert.equal(said.ok, true);
  assert.deepEqual(said.ok && [said.started, said.status.live], [undefined, false]);
});

test("a press that starts a job is answered as it starts, and a second press is told it is busy", async () => {
  const first = app.runtime.enrich("slow-enricher", "a");
  assert.deepEqual(first.ok && [first.started, first.status.job?.name], [
    true,
    "enrich:slow-enricher:a",
  ]);
  assert.deepEqual(app.runtime.refresh(), { ok: false, code: 409, error: "busy" });
  assert.equal(app.runtime.busy(), true);
  app.runtime.stopEnrich();
  await settle();
});

test("a request that makes no sense is refused in plain words, whoever sends it", () => {
  assert.deepEqual(app.runtime.setLive("yes"), {
    ok: false,
    code: 400,
    error: '"on" must be true or false',
  });
  assert.deepEqual(app.runtime.fix("../x#1; rm -rf"), {
    ok: false,
    code: 400,
    error: '"key" must be a PR, as owner/repo#number, or "all"',
  });
  assert.deepEqual(app.runtime.setDone("", true), {
    ok: false,
    code: 400,
    error: '"key" must be a short string and "done" true or false',
  });
  assert.deepEqual(app.runtime.readNow("nope"), {
    ok: false,
    code: 400,
    error: '"source" must be a source that Claude reads',
  });
});

test("a review in the wrong shape is refused before anything is sent", async () => {
  const said = await app.runtime.postReview({ key: 7 });
  assert.deepEqual([said.ok, !said.ok && said.code], [false, 400]);
});

test("ticking a line off moves the page's stamp, which is what tells an open page to look again", async () => {
  assert.equal(app.runtime.status().changedAt, 0);
  assert.equal(app.runtime.setDone("k:1", true).ok, true);
  const first = app.runtime.status().changedAt;
  assert.ok(first > 0);
  await new Promise((resolve) => setTimeout(resolve, 5));
  app.runtime.setDone("k:1", false);
  assert.ok(app.runtime.status().changedAt > first);
});

test("a change made outside the server moves the same stamp", () => {
  assert.equal(changedAt(ctx), 0);
  markChanged(ctx);
  assert.ok(changedAt(ctx) > 0);
  assert.equal(app.runtime.status().changedAt, changedAt(ctx));
  assert.ok(existsSync(join(ctx.paths.out, "changed")));
});

test("the page as data comes from what was last gathered", () => {
  const view = app.runtime.view();
  assert.deepEqual(Object.keys(view), [
    "today",
    "attention",
    "staleAttention",
    "sections",
    "feeds",
    "drawnFrom",
  ]);
  assert.equal(view.today, "Wednesday 25 November");
});

test("the page says what it was drawn from: the stamp as it stood, and which server drew it", () => {
  markChanged(ctx);
  const { drawnFrom } = app.runtime.view();
  assert.ok(drawnFrom.changedAt > 0);
  assert.deepEqual(drawnFrom, {
    changedAt: changedAt(ctx),
    startedAt: app.runtime.status().startedAt,
  });
});

test("stopping the server stops the timer without forgetting that it was on", () => {
  app.runtime.start();
  assert.equal(timers.intervals.length, 1);
  app.runtime.close();
  assert.equal(timers.cleared, 1);
  assert.equal(app.runtime.status().nextTickAt, null);
  assert.equal(app.runtime.status().live, true);
  const saved = JSON.parse(readFileSync(join(ctx.paths.out, "state.json"), "utf8"));
  assert.equal(saved.live, true);
});
