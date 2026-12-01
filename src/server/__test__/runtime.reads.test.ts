import assert from "node:assert/strict";
import { test } from "node:test";

import { settle } from "../../../test/helpers.ts";
import { timers, req, feeding } from "./runtime.harness.ts";

test("Refresh now asks Claude for a hand-fed source after its plain refresh; the timer does not, with no interval set", async () => {
  const f = feeding({ claudeReads: { onRefresh: true, throttleMinutes: 0 } }, async () => ({
    n: 1,
  }));
  assert.equal((await f.app.handle(req("POST", "/api/tick"))).status, 202);
  await settle();
  assert.equal(f.asked(), 1);
  const log = JSON.parse((await f.app.handle(req("GET", "/api/activity"))).body).lines.map(
    (l: { text: string }) => l.text,
  );
  assert.ok(
    log.findIndex((t: string) => t.startsWith("Refresh finished")) <
      log.indexOf("Fake: asking Claude to read it…"),
  );
  assert.equal(JSON.parse((await f.app.handle(req("GET", "/api/status"))).body).lastJob.ok, true);

  await f.app.handle(req("POST", "/api/live", { body: '{"on":true}' }));
  timers.fire();
  await settle();
  assert.equal(f.asked(), 1); // with no throttle at all, so this is the timer's own rule
});

test("with the setting off, Refresh now never asks Claude", async () => {
  const f = feeding({}, async () => ({ n: 1 }));
  await f.app.handle(req("POST", "/api/tick"));
  await settle();
  assert.equal(f.asked(), 0);
});

test("a Claude read that fails is what the refresh reports, though the plain refresh went through", async () => {
  const f = feeding({ claudeReads: { onRefresh: true } }, async () => {
    throw new Error("claude failed: Failed to authenticate");
  });
  await f.app.handle(req("POST", "/api/tick"));
  await settle();
  const status = JSON.parse((await f.app.handle(req("GET", "/api/status"))).body);
  assert.deepEqual(
    [status.lastJob.ok, status.lastJob.error],
    [false, "Fake: claude failed: Failed to authenticate"],
  );
  assert.equal(status.sources[0].state, "failed");
  assert.equal(status.sources[0].error, "claude failed: Failed to authenticate");
});

// The timer can have Claude read a source too, when it was given an interval

test("with an interval set, the timer has Claude read that source after its plain refresh, and not again before it is due", async () => {
  const f = feeding({ claudeReads: { everyMinutes: { fake: 30 } } }, async () => ({ n: 1 }));
  await f.app.handle(req("POST", "/api/live", { body: '{"on":true}' })); // going live ticks at once
  await settle();
  assert.equal(f.asked(), 1);
  const log = JSON.parse((await f.app.handle(req("GET", "/api/activity"))).body).lines.map(
    (l: { text: string }) => l.text,
  );
  assert.ok(
    log.findIndex((t: string) => t.startsWith("Refresh finished")) <
      log.indexOf("Fake: asking Claude to read it…"),
  );
  assert.equal(JSON.parse((await f.app.handle(req("GET", "/api/status"))).body).lastJob.ok, true);

  timers.fire(); // the next tick, with no time gone by
  await settle();
  assert.equal(f.asked(), 1);
});

test("outside working hours the timer collects nothing, and does not ask Claude either", async () => {
  const f = feeding(
    { claudeReads: { everyMinutes: { fake: 30 } }, tick: { days: [] } },
    async () => ({ n: 1 }),
  );
  await f.app.handle(req("POST", "/api/live", { body: '{"on":true}' }));
  await settle();
  assert.equal(f.asked(), 0);
});

test("a timed Claude read that fails is what the tick reports", async () => {
  const f = feeding({ claudeReads: { everyMinutes: { fake: 30 } } }, async () => {
    throw new Error("claude failed: Failed to authenticate");
  });
  await f.app.handle(req("POST", "/api/live", { body: '{"on":true}' }));
  await settle();
  const status = JSON.parse((await f.app.handle(req("GET", "/api/status"))).body);
  assert.deepEqual(
    [status.lastJob.ok, status.lastJob.error],
    [false, "Fake: claude failed: Failed to authenticate"],
  );
});
