import assert from "node:assert/strict";
import { test } from "node:test";

import { fromInbox } from "../inbox.ts";
import { slack } from "../index.ts";
import { ctx, today, thread, swept } from "./inbox.harness.ts";

const SUNDAY = "1795300000.000100";

test("swept threads become Slack data, with the conversations taken from config", () => {
  const data = fromInbox(
    swept([
      {
        id: "C1",
        threads: [
          thread(today(60), {
            authors: ["Sam", "Ana"],
            messageCount: 3,
            excerpt: "Is the build broken?",
            summary: "Ana fixed the build.",
          }),
        ],
      },
    ]),
    ctx(),
  );
  assert.deepEqual(
    data.conversations.map((c) => [c.id, c.name, c.group, c.kind]),
    [
      ["C1", "team-dev", "Team", "channel"],
      ["D1", "Ana", "Team", "dm"],
      ["C2", "svc-alerts", "Alerts", "alerts"],
    ],
  );
  assert.deepEqual(data.threads, [
    {
      channelId: "C1",
      ts: today(60),
      url: `https://w.slack.com/archives/C1/p${today(60).replace(".", "")}`,
      authors: ["Sam", "Ana"],
      excerpt: "Is the build broken?",
      text: "",
      messageCount: 3,
      latestTs: today(60),
      summary: "Ana fixed the build.",
    },
  ]);
  assert.deepEqual(data.alerts, { C2: [] });
  assert.deepEqual(slack.validate(data), []);
});

test("code, not the reader, decides what needs me, from plain facts about each thread", () => {
  const data = fromInbox(
    swept([
      {
        id: "C1",
        threads: [
          thread(today(1), { mentionsMe: true }),
          thread(today(2), { mentionsMe: true, lastFromMe: true }), // I answered after the mention
          thread(today(3), { iPosted: true, lastIsQuestion: true }),
          thread(today(4), { iPosted: true, lastIsQuestion: true, lastFromMe: true }),
          thread(today(5), { lastIsQuestion: true }), // a question, but not in a thread I am in
        ],
      },
      { id: "D1", threads: [thread(today(6))] },
    ]),
    ctx(),
  );
  assert.deepEqual(
    data.threads.map((t) => t.needsYou),
    [
      "mentioned you",
      undefined,
      "question in a thread you're in",
      undefined,
      undefined,
      "waiting on your reply",
    ],
  );
  const answered = fromInbox(
    swept([{ id: "D1", threads: [thread(today(6), { lastFromMe: true })] }]),
    ctx(),
  );
  assert.equal(answered.threads[0].needsYou, undefined);
});

test("a lone post by an app is noise and is left out, even when it names me, unless someone replied", () => {
  const data = fromInbox(
    swept([
      {
        id: "C1",
        threads: [
          thread(today(1), { fromApp: true, excerpt: "requested a review" }),
          thread(today(2), { fromApp: true, messageCount: 2, excerpt: "deploy failed" }),
          thread(today(3), { fromApp: true, mentionsMe: true, excerpt: "you requested a review" }),
          thread(today(4), {
            fromApp: true,
            messageCount: 3,
            mentionsMe: true,
            excerpt: "review requested",
          }),
        ],
      },
    ]),
    ctx(),
  );
  assert.deepEqual(
    data.threads.map((t) => [t.excerpt, t.needsYou]),
    [
      ["deploy failed", undefined],
      ["review requested", "mentioned you"], // a person named me in the replies
    ],
  );
});

test("alert channels are counted by title, today only, with the state read from the title", () => {
  const data = fromInbox(
    swept([
      {
        id: "C2",
        alerts: [
          { ts: today(10), title: "Triggered: 5xx rate on host-12345" },
          { ts: today(20), title: "Triggered: 5xx rate on host-67890" },
          { ts: today(30), title: "Recovered: queue depth" },
          { ts: SUNDAY, title: "Triggered: old news" },
        ],
      },
    ]),
    ctx(),
  );
  assert.deepEqual(
    data.alerts.C2.map((r) => [r.title, r.count, r.state]),
    [
      ["Triggered: 5xx rate on host-#", 2, "firing"],
      ["Recovered: queue depth", 1, "resolved"],
    ],
  );
  assert.equal(data.threads.length, 0);
});

test("text is tidied and cut; missing pieces get safe defaults; a conversation that is not followed is ignored", () => {
  const data = fromInbox(
    swept([
      {
        id: "C1",
        threads: [
          { ts: today(1), excerpt: `  spread   over\nlines ${"x".repeat(300)}`, summary: "  " },
        ],
      },
      { id: "C999", threads: [thread(today(2))] },
    ]),
    ctx(),
  );
  const [t] = data.threads;
  assert.equal(data.threads.length, 1);
  assert.ok(t.excerpt.startsWith("spread over lines x"));
  assert.equal(t.excerpt.length, 200);
  assert.deepEqual(
    [t.authors, t.messageCount, t.latestTs, t.summary],
    [[], 1, today(1), undefined],
  );
});

test("a file in the wrong shape is refused with a reason", () => {
  assert.throws(() => fromInbox(null, ctx()), /slack inbox/);
  assert.throws(() => fromInbox({}, ctx()), /conversations must be a list/);
  assert.throws(() => fromInbox(swept([{ threads: [] }]), ctx()), /conversations\[0\] needs an id/);
  assert.throws(
    () => fromInbox(swept([{ id: "C1", threads: [{ excerpt: "no ts" }] }]), ctx()),
    /conversations\[0\]\.threads\[0\] needs a ts/,
  );
  assert.throws(
    () => fromInbox(swept([{ id: "C1", threads: [{ ts: "yesterday" }] }]), ctx()),
    /threads\[0\] needs a ts/,
  );
  assert.throws(
    () => fromInbox(swept([{ id: "C2", alerts: [{ title: "no ts" }] }]), ctx()),
    /conversations\[0\]\.alerts\[0\] needs a ts/,
  );
});
