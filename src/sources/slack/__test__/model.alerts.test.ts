import assert from "node:assert/strict";
import { test } from "node:test";

import { NOW, view } from "../../../../test/helpers.ts";
import { slackModel } from "../model.ts";
import type { SlackAlertsBody } from "../model.ts";
import type { SlackData } from "../types.ts";
import { DATA, today } from "./panel.harness.ts";

const alerts = (data: SlackData = DATA, v = view) =>
  slackModel(data, v).find((p) => p.id === "alerts")!.body as unknown as SlackAlertsBody;

test("each alert channel lists its alerts counted by title, and quiet channels are named", () => {
  assert.deepEqual(alerts(), {
    none: false,
    channels: [
      {
        name: "svc-alerts",
        rows: [
          {
            count: 3,
            title: "Triggered: 5xx <rate>",
            url: "https://w.slack.com/archives/C2/p1",
            state: "firing",
            doneKey: `alert:C2:Triggered: 5xx <rate>@${today(90)}`,
            done: false,
          },
          {
            count: 1,
            title: "Recovered: queue depth",
            url: "https://w.slack.com/archives/C2/p2",
            state: "resolved",
            doneKey: `alert:C2:Recovered: queue depth@${today(80)}`,
            done: false,
          },
        ],
      },
    ],
    quiet: ["#usage-reports"],
    done: [],
  });
});

test("with no alert channels, or none firing, the panel still has something to say", () => {
  const noChannels = alerts({
    ...DATA,
    conversations: DATA.conversations.filter((c) => c.kind !== "alerts"),
    alerts: {},
  });
  assert.deepEqual(noChannels, { none: true, channels: [], quiet: [], done: [] });
  assert.deepEqual(alerts({ ...DATA, alerts: {} }), {
    none: false,
    channels: [],
    quiet: ["#svc-alerts", "#usage-reports"],
    done: [],
  });
});

test("a done alert folds away, and a channel with nothing left open is not listed", () => {
  const one = { [`alert:C2:Recovered: queue depth@${today(80)}`]: NOW };
  const body = alerts(DATA, { ...view, done: one });
  assert.deepEqual(
    body.channels.map((c) => [c.name, c.rows.map((r) => r.title)]),
    [["svc-alerts", ["Triggered: 5xx <rate>"]]],
  );
  assert.deepEqual(
    body.done.map((r) => [r.title, r.done]),
    [["Recovered: queue depth", true]],
  );

  const both = { ...one, [`alert:C2:Triggered: 5xx <rate>@${today(90)}`]: NOW };
  const all = alerts(DATA, { ...view, done: both });
  assert.deepEqual(all.channels, []);
  assert.equal(all.done.length, 2);
  assert.deepEqual(all.quiet, ["#usage-reports"]); // ticked off is not the same as quiet
});
