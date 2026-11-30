import assert from "node:assert/strict";
import { test } from "node:test";

import { API, SLACK_LOCAL, slackRoutes } from "../../../../test/fixtures/slack/api.ts";
import { contextWith, fakeHttp } from "../../../../test/helpers.ts";
import { collectSlack } from "../collect.ts";
import { token, ctx } from "./collect.harness.ts";

// ---- Task 9: what collect adds on top of the raw read ----

/** The routes with one method made to fail. */
function failing(method: string): Record<string, unknown> {
  return { ...slackRoutes(), [`${API}${method}`]: { ok: false, error: "missing_scope" } };
}

test("channels I posted in lately are read too, under Posted in", async () => {
  const routes = slackRoutes();
  routes[`${API}conversations.history?channel=C7`] = {
    ok: true,
    messages: [{ ts: "1795562500.000600", user: "U1", text: "Prune the noise." }],
  };
  const withDeploys = fakeHttp(routes);
  const data = await collectSlack(contextWith(SLACK_LOCAL, { http: withDeploys, secrets: token }));
  assert.deepEqual(data.conversations.at(-1), {
    id: "C7",
    name: "deploys",
    group: "Posted in",
    kind: "channel",
  });
  assert.ok(data.threads.some((t) => t.channelId === "C7"));
  const search = decodeURIComponent(withDeploys.calls.find((u) => u.includes("search.messages"))!);
  assert.ok(search.includes("after:2026-11-22")); // three days before Wednesday the 25th
});

test("a failing search does not fail the collect", async () => {
  const data = await collectSlack({ ...ctx, http: fakeHttp(failing("search.messages")) });
  assert.ok(data.threads.length > 0);
  assert.ok(!data.conversations.some((c) => c.group === "Posted in"));
});

test("a posted-in channel that cannot be read is dropped, not fatal", async () => {
  const data = await collectSlack(ctx); // the fixture has no history route for C7
  assert.ok(!data.conversations.some((c) => c.id === "C7"));
  assert.ok(data.threads.length > 0);
});

test("alert channels are counted since the start of today", async () => {
  const data = await collectSlack(ctx);
  assert.deepEqual(
    data.alerts.C2.map((r) => [r.title, r.count, r.state]),
    [["Triggered: 5xx rate on checkout", 1, "firing"]], // the recovery was on Sunday
  );
});

test("each thread is checked for whether it needs me", async () => {
  const routes = slackRoutes();
  routes[`${API}conversations.history?channel=C1`] = {
    ok: true,
    messages: [
      { ts: "1795562600.000700", user: "U1", text: "<@ME> can you look?" },
      { ts: "1795540000.000100", user: "U2", text: "Staging is back." },
    ],
  };
  const data = await collectSlack(
    contextWith(SLACK_LOCAL, { http: fakeHttp(routes), secrets: token }),
  );
  assert.deepEqual(
    data.threads.filter((t) => t.channelId === "C1").map((t) => t.needsYou),
    [undefined, "mentioned you"],
  );
});

test("a direct message is one conversation: answering later clears it, and the newest unanswered run is shown", async () => {
  const dm = (messages: object[]) => {
    const routes = slackRoutes();
    routes[`${API}conversations.history?channel=D1`] = { ok: true, messages };
    return collectSlack(contextWith(SLACK_LOCAL, { http: fakeHttp(routes), secrets: token }));
  };
  // newest first, as Slack sends it
  const answered = await dm([
    { ts: "1795561200.000500", user: "ME", text: "Sure, at 3." },
    { ts: "1795561000.000400", user: "U2", text: "Do you have ten minutes?" },
  ]);
  assert.deepEqual(
    answered.threads.filter((t) => t.channelId === "D1").map((t) => [t.needsYou, t.excerpt]),
    [[undefined, "Sure, at 3."]],
  );

  const waiting = await dm([
    { ts: "1795561400.000700", user: "U2", text: "Actually make it 4?" },
    { ts: "1795561300.000600", user: "U2", text: "Thanks!" },
    { ts: "1795561200.000500", user: "ME", text: "Sure, at 3." },
    { ts: "1795561000.000400", user: "U2", text: "Do you have ten minutes?" },
  ]);
  const thread = waiting.threads.find((t) => t.channelId === "D1")!;
  assert.deepEqual(
    [thread.needsYou, thread.excerpt, thread.messageCount, thread.latestTs],
    ["waiting on your reply", "Thanks!", 2, "1795561400.000700"],
  );
  assert.equal(thread.url, "https://w.slack.com/archives/D1/p1795561300000600");
});

test("a lone post by an app is left out, even when it names me; one with replies is kept", async () => {
  const routes = slackRoutes();
  routes[`${API}conversations.history?channel=C1`] = {
    ok: true,
    messages: [
      { ts: "1795562900.000900", bot_id: "B9", text: "assigned to <@ME>" },
      {
        ts: "1795562800.000800",
        bot_id: "B9",
        text: "deploy failed",
        thread_ts: "1795562800.000800",
        reply_count: 1,
      },
      { ts: "1795562700.000700", bot_id: "B9", text: "requested a review" },
    ],
  };
  routes[`${API}conversations.replies?channel=C1&ts=1795562800.000800`] = {
    ok: true,
    messages: [
      { ts: "1795562800.000800", bot_id: "B9", text: "deploy failed" },
      { ts: "1795562850.000850", user: "U1", text: "on it" },
    ],
  };
  const data = await collectSlack(
    contextWith(SLACK_LOCAL, { http: fakeHttp(routes), secrets: token }),
  );
  assert.deepEqual(
    data.threads.filter((t) => t.channelId === "C1").map((t) => t.excerpt),
    ["deploy failed"],
  );
});

test("threads written only by muted authors are left out on the API path too", async () => {
  const local = { ...SLACK_LOCAL, slack: { ...SLACK_LOCAL.slack, muteAuthors: ["Ana Lopez"] } };
  const data = await collectSlack(
    contextWith(local, { http: fakeHttp(slackRoutes()), secrets: token }),
  );
  // "Staging is back." was written by Ana Lopez alone; the build thread has Sam in it too.
  assert.deepEqual(
    data.threads.filter((t) => t.channelId === "C1").map((t) => t.messageCount),
    [3],
  );
});

test("a lone app post is dropped whether or not it carries a user id as well as a bot id", async () => {
  const routes = slackRoutes();
  routes[`${API}conversations.history?channel=C1`] = {
    ok: true,
    messages: [
      { ts: "1795562700.000700", user: "UBOT", bot_id: "B9", text: "requested a review" },
      { ts: "1795562600.000600", user: "U1", text: "a person" },
    ],
  };
  const data = await collectSlack(
    contextWith(SLACK_LOCAL, { http: fakeHttp(routes), secrets: token }),
  );
  assert.deepEqual(
    data.threads.filter((t) => t.channelId === "C1").map((t) => t.excerpt),
    ["a person"],
  );
});
