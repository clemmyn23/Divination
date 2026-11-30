import assert from "node:assert/strict";
import { test } from "node:test";

import { LIVE, page, type Status } from "./app.harness.ts";

// Fixing a PR

const FIXING_ALL: Status = {
  ...LIVE,
  job: { name: "fix:all", startedAt: 1 },
  fix: { key: "o/r#8", index: 2, total: 14, stopping: false },
};

test("a Fix button asks the server to fix exactly that PR and shows it is working", async () => {
  const p = page(null);
  await p.finishParsing();
  await p.click(p.fix);
  assert.deepEqual(p.posts(), [
    {
      url: "/api/fix",
      method: "POST",
      headers: { "content-type": "application/json", "x-divination-token": "tok" },
      body: { key: "o/r#8" },
    },
  ]);
  assert.equal(p.fix.textContent, "Fixing…");
  assert.equal(p.fix.disabled, true);
});

test("Fix all asks for all", async () => {
  const p = page(null);
  await p.finishParsing();
  await p.click(p.fixAll);
  assert.deepEqual(
    p.posts().map((r) => [r.url, r.body]),
    [["/api/fix", { key: "all" }]],
  );
});

test("nothing asks for a fix unless a Fix button is pressed", async () => {
  const p = page(null);
  await p.finishParsing();
  await p.poll();
  await p.click(p.refreshNow);
  await p.click(p.liveToggle);
  await p.click(p.toggle);
  await p.click(p.draft);
  await p.click(p.tick);
  assert.ok(!p.server.requests.some((r) => r.url.startsWith("/api/fix")));
});

test("while a fix runs, the status line says which PR and how far", async () => {
  const all = page(null, { status: FIXING_ALL });
  await all.finishParsing();
  assert.equal(all.liveStatus.textContent, "fixing o/r#8, 2 of 14");

  const one = page(null, {
    status: {
      ...LIVE,
      job: { name: "fix:o/r#8", startedAt: 1 },
      fix: { key: "o/r#8", index: 1, total: 1, stopping: false },
    },
  });
  await one.finishParsing();
  assert.equal(one.liveStatus.textContent, "fixing o/r#8");
  assert.deepEqual(
    [one.fix.disabled, one.fixAll.disabled, one.fixAll.textContent],
    [true, true, "Fix all"],
  );
});

test("while Fix all runs its button stops it, and the other Fix buttons wait", async () => {
  const p = page(null, { status: FIXING_ALL });
  await p.finishParsing();
  assert.deepEqual(
    [p.fixAll.textContent, p.fixAll.disabled, p.fix.disabled],
    ["Stop after this one", false, true],
  );

  p.server.status = { ...FIXING_ALL, fix: { ...FIXING_ALL.fix!, stopping: true } }; // what the server answers once asked
  await p.click(p.fixAll);
  assert.deepEqual(
    p.posts().map((r) => [r.url, r.body]),
    [["/api/fix/stop", {}]],
  );
  assert.deepEqual([p.fixAll.textContent, p.fixAll.disabled], ["Stopping after this one…", true]);

  // When it is over, the button is itself again.
  p.server.status = { ...LIVE, lastJob: { name: "fix:all", ok: true, finishedAt: 9 } };
  await p.poll();
  assert.deepEqual(
    [p.fixAll.textContent, p.fixAll.disabled, p.fix.disabled],
    ["Fix all", false, false],
  );
});

test("when the server is busy a Fix button says so and can be pressed again", async () => {
  const p = page(null);
  await p.finishParsing();
  p.server.postStatus = 409;
  await p.click(p.fix);
  assert.equal(p.liveStatus.textContent, "busy, try again in a moment");
  assert.deepEqual([p.fix.textContent, p.fix.disabled], ["Fix", false]);
});

test("with the server gone the Fix buttons cannot be pressed", async () => {
  const p = page(null, { status: null });
  await p.finishParsing();
  assert.deepEqual([p.fix.disabled, p.fixAll.disabled], [true, true]);
});
