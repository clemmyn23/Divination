import assert from "node:assert/strict";
import { test } from "node:test";

import { LIVE, page } from "./app.harness.ts";

// Live updates

test("while live the button offers Pause and the status says when the next update is", async () => {
  const p = page(null);
  await p.finishParsing();
  assert.equal(p.liveToggle.textContent, "Pause");
  assert.match(p.liveStatus.textContent, /^next update \d\d:\d\d$/);
  assert.deepEqual(
    p.server.requests.map((r) => [r.method, r.url]),
    [["GET", "/api/status"]],
  );
  assert.deepEqual(
    p.intervals.map((i) => i.ms),
    [3000, 1000],
  ); // the slow poll, and a fast one for while something is running
});

test("while paused the button offers Start", async () => {
  const p = page(null, { status: { ...LIVE, live: false, nextTickAt: null } });
  await p.finishParsing();
  assert.deepEqual([p.liveToggle.textContent, p.liveStatus.textContent], ["Start", "paused"]);
});

test("pressing Pause tells the server, with the page's token, and the page follows", async () => {
  const p = page(null);
  await p.finishParsing();
  await p.click(p.liveToggle);
  assert.deepEqual(p.posts(), [
    {
      url: "/api/live",
      method: "POST",
      headers: { "content-type": "application/json", "x-divination-token": "tok" },
      body: { on: false },
    },
  ]);
  assert.deepEqual([p.liveToggle.textContent, p.liveStatus.textContent], ["Start", "paused"]);

  await p.click(p.liveToggle);
  assert.deepEqual(p.posts()[1].body, { on: true });
  assert.equal(p.liveToggle.textContent, "Pause");
});

test("Refresh now asks for an update", async () => {
  const p = page(null);
  await p.finishParsing();
  await p.click(p.refreshNow);
  assert.deepEqual(
    p.posts().map((r) => [r.url, r.headers["x-divination-token"]]),
    [["/api/tick", "tok"]],
  );
});

test("the status follows the running job", async () => {
  const p = page(null, { status: { ...LIVE, job: { name: "tick", startedAt: 1 } } });
  await p.finishParsing();
  assert.equal(p.liveStatus.textContent, "updating…");
  assert.equal(p.refreshNow.disabled, true);

  p.server.status = { ...LIVE, job: { name: "enrich:pr-review:o/r#1@aaa111", startedAt: 1 } };
  await p.poll();
  assert.equal(p.liveStatus.textContent, "asking Claude…");
  assert.equal(p.summarise.disabled, true); // the button the call is for is its Stop button; the others wait
});

test("a failed job shows its error", async () => {
  const lastJob = {
    name: "enrich:pr-review:x",
    ok: false,
    error: "claude failed: Failed to authenticate",
    finishedAt: 5,
  };
  const p = page(null, { status: { ...LIVE, lastJob } });
  await p.finishParsing();
  assert.equal(p.liveStatus.textContent, "failed: claude failed: Failed to authenticate");
  assert.equal(p.draft.disabled, false);
});

// Reloading

test("the page reloads itself when a newer page has been rendered, and only then", async () => {
  const p = page(null);
  await p.finishParsing();
  await p.poll();
  assert.equal(p.reloads, 0);

  p.server.status = { ...LIVE, renderedAt: 200 };
  await p.poll();
  assert.equal(p.reloads, 1);
});

test("the page reloads itself when the server has restarted, to pick up its new token", async () => {
  const p = page(null);
  await p.finishParsing();
  await p.poll();
  assert.equal(p.reloads, 0);

  p.server.status = { ...LIVE, startedAt: 60 };
  await p.poll();
  assert.equal(p.reloads, 1);
});

// No server

test("opened as a file, or with the server down, every server button is off and the page says why", async () => {
  const p = page(null, { status: null });
  await p.finishParsing();
  assert.equal(p.liveStatus.textContent, "server not running");
  assert.deepEqual(
    [p.liveToggle.disabled, p.refreshNow.disabled, p.draft.disabled],
    [true, true, true],
  );
  assert.equal(p.toggle.disabled, false); // the theme toggle needs no server

  await p.click(p.draft);
  await p.click(p.liveToggle);
  assert.equal(p.posts().length, 0);
});

test("the buttons come back when the server does", async () => {
  const p = page(null, { status: null });
  await p.finishParsing();
  p.server.status = LIVE;
  await p.poll();
  assert.deepEqual(
    [p.liveToggle.disabled, p.refreshNow.disabled, p.draft.disabled],
    [false, false, false],
  );
  assert.equal(p.liveToggle.textContent, "Pause");
});
