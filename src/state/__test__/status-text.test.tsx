import { expect, test } from "vitest";

import { status } from "../../components/__test__/harness.tsx";
import { breakdown, clock, seconds, statusText } from "../status-text.ts";

const source = (over: object) => ({
  id: "s",
  title: "Slack",
  state: "ok" as const,
  at: 0,
  ...over,
});

test("while live the status says when the next update is; paused, it says so", () => {
  expect(statusText(status(), "online")).toMatch(/^next update \d\d:\d\d$/);
  expect(statusText(status({ nextTickAt: null }), "online")).toBe("live");
  expect(statusText(status({ live: false, nextTickAt: null }), "online")).toBe("paused");
});

test("the status follows the running job, and names what is being read", () => {
  const tick = { name: "tick", startedAt: 1 };
  expect(statusText(status({ job: tick }), "online")).toBe("updating…");
  const reading = [source({ state: "running" }), source({ title: "Calendar" })];
  expect(statusText(status({ job: tick, sources: reading }), "online")).toBe("updating… Slack");

  const enrich = { name: "enrich:pr-review:o/r#1@aaa111", startedAt: 1 };
  expect(statusText(status({ job: enrich }), "online")).toBe("asking Claude…");
  // Claude reading a source after Refresh now is asking too.
  const asked = [source({ state: "running", asking: true })];
  expect(statusText(status({ job: tick, sources: asked }), "online")).toBe("asking Claude… Slack");
});

test("a fix says which PR it is on, and where in the run", () => {
  const job = { name: "fix:all", startedAt: 1 };
  const at = (index: number, total: number) => ({ key: "o/r#8", index, total, stopping: false });
  expect(statusText(status({ job, fix: at(1, 1) }), "online")).toBe("fixing o/r#8");
  expect(statusText(status({ job, fix: at(2, 3) }), "online")).toBe("fixing o/r#8, 2 of 3");
  expect(statusText(status({ job }), "online")).toBe("fixing…");
});

test("a failed job shows its error", () => {
  const lastJob = { name: "enrich:pr-review:x", ok: false, error: "claude failed", finishedAt: 5 };
  expect(statusText(status({ lastJob }), "online")).toBe("failed: claude failed");
});

test("with the server down the status says so; before its first answer it says nothing", () => {
  expect(statusText(status(), "offline")).toBe("server not running");
  expect(statusText(null, "offline", "busy")).toBe("server not running");
  expect(statusText(null, "waiting")).toBe("");
});

test("why the last press was not taken stands in for the status", () => {
  expect(statusText(status(), "online", "busy, try again in a moment")).toBe(
    "busy, try again in a moment",
  );
});

test("the breakdown has one line per source: reading, failed, never read, read by hand, or when and how fast", () => {
  const at = Date.parse("2026-11-25T03:15:00Z");
  const lines = breakdown([
    source({ title: "A", state: "running" }),
    source({ title: "Bee", state: "running", asking: true }),
    source({ title: "C", state: "failed", error: "HTTP 500" }),
    source({ title: "D", state: "failed" }),
    source({ title: "E" }),
    source({ title: "F", at, byHand: true }),
    source({ title: "G", at, ms: 420 }),
    source({ title: "H", at }),
  ]).split("\n");
  expect(lines).toEqual([
    "… A    reading…",
    "… Bee  Claude is reading…",
    "✗ C    failed: HTTP 500",
    "✗ D    failed: unknown error",
    "✓ E    never read",
    `✓ F    read by hand at ${clock(at)}`,
    `✓ G    updated ${clock(at)} in 0.4 s`,
    `✓ H    updated ${clock(at)}`,
  ]);
  expect(breakdown([])).toBe("");
});

test("a time taken is short to read", () => {
  expect([seconds(420), seconds(1234), seconds(12_600)]).toEqual(["0.4 s", "1.2 s", "13 s"]);
});
