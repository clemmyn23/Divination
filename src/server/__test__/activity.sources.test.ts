import assert from "node:assert/strict";
import { test } from "node:test";

import { T0, activity } from "./activity.harness.ts";

test("each source starts in the state its last collection left it in", () => {
  const { a } = activity([
    { id: "github", title: "Review queue", state: "ok", at: T0 - 60_000 },
    {
      id: "slack",
      title: "Slack",
      state: "failed",
      at: 0,
      error: "inbox file missing",
      byHand: true,
    },
  ]);
  assert.deepEqual(a.sources(), [
    { id: "github", title: "Review queue", state: "ok", at: T0 - 60_000 },
    {
      id: "slack",
      title: "Slack",
      state: "failed",
      at: 0,
      error: "inbox file missing",
      byHand: true,
    },
  ]);
  assert.deepEqual(a.lines(), []);
});

test("a source is running from the moment its collection starts until it ends, with how long it took", () => {
  const { a, tick } = activity();
  a.record("collect-start", { source: "github" });
  assert.deepEqual(a.sources()[0], {
    id: "github",
    title: "Review queue",
    state: "running",
    at: T0 - 60_000,
    startedAt: T0,
  });

  tick(900);
  a.record("collect", { source: "github", ok: true, ms: 900, at: T0 + 900 });
  assert.deepEqual(a.sources()[0], {
    id: "github",
    title: "Review queue",
    state: "ok",
    at: T0 + 900,
    ms: 900,
  });

  a.record("collect-start", { source: "github" });
  a.record("collect", {
    source: "github",
    ok: false,
    ms: 30,
    at: T0 - 60_000,
    error: "cannot reach git.example.com",
  });
  assert.deepEqual(a.sources()[0], {
    id: "github",
    title: "Review queue",
    state: "failed",
    at: T0 - 60_000,
    ms: 30,
    error: "cannot reach git.example.com",
  });
});
