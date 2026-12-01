import assert from "node:assert/strict";
import { test } from "node:test";

import { settle } from "../../../test/helpers.ts";
import { app, runs, exec, timers, req } from "./runtime.harness.ts";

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
