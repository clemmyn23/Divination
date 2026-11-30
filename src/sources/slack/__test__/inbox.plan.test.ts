import assert from "node:assert/strict";
import { test } from "node:test";

import { SLACK_LOCAL } from "../../../../test/fixtures/slack/api.ts";
import { NOW, contextWith } from "../../../../test/helpers.ts";
import { sweepPlan } from "../inbox.ts";
import { ctx, START_OF_TODAY } from "./inbox.harness.ts";

test("the plan tells the reader exactly what to read, so it does no date sums and parses no config", () => {
  const plan = sweepPlan(ctx());
  assert.deepEqual(plan, {
    me: { id: "ME" },
    windowOldest: String(NOW / 1000 - 72 * 3600),
    todayOldest: String(START_OF_TODAY),
    file: "out/inbox/slack.json",
    conversations: [
      { id: "C1", name: "team-dev", read: "threads" },
      { id: "D1", name: "Ana", read: "dm" },
      { id: "C2", name: "svc-alerts", read: "alerts" },
    ],
  });
});

test("on a Monday the plan reaches back five days, so the weekend does not use up the window", () => {
  const monday = Date.parse("2026-11-22T23:00:00Z"); // Monday 23 November, 10:00 in Sydney
  const plan = sweepPlan(
    contextWith(
      { ...SLACK_LOCAL, slack: { ...SLACK_LOCAL.slack, transport: "inbox" } },
      { now: () => monday },
    ),
  );
  assert.equal(plan.windowOldest, String(monday / 1000 - 120 * 3600));
});
