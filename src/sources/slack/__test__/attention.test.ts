import assert from "node:assert/strict";
import { test } from "node:test";

import { NOW, view } from "../../../../test/helpers.ts";
import { slack } from "../index.ts";
import type { SlackData } from "../types.ts";
import { DATA, thread, today } from "./model.harness.ts";

test("every thread that needs me is an attention item, dated by its latest message", () => {
  assert.deepEqual(slack.attention(DATA, view), [
    {
      key: "C1:200.000100",
      title: "#team-dev",
      reason: "mentioned you",
      url: "https://w.slack.com/archives/C1/p200000100",
      at: 1795300000000,
      doneKey: "slack:C1:200.000100@1795300000.000100",
    },
    {
      key: "D1:500.000100",
      title: "Ana",
      reason: "waiting on your reply",
      url: "https://w.slack.com/archives/D1/p500000100",
      at: Number(today(30).split(".")[0]) * 1000,
      doneKey: `slack:D1:500.000100@${today(30)}`,
    },
  ]);
  assert.ok(NOW > 0);
});

test("a thread's needs-you item carries the thread's done key, so ticking either clears both", () => {
  const one: SlackData = {
    ...DATA,
    threads: [thread("C1", "300.000100", { latestTs: today(60), needsYou: "mentioned you" })],
  };
  assert.equal(slack.attention(one, view)[0].doneKey, `slack:C1:300.000100@${today(60)}`);
});

test("with a team id set, a needs-you link opens the Slack app; without one it stays a web link", () => {
  const v = {
    ...view,
    config: { ...view.config, slack: { ...view.config.slack, teamId: "T02ABC" } },
  };
  assert.equal(
    slack.attention(DATA, v)[0].url,
    "slack://channel?team=T02ABC&id=C1&message=200.000100",
  );
  assert.equal(slack.attention(DATA, view)[0].url, "https://w.slack.com/archives/C1/p200000100");
});
