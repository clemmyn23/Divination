import assert from "node:assert/strict";
import { test } from "node:test";

import { LIVE, page } from "./app.harness.ts";

// Activity: the breakdown on hover and the log behind a click

const at = (iso: string) => Date.parse(iso);
const SOURCES = [
  { id: "calendar", title: "Today", state: "ok", at: at("2026-11-25T04:11:00Z"), byHand: true },
  { id: "github", title: "Review queue", state: "running", at: at("2026-11-25T05:00:00Z") },
  {
    id: "slack",
    title: "Slack",
    state: "failed",
    at: 0,
    ms: 40,
    error: "inbox file missing",
    byHand: true,
  },
  { id: "extra", title: "Extra", state: "ok", at: at("2026-11-25T05:24:00Z"), ms: 1234 },
];

test("the breakdown lists every source: reading, read and when, read by hand, or failed and why", async () => {
  const p = page(null, {
    status: { ...LIVE, job: { name: "tick", startedAt: 1 }, sources: SOURCES },
  });
  await p.finishParsing();
  const lines = p.pop.textContent.split("\n");
  assert.equal(lines.length, 4);
  assert.match(lines[0], /^✓ Today +read by hand at \d\d:\d\d$/);
  assert.match(lines[1], /^… Review queue +reading…$/);
  assert.match(lines[2], /^✗ Slack +failed: inbox file missing$/);
  assert.match(lines[3], /^✓ Extra +updated \d\d:\d\d in 1\.2 s$/);
  assert.equal(p.liveStatus.textContent, "updating… Review queue");
});

test("with nothing to break down, the breakdown is empty and the status reads as before", async () => {
  const p = page(null);
  await p.finishParsing();
  assert.equal(p.pop.textContent, "");
  assert.match(p.liveStatus.textContent, /^next update /);
});

const LINE1 = {
  id: 11,
  at: at("2026-11-25T05:00:00Z"),
  level: "info",
  text: "Refresh started (Refresh now)",
};
const LINE2 = {
  id: 12,
  at: at("2026-11-25T05:00:42Z"),
  level: "error",
  text: "Claude (haiku) failed in 0.1 s\n  claude failed: Failed to authenticate",
};

test("clicking the status opens the log, which follows the server's activity stream, newest last", async () => {
  const p = page(null);
  await p.finishParsing();
  assert.equal(p.streams.length, 0); // nothing is followed until the log is open

  await p.click(p.liveStatus);
  assert.equal(p.dialog.open, true);
  assert.deepEqual(
    p.streams.map((s) => s.url),
    ["/api/activity/stream"],
  );
  p.emit("line", LINE1);
  p.emit("line", LINE2);
  const text = p.logLines.textContent.split("\n");
  assert.match(text[0], /^\d\d:\d\d:\d\d  Refresh started \(Refresh now\)$/);
  assert.match(text[1], /^\d\d:\d\d:\d\d ! Claude \(haiku\) failed in 0\.1 s$/);
  assert.equal(text[2], "            claude failed: Failed to authenticate");
  assert.ok(!p.server.requests.some((r) => r.url === "/api/activity")); // it is pushed, never asked for
});

test("a line Claude is still writing grows in place", async () => {
  const p = page(null);
  await p.finishParsing();
  await p.click(p.liveStatus);
  p.emit("line", { id: 20, at: at("2026-11-25T05:00:00Z"), level: "info", text: "Claude: Read" });
  p.emit("more", { id: 20, text: "ing the " });
  p.emit("more", { id: 20, text: "diff." });
  p.emit("more", { id: 99, text: "for a line this page never had" });
  assert.match(p.logLines.textContent, /^\d\d:\d\d:\d\d  Claude: Reading the diff\.$/);

  // After a dropped connection the server sends the growing line again; it replaces the page's copy.
  p.emit("line", {
    id: 20,
    at: at("2026-11-25T05:00:00Z"),
    level: "info",
    text: "Claude: Reading the diff. Fine.",
  });
  p.emit("line", LINE1); // an older line sent again is not added twice
  assert.match(p.logLines.textContent, /^\d\d:\d\d:\d\d  Claude: Reading the diff\. Fine\.$/);
});

test("an empty log says so, and the log says whether it is live", async () => {
  const p = page(null);
  await p.finishParsing();
  await p.click(p.liveStatus);
  assert.equal(p.logLines.textContent, "Nothing has happened since the server started.");
  assert.equal(p.logLive.textContent, "connecting…");
  p.emit("open");
  assert.equal(p.logLive.textContent, "● live");
  p.emit("line", LINE1);
  assert.match(p.logLines.textContent, /Refresh started \(Refresh now\)$/);
  p.emit("error");
  assert.equal(p.logLive.textContent, "reconnecting…");
  assert.match(p.logLines.textContent, /Refresh started \(Refresh now\)$/); // what was read stays
});

test("closing the log stops following it; opening it again starts afresh", async () => {
  const p = page(null);
  await p.finishParsing();
  await p.click(p.liveStatus);
  p.emit("line", LINE1);
  await p.click(p.closeLog);
  assert.equal(p.dialog.open, false);
  assert.equal(p.streams[0].closed, true);

  await p.click(p.liveStatus);
  assert.equal(p.streams.length, 2);
  assert.equal(p.logLines.textContent, "Nothing has happened since the server started."); // the server sends it all again
  p.emit("line", LINE1);
  assert.equal(p.logLines.textContent.split("\n").length, 1);
});

test("with the server down the status still opens the log, which says it cannot be read", async () => {
  const p = page(null, { status: null });
  await p.finishParsing();
  await p.click(p.liveStatus);
  assert.equal(p.dialog.open, true);
  p.emit("error");
  assert.equal(p.logLines.textContent, "The server is not running, so there is no log to show.");
  assert.equal(p.logLive.textContent, "not connected");
});

test("the log stays on the newest line unless I have scrolled up to read", async () => {
  const p = page(null);
  await p.finishParsing();
  await p.click(p.liveStatus);
  Object.assign(p.logLines, { scrollHeight: 500, clientHeight: 100, scrollTop: 400 }); // at the bottom
  p.emit("line", LINE1);
  assert.equal(p.logLines.scrollTop, 500);

  p.logLines.scrollTop = 120; // scrolled up
  p.emit("line", LINE2);
  assert.equal(p.logLines.scrollTop, 120);
});

test("an open log is open again, and following, after the page reloads itself", async () => {
  const p = page(null);
  await p.finishParsing();
  await p.click(p.liveStatus);
  await p.click(p.tick); // the server redraws the page, which reloads this one
  assert.equal(p.reloads, 1);
  assert.equal(JSON.parse(p.session.get("divination-view")!).log, true);

  const next = page(null, { session: p.session.get("divination-view")! });
  await next.finishParsing();
  assert.equal(next.dialog.open, true);
  assert.deepEqual(
    next.streams.map((s) => s.url),
    ["/api/activity/stream"],
  );
});

test("an open log does not make the page ask the server for anything more often", async () => {
  const p = page(null);
  await p.finishParsing();
  await p.click(p.liveStatus);
  const before = p.server.requests.length;
  for (const { fn, ms } of p.intervals) {
    if (ms === 1000) {
      await fn();
    }
  }
  assert.equal(p.server.requests.length, before);
});

test("while Claude is reading a source, the status and the breakdown say it is Claude", async () => {
  const sources = [
    { id: "github", title: "Review queue", state: "ok", at: at("2026-11-25T05:00:00Z"), ms: 900 },
    {
      id: "slack",
      title: "Slack",
      state: "running",
      at: at("2026-11-25T04:00:00Z"),
      byHand: true,
      asking: true,
    },
  ];
  const p = page(null, { status: { ...LIVE, job: { name: "tick", startedAt: 1 }, sources } });
  await p.finishParsing();
  assert.equal(p.liveStatus.textContent, "asking Claude… Slack");
  assert.match(p.pop.textContent.split("\n")[1], /^… Slack +Claude is reading…$/);
});
