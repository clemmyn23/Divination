import assert from "node:assert/strict";
import { test } from "node:test";

import { settle } from "../../../test/helpers.ts";
import { ctx, app, req, json } from "./server.harness.ts";

test("status reports the timer, the page and the jobs", async () => {
  const { status, body } = await json(req("GET", "/api/status"));
  assert.equal(status, 200);
  assert.deepEqual(Object.keys(body).toSorted(), [
    "changedAt",
    "feeds",
    "fix",
    "job",
    "lastJob",
    "live",
    "nextTickAt",
    "renderedAt",
    "sources",
    "startedAt",
  ]);
  assert.deepEqual(
    body.sources.map((x: { id: string; title: string; state: string }) => [x.id, x.title, x.state]),
    [["fake", "Fake", "ok"]],
  );
  assert.equal(body.startedAt, ctx.now());
  assert.deepEqual(
    [body.live, body.nextTickAt, body.job, body.lastJob, body.fix],
    [true, null, null, null, null],
  );
});

test("pause and start through the API", async () => {
  assert.equal((await json(req("POST", "/api/live", { body: '{"on":false}' }))).body.live, false);
  const started = await json(req("POST", "/api/live", { body: '{"on":true}' }));
  assert.equal(started.body.live, true);
  assert.equal(typeof started.body.nextTickAt, "number");
  assert.equal((await app.handle(req("POST", "/api/live", { body: '{"on":"yes"}' }))).status, 400);
});

test("refresh now runs a tick as a job and re-renders the page", async () => {
  const before = (await json(req("GET", "/api/status"))).body.renderedAt;
  assert.equal((await app.handle(req("POST", "/api/tick"))).status, 202);
  await settle();
  const after = (await json(req("GET", "/api/status"))).body;
  assert.deepEqual([after.job, after.lastJob.name, after.lastJob.ok], [null, "tick", true]);
  assert.ok(after.renderedAt > before);
});
