import assert from "node:assert/strict";
import { test } from "node:test";

import { T0, activity } from "./activity.harness.ts";

// Claude reads started by Refresh now

test("a Claude read shows on its source while it runs, and reads as a story in the log", () => {
  const { a } = activity([
    { id: "slack", title: "Slack", state: "ok", at: T0 - 60_000, byHand: true },
  ]);
  a.record("feed-start", { source: "slack" });
  assert.deepEqual(a.sources()[0], {
    id: "slack",
    title: "Slack",
    state: "running",
    at: T0 - 60_000,
    byHand: true,
    startedAt: T0,
    asking: true,
  });

  a.record("feed", { source: "slack", ok: true, ms: 324_000 });
  a.record("collect-start", { source: "slack" });
  a.record("collect", { source: "slack", ok: true, ms: 3, at: T0 });
  assert.deepEqual(a.sources()[0], {
    id: "slack",
    title: "Slack",
    state: "ok",
    at: T0,
    byHand: true,
    ms: 3,
  });
  assert.deepEqual(
    a
      .lines()
      .map((l) => l.text)
      .slice(0, 2),
    ["Slack: asking Claude to read it…", "Slack: Claude read it in 324 s"],
  );
});

test("a Claude read that fails leaves its source marked failed, with why", () => {
  const { a } = activity([
    { id: "slack", title: "Slack", state: "ok", at: T0 - 60_000, byHand: true },
  ]);
  a.record("feed-start", { source: "slack" });
  a.record("feed", {
    source: "slack",
    ok: false,
    ms: 115,
    error: "claude failed: Failed to authenticate",
  });
  assert.deepEqual(a.sources()[0], {
    id: "slack",
    title: "Slack",
    state: "failed",
    at: T0 - 60_000,
    byHand: true,
    ms: 115,
    error: "claude failed: Failed to authenticate",
  });
  assert.deepEqual(
    a
      .lines()
      .map((l) => [l.level, l.text])
      .at(-1),
    ["error", "Slack: Claude could not read it (0.1 s): claude failed: Failed to authenticate"],
  );
});

test("a read held back by the throttle says so, and how long is left", () => {
  const { a } = activity([{ id: "slack", title: "Slack", state: "ok", at: T0, byHand: true }]);
  a.record("feed-skip", { source: "slack", waitMs: 90_000, throttleMinutes: 2 });
  assert.equal(
    a.lines()[0].text,
    "Slack: Claude was asked less than 2 minutes ago, so it was not asked again (90 s to go)",
  );
  assert.equal(a.sources()[0].state, "ok");
});

test("switching a source on or off for Refresh now is a line in the log", () => {
  const { a } = activity([{ id: "slack", title: "Slack", state: "ok", at: T0, byHand: true }]);
  a.record("reads", { source: "slack", on: false });
  a.record("reads", { source: "slack", on: true });
  assert.deepEqual(
    a.lines().map((l) => l.text),
    [
      "Slack: Refresh now will no longer ask Claude to read it",
      "Slack: Refresh now will ask Claude to read it",
    ],
  );
});

test("tools a Claude run was refused are named on its closing line", () => {
  const { a } = activity();
  a.record("llm", {
    ok: true,
    ms: 1000,
    model: "haiku",
    turns: 2,
    denied: ["Bash", "mcp__x__send"],
  });
  assert.equal(
    a.lines()[0].text,
    "Claude (haiku) finished in 1 s · 2 turns · refused: Bash, mcp__x__send",
  );
});

test("the tokens a Claude run read and wrote are on its closing line, with how much came from the cache", () => {
  const { a } = activity();
  a.record("llm", {
    ok: false,
    ms: 31_000,
    model: "haiku",
    costUsd: 0.51,
    turns: 14,
    tokens: { in: 1200, cacheWrite: 30_000, cacheRead: 400_000, out: 950 },
    error: "claude failed: stopped",
  });
  assert.equal(
    a.lines()[0].text,
    "Claude (haiku) failed in 31 s · $0.51 · 14 turns · 431k tokens in (400k cached), 950 out\n  claude failed: stopped",
  );
});

test("what a Claude run loaded before it began is one line of counts", () => {
  const { a } = activity();
  a.record("llm-loaded", {
    tools: 312,
    servers: ["claude.ai Slack", "playwright"],
    skills: 56,
    plugins: 8,
  });
  a.record("llm-loaded", { tools: 2, servers: [], skills: 0, plugins: 0 });
  assert.equal(
    a.lines()[0].text,
    "Claude loaded 312 tools, 2 MCP servers (claude.ai Slack, playwright), 56 skills, 8 plugins",
  );
  assert.equal(a.lines()[1].text, "Claude loaded 2 tools, 0 MCP servers, 0 skills, 0 plugins");
});
