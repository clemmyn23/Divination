import assert from "node:assert/strict";
import { test } from "node:test";

import { NOW } from "../../../test/helpers.ts";
import { fixtureRuntime } from "../runtime.server.ts";

const REFUSED = { ok: false, code: 409, error: "fixtures mode: nothing is done" };

test("fixtures mode draws the sample page and stays paused", () => {
  const runtime = fixtureRuntime(() => NOW);
  const view = runtime.view();
  assert.deepEqual(
    view.sections.map((s) => s.panel.kind),
    ["calendar", "review-queue", "my-prs", "slack-threads", "slack-alerts"],
  );
  const status = runtime.status();
  assert.deepEqual(view.drawnFrom, { changedAt: status.changedAt, startedAt: status.startedAt });
  assert.deepEqual(
    [status.live, status.nextTickAt, status.job, status.fix],
    [false, null, null, null],
  );
  assert.deepEqual(
    status.sources.map((s) => [s.id, s.state]),
    [
      ["calendar", "ok"],
      ["github", "ok"],
      ["slack", "ok"],
    ],
  );
  assert.equal(runtime.busy(), false);
});

test("fixtures mode does nothing: every action is refused, and the timer cannot be started", async () => {
  const runtime = fixtureRuntime(() => NOW);
  for (const answer of [
    runtime.setLive(true),
    runtime.refresh(),
    runtime.readNow("calendar"),
    runtime.setReads("calendar", true),
    runtime.setDone("k", true),
    runtime.enrich("pr-review", "o/r#1@abc"),
    runtime.stopEnrich(),
    runtime.fix("all"),
    runtime.stopFix(),
    await runtime.postReview({ key: "o/r#1@abc" }),
  ]) {
    assert.deepEqual(answer, REFUSED);
  }
  runtime.start();
  assert.equal(runtime.status().live, false);
});

test("fixtures mode has an activity log that says what it is", () => {
  const runtime = fixtureRuntime(() => NOW);
  assert.match(runtime.activity.lines()[0].text, /fixtures mode/);
  assert.deepEqual(runtime.activity.linesAfter(runtime.activity.lines()[0].id), []);
  runtime.activity.subscribe(() => {})();
});
