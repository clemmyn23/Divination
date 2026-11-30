import assert from "node:assert/strict";
import { test } from "node:test";

import { settle } from "../../../test/helpers.ts";
import { app, runs, req, json } from "./server.harness.ts";

test("an enrich press runs once, then the page is re-rendered", async () => {
  assert.equal(
    (
      await app.handle(
        req("POST", "/api/enrich", { body: '{"enricher":"fake-enricher","key":"a"}' }),
      )
    ).status,
    202,
  );
  await settle();
  assert.deepEqual(
    runs.map((r) => r.map((i) => i.key)),
    [["a"]],
  );
  const status = (await json(req("GET", "/api/status"))).body;
  assert.deepEqual(
    [status.job, status.lastJob.name, status.lastJob.ok],
    [null, "enrich:fake-enricher:a", true],
  );
  assert.ok(status.renderedAt > 0);
});

test("a second press while one is running is refused", async () => {
  assert.equal(
    (
      await app.handle(
        req("POST", "/api/enrich", { body: '{"enricher":"slow-enricher","key":"a"}' }),
      )
    ).status,
    202,
  );
  assert.equal((await app.handle(req("POST", "/api/tick"))).status, 409);
  assert.equal(
    (
      await app.handle(
        req("POST", "/api/enrich", { body: '{"enricher":"fake-enricher","key":"a"}' }),
      )
    ).status,
    409,
  );
  await settle();
  assert.equal(runs.length, 0);
  assert.equal((await json(req("GET", "/api/status"))).body.job.name, "enrich:slow-enricher:a");
});

test("a failing press is reported, not thrown", async () => {
  assert.equal(
    (await app.handle(req("POST", "/api/enrich", { body: '{"enricher":"nope","key":"a"}' })))
      .status,
    202,
  );
  await settle();
  assert.match((await json(req("GET", "/api/status"))).body.lastJob.error, /unknown enricher nope/);
});
