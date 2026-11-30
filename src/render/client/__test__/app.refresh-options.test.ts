import assert from "node:assert/strict";
import { test } from "node:test";

import { LIVE, page } from "./app.harness.ts";

// Refresh options: what Refresh now has Claude read, and reading one source now

const FEEDS = [{ id: "fake", title: "Fake", onRefresh: true, everyMinutes: 30 }];

test("the cog opens the refresh options and Close closes them, with or without the server", async () => {
  for (const status of [LIVE, null]) {
    const p = page(null, { status });
    await p.finishParsing();
    await p.click(p.optionsOpen);
    assert.equal(p.options.open, true);
    await p.click(p.optionsClose);
    assert.equal(p.options.open, false);
  }
});

test("each switch shows what the server says Refresh now reads", async () => {
  const on = page(null, { status: { ...LIVE, feeds: FEEDS } });
  await on.finishParsing();
  assert.deepEqual([on.reads.checked, on.reads.disabled], [true, false]);

  const off = page(null, { status: { ...LIVE, feeds: [{ ...FEEDS[0], onRefresh: false }] } });
  await off.finishParsing();
  assert.equal(off.reads.checked, false);
});

test("flipping a switch tells the server, and a switch the server refuses flips back", async () => {
  const p = page(null, { status: { ...LIVE, feeds: FEEDS } });
  await p.finishParsing();

  p.reads.checked = false; // as a click on it does
  await p.changed(p.reads);
  assert.deepEqual(p.posts().at(-1), {
    url: "/api/reads",
    method: "POST",
    headers: { "content-type": "application/json", "x-divination-token": "tok" },
    body: { source: "fake", on: false },
  });
  assert.equal(p.reads.checked, false);
  await p.poll();
  assert.equal(p.reads.checked, false); // the server remembers

  p.server.readsStatus = 400;
  p.reads.checked = true;
  await p.changed(p.reads);
  assert.equal(p.reads.checked, false);
});

test("Read now asks the server to have Claude read that one source", async () => {
  const p = page(null, { status: { ...LIVE, feeds: FEEDS } });
  await p.finishParsing();
  await p.click(p.readNow);
  const sent = p.posts().at(-1)!;
  assert.deepEqual([sent.url, sent.body], ["/api/feed", { source: "fake" }]);
});

test("while something runs Read now waits, and with the server down so do the switches", async () => {
  const busy = page(null, {
    status: { ...LIVE, feeds: FEEDS, job: { name: "tick", startedAt: 1 } },
  });
  await busy.finishParsing();
  assert.deepEqual([busy.readNow.disabled, busy.reads.disabled], [true, false]);

  const down = page(null, { status: null });
  await down.finishParsing();
  assert.deepEqual([down.readNow.disabled, down.reads.disabled], [true, true]);
  await down.click(down.readNow);
  down.reads.checked = true;
  await down.changed(down.reads);
  assert.equal(down.posts().length, 0);
});

test("open refresh options are open again after the page reloads itself", async () => {
  const p = page(null, { status: { ...LIVE, feeds: FEEDS } });
  await p.finishParsing();
  await p.click(p.optionsOpen);
  await p.click(p.tick); // the server redraws the page, which reloads this one
  assert.equal(JSON.parse(p.session.get("divination-view")!).options, true);

  const next = page(null, {
    session: p.session.get("divination-view")!,
    status: { ...LIVE, feeds: FEEDS },
  });
  await next.finishParsing();
  assert.equal(next.options.open, true);

  // Shut, it stays shut.
  const shut = page(null);
  await shut.finishParsing();
  await shut.click(shut.tick);
  assert.equal(JSON.parse(shut.session.get("divination-view")!).options, undefined);
});
