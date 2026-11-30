import assert from "node:assert/strict";
import { test } from "node:test";

import { tempRoot } from "../../../../test/helpers.ts";
import { loadConfig } from "../load.ts";

test("asking Claude on Refresh now is off by default, throttled to two minutes, and its settings are checked", () => {
  const cfg = loadConfig(tempRoot());
  assert.deepEqual(cfg.claudeReads, {
    onRefresh: false,
    throttleMinutes: 2,
    timeoutMinutes: 10,
    everyMinutes: {},
  }); // nothing is read on the timer unless asked for
  assert.deepEqual(
    loadConfig(tempRoot({ claudeReads: { everyMinutes: { slack: 30, calendar: 60 } } })).claudeReads
      .everyMinutes,
    { slack: 30, calendar: 60 },
  );
  assert.throws(
    () => loadConfig(tempRoot({ claudeReads: { everyMinutes: 30 } })),
    /claudeReads\.everyMinutes/,
  );
  assert.throws(
    () => loadConfig(tempRoot({ claudeReads: { everyMinutes: { slack: -5 } } })),
    /claudeReads\.everyMinutes\.slack/,
  );
  assert.throws(
    () => loadConfig(tempRoot({ claudeReads: { everyMinutes: { slack: "often" } } })),
    /claudeReads\.everyMinutes\.slack/,
  );
  assert.equal(
    loadConfig(tempRoot({ claudeReads: { onRefresh: true, throttleMinutes: 0 } })).claudeReads
      .throttleMinutes,
    0,
  );
  assert.throws(
    () => loadConfig(tempRoot({ claudeReads: { onRefresh: "yes" } })),
    /claudeReads\.onRefresh/,
  );
  assert.throws(
    () => loadConfig(tempRoot({ claudeReads: { throttleMinutes: -1 } })),
    /claudeReads\.throttleMinutes/,
  );
  assert.throws(
    () => loadConfig(tempRoot({ claudeReads: { timeoutMinutes: 0 } })),
    /claudeReads\.timeoutMinutes/,
  );
});

test("the tools a Claude read may use default to read-only connector tools and must be a list", () => {
  const cfg = loadConfig(tempRoot());
  assert.equal(cfg.calendar.read.model, "haiku");
  assert.equal(cfg.slack.sweep.model, "haiku");
  for (const tool of [...cfg.calendar.read.tools, ...cfg.slack.sweep.tools]) {
    assert.match(tool, /^mcp__claude_ai_(Slack|Google_Calendar)__[a-z_]+$/);
    assert.doesNotMatch(tool, /send|create|update|delete|respond|schedule|reaction|draft|canvas/);
  }
  assert.throws(
    () => loadConfig(tempRoot({ slack: { sweep: { tools: "all" } } })),
    /slack\.sweep\.tools/,
  );
  assert.throws(
    () => loadConfig(tempRoot({ calendar: { read: { tools: [7] } } })),
    /calendar\.read\.tools/,
  );
});
