import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { test } from "node:test";

import { SLACK_LOCAL } from "../../../../test/fixtures/slack/api.ts";
import { contextWith, fakeExec, view } from "../../../../test/helpers.ts";
import { collectSource } from "../../../core/pipeline/collect.ts";
import { writeJson } from "../../../core/platform/store.ts";
import { fromInbox } from "../inbox.ts";
import { slack } from "../index.ts";
import { ctx, today, thread, swept } from "./inbox.harness.ts";

test("with the inbox transport, collect and doctor work from the dropped file", async () => {
  const c = ctx();
  assert.deepEqual(
    (await slack.doctor(c)).map((check) => [check.name, check.ok, check.fix]),
    [["inbox file", false, "run /slack-sweep in Claude, in this folder"]],
  );

  writeJson(
    c.paths.inbox("slack"),
    swept([
      { id: "C1", threads: [thread(today(1), { mentionsMe: true, excerpt: "Can you <look>?" })] },
      { id: "C2", alerts: [{ ts: today(5), title: "Triggered: A" }] },
    ]),
  );
  const good = await slack.doctor(c);
  assert.deepEqual(
    good.map((check) => [check.name, check.ok]),
    [["inbox file", true]],
  );
  assert.match(good[0].detail, /1 thread and 1 alert from 2 conversations/);

  const envelope = await collectSource(slack, c);
  assert.equal(envelope.ok, true);
  const panels = slack.model(envelope.data as never, { ...view, config: c.config });
  assert.ok(JSON.stringify(panels[0].body).includes("Can you <look>?"));
  assert.ok(JSON.stringify(panels[1].body).includes("Triggered: A"));
  assert.equal(slack.attention(envelope.data as never, { ...view, config: c.config }).length, 1);
});

test("threads written only by muted authors (calendar reminders, review bots) are left out", () => {
  const c = contextWith({
    ...SLACK_LOCAL,
    slack: {
      ...SLACK_LOCAL.slack,
      transport: "inbox",
      muteAuthors: ["Google Calendar", "cm github"],
    },
  });
  const data = fromInbox(
    swept([
      {
        id: "C1",
        threads: [
          thread(today(1), { authors: ["Google Calendar"], excerpt: "10 minutes until standup" }),
          thread(today(2), {
            authors: ["CM GitHub", "rusty"],
            messageCount: 2,
            excerpt: "review requested",
          }),
          thread(today(3), { authors: ["Sam"], excerpt: "hello" }),
        ],
      },
    ]),
    c,
  );
  assert.deepEqual(
    data.threads.map((t) => t.excerpt),
    ["review requested", "hello"],
  );
});

test("doctor names a swept file that is not valid JSON, and leaves it for me to fix", async () => {
  const c = ctx();
  const path = c.paths.inbox("slack");
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, '{"conversations": [,]}');
  const [check] = await slack.doctor(c);
  assert.equal(check.ok, false);
  assert.match(check.detail, /not valid JSON/);
  assert.equal(readFileSync(path, "utf8"), '{"conversations": [,]}');
});

test("fed by hand, doctor also checks the Claude CLI when Refresh now is set to use it, and only then", async () => {
  const exec = fakeExec({ "claude auth status": { stdout: '{"loggedIn": true}' } });
  const off = await slack.doctor(contextWith({ slack: { transport: "inbox" } }, { exec }));
  assert.deepEqual(
    off.map((c) => c.name),
    ["inbox file"],
  );
  assert.equal(exec.calls.length, 0);

  const on = await slack.doctor(
    contextWith({ slack: { transport: "inbox" }, claudeReads: { onRefresh: true } }, { exec }),
  );
  assert.deepEqual(
    on.map((c) => [c.name, c.ok]),
    [
      ["inbox file", false],
      ["claude", true],
    ],
  );
});
