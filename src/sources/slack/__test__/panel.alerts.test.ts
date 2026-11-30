import assert from "node:assert/strict";
import { test } from "node:test";

import { view } from "../../../../test/helpers.ts";
import { slackPanels } from "../panel.ts";
import { DATA } from "./panel.harness.ts";

test("alerts panel shows counts and quiet channels", () => {
  const html = slackPanels(DATA, view).find((p) => p.id === "alerts")!.html;
  assert.ok(html.includes("×3"));
  assert.ok(html.includes("quiet"));
  assert.ok(html.includes('<h4 class="conv">#svc-alerts</h4>'));
  assert.ok(
    html.includes(
      '<li class="alert state-firing"><span class="times">×3</span> <a href="https://w.slack.com/archives/C2/p1" target="_blank" rel="noopener noreferrer">Triggered: 5xx &lt;rate&gt;</a> <span class="state">firing</span><button type="button" class="tick"',
    ),
  );
  assert.ok(html.includes('<p class="quiet">Quiet today: #usage-reports</p>'));
  assert.ok(!html.includes('<h4 class="conv">#usage-reports</h4>'));
});

test("with no alert channels, or none firing, the alerts panel still says something", () => {
  const noChannels = slackPanels(
    { ...DATA, conversations: DATA.conversations.filter((c) => c.kind !== "alerts"), alerts: {} },
    view,
  ).find((p) => p.id === "alerts")!.html;
  assert.equal(noChannels, '<p class="quiet">No alert channels are set up.</p>');
  const allQuiet = slackPanels({ ...DATA, alerts: {} }, view).find((p) => p.id === "alerts")!.html;
  assert.equal(allQuiet, '<p class="quiet">Quiet today: #svc-alerts, #usage-reports</p>');
});
