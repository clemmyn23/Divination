import assert from "node:assert/strict";
import { existsSync, mkdirSync } from "node:fs";
import { test } from "node:test";

import { contextWith, fakeExec, fakeSource, fakeTimers, settle } from "../../../test/helpers.ts";
import { createApp } from "../server.ts";
import { exec, req, fixApp } from "./server.harness.ts";

test("a fix press starts a job named for its PR, and a second press while it runs is refused", async () => {
  const f = fixApp();
  assert.equal((await f.post("/api/fix", '{"key":"o/r#8"}')).status, 202);
  await settle();
  assert.equal(f.status().job!.name, "fix:o/r#8");
  assert.deepEqual(f.status().fix, { key: "o/r#8", index: 1, total: 1, stopping: false });
  assert.equal((await f.post("/api/fix", '{"key":"o/r#9"}')).status, 409);
  await f.letGo();
  assert.deepEqual(f.fixed, ["o/r#8"]);
  assert.equal(f.status().job, null);
  assert.equal(f.status().fix, null);
  assert.deepEqual([f.status().lastJob!.name, f.status().lastJob!.ok], ["fix:o/r#8", true]);
});

test("the fix key must be a PR key or all", async () => {
  const f = fixApp();
  for (const body of [
    "{}",
    '{"key":7}',
    '{"key":"all; rm"}',
    '{"key":"o/r"}',
    `{"key":"o/r#${"1".repeat(400)}"}`,
  ]) {
    assert.equal((await f.post("/api/fix", body)).status, 400, body);
  }
  assert.deepEqual(f.fixed, []);
});

test("a fix needs the page's token and the right host", async () => {
  const f = fixApp();
  const body = '{"key":"o/r#8"}';
  assert.equal(
    (
      await f.app.handle(
        req("POST", "/api/fix", { headers: { "x-divination-token": "wrong" }, body }),
      )
    ).status,
    403,
  );
  assert.equal(
    (await f.app.handle(req("POST", "/api/fix", { headers: { host: "evil.example.com" }, body })))
      .status,
    403,
  );
  assert.equal((await f.app.handle(req("GET", "/api/fix"))).status, 405);
  assert.equal(
    (
      await f.app.handle(
        req("POST", "/api/fix/stop", { headers: { "x-divination-token": "wrong" } }),
      )
    ).status,
    403,
  );
  assert.deepEqual(f.fixed, []);
});

test("status says which PR a Fix all is on, and it can be stopped after the PR in hand", async () => {
  const f = fixApp();
  assert.equal((await f.post("/api/fix", '{"key":"all"}')).status, 202);
  await settle();
  assert.deepEqual(f.status().fix, { key: "o/r#8", index: 1, total: 2, stopping: false });

  const stopped = await f.post("/api/fix/stop"); // answered while the job runs, not refused as busy
  assert.equal(stopped.status, 200);
  assert.deepEqual(stopped.body.fix, { key: "o/r#8", index: 1, total: 2, stopping: true });

  await f.letGo();
  assert.deepEqual(f.fixed, ["o/r#8"]); // the second was skipped
  assert.equal(f.status().job, null);
  assert.equal(f.status().fix, null);

  // The next Fix all is not stopped by the last one's request.
  await f.post("/api/fix", '{"key":"all"}');
  await settle();
  await f.letGo();
  await f.letGo();
  assert.deepEqual(f.fixed, ["o/r#8", "o/r#8", "o/r#9"]);
});

test("stop with nothing to stop is refused", async () => {
  const f = fixApp();
  assert.equal((await f.post("/api/fix/stop")).status, 409);
  await f.post("/api/fix", '{"key":"o/r#8"}'); // a single fix is never cut short
  await settle();
  assert.equal((await f.post("/api/fix/stop")).status, 409);
  await f.letGo();
});

test("worktrees left by a killed run are swept when the server starts", async () => {
  const c = contextWith(
    { sources: ["fake"], github: { fix: { clones: { "o/r": "/work/monolith" } } } },
    { exec },
  );
  const stray = `${c.paths.out}/fix/work/o-r-3`;
  mkdirSync(stray, { recursive: true });
  createApp(c, [fakeSource()], "tok", fakeTimers());
  await settle();
  assert.ok(!existsSync(stray));
  assert.ok(exec.calls.some((call) => call.join(" ") === "git -C /work/monolith worktree prune")); // the clone forgets it

  // With nothing left behind, starting the server runs no git at all.
  const quiet = fakeExec({});
  createApp(
    contextWith({ sources: ["fake"] }, { exec: quiet }),
    [fakeSource()],
    "tok",
    fakeTimers(),
  );
  await settle();
  assert.deepEqual(quiet.calls, []);
});
