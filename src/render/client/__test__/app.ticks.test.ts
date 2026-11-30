import assert from "node:assert/strict";
import { test } from "node:test";

import { page } from "./app.harness.ts";

// Marking lines done

test("ticking a line tells the server which line and that it is now done, then the page reloads", async () => {
  const p = page(null);
  await p.finishParsing();
  await p.click(p.tick);
  assert.deepEqual(p.posts(), [
    {
      url: "/api/done",
      method: "POST",
      headers: { "content-type": "application/json", "x-divination-token": "tok" },
      body: { key: "pr:o/r#1@aaa111", done: true },
    },
  ]);
  assert.equal(p.reloads, 1);
});

test("ticking a done line takes the mark back", async () => {
  const p = page(null);
  p.tick.dataset.state = "done";
  await p.finishParsing();
  await p.click(p.tick);
  assert.deepEqual(p.posts()[0].body, { key: "pr:o/r#1@aaa111", done: false });
});

test("a tick the server refuses is given back, and ticks are off while the server is down", async () => {
  const p = page(null);
  await p.finishParsing();
  p.server.postStatus = 409;
  await p.click(p.tick);
  assert.equal(p.tick.disabled, false);
  assert.equal(p.reloads, 0);

  const down = page(null, { status: null });
  await down.finishParsing();
  assert.equal(down.tick.disabled, true);
  await down.click(down.tick);
  assert.equal(down.posts().length, 0);
});
