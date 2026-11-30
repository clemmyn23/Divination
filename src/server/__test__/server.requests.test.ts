import assert from "node:assert/strict";
import { test } from "node:test";

import { settle } from "../../../test/helpers.ts";
import { app, runs, exec, timers, req } from "./server.harness.ts";

test("bad bodies, unknown paths and wrong methods", async () => {
  assert.equal((await app.handle(req("POST", "/api/live", { body: "not json" }))).status, 400);
  assert.equal(
    (await app.handle(req("POST", "/api/live", { body: "x".repeat(10_001) }))).status,
    400,
  );
  assert.equal(
    (await app.handle(req("POST", "/api/enrich", { body: '{"enricher":"fake-enricher"}' }))).status,
    400,
  );
  assert.equal(
    (await app.handle(req("POST", "/api/enrich", { body: '{"enricher":7,"key":"a"}' }))).status,
    400,
  );
  assert.equal((await app.handle(req("GET", "/nope"))).status, 404);
  assert.equal((await app.handle(req("GET", "/api/tick"))).status, 405);
  assert.equal((await app.handle(req("DELETE", "/api/status"))).status, 405);
});

test("nothing the server does by itself calls the LLM", async () => {
  await app.handle(req("GET", "/"));
  await app.handle(req("POST", "/api/tick"));
  await app.handle(req("POST", "/api/live", { body: '{"on":true}' }));
  await settle();
  timers.fire();
  await settle();
  assert.equal(runs.length, 0);
  assert.ok(!exec.calls.some((call) => call[0] === "claude"));
});
