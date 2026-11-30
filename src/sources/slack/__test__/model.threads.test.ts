import assert from "node:assert/strict";
import { test } from "node:test";

import { NOW, view } from "../../../../test/helpers.ts";
import { slackModel } from "../model.ts";
import type { SlackThreadsBody } from "../model.ts";
import type { SlackData } from "../types.ts";
import { DATA, OLD, thread, today } from "./panel.harness.ts";

const threads = (data: SlackData = DATA, v = view) =>
  slackModel(data, v).find((p) => p.id === "slack")!.body as unknown as SlackThreadsBody;
const titles = (body: SlackThreadsBody) =>
  body.groups.map((g) => [g.name, ...g.threads.map((t) => t.title)]);

test("there are two panels: Slack in mint and alerts in lilac", () => {
  assert.deepEqual(
    slackModel(DATA, view).map((p) => [p.id, p.title, p.tint, p.kind, p.size]),
    [
      ["slack", "Slack", "mint", "slack-threads", undefined],
      ["alerts", "Alerts", "lilac", "slack-alerts", undefined],
    ],
  );
});

test("the panel holds today's threads and the ones waiting on me, with a summary in place of the excerpt", () => {
  const v = { ...view, enrich: { "slack-summary": { "C1:300.000100": "Build is fixed." } } };
  const all = titles(threads(DATA, v)).flat();
  assert.ok(all.includes("Build is fixed."));
  assert.ok(!all.includes("Is the <build> broken?")); // replaced by its summary
  assert.ok(!all.includes("old quiet excerpt"));
  assert.ok(all.includes("Sam, can you confirm?")); // old, but waiting on me
});

test("each thread is a title, its link, and one meta line that starts with where it is", () => {
  const rows = threads().groups.flatMap((g) => g.threads);
  assert.deepEqual(
    rows.find((r) => r.title === "Sam, can you confirm?"),
    {
      title: "Sam, can you confirm?",
      url: "https://w.slack.com/archives/C1/p200000100",
      meta: ["#team-dev", "Sam, Ana", "4", "mentioned you"],
      needsYou: true,
      doneKey: "slack:C1:200.000100@1795300000.000100",
      done: false,
    },
  );
  // A direct message has no #, and its name is the author.
  assert.deepEqual(rows.find((r) => r.title === "Ten minutes?")!.meta, [
    "Ana",
    "1",
    "waiting on your reply",
  ]);
  const quiet = rows.find((r) => r.title === "Staging is back.")!;
  assert.deepEqual([quiet.meta, quiet.needsYou], [["#team-dev", "Rio", "1"], false]);
});

test("groups come in config order with Posted in last, needs-you first then newest, and empty groups are left out", () => {
  assert.deepEqual(titles(threads()), [
    ["Team", "Ten minutes?", "Sam, can you confirm?", "Staging is back.", "Is the <build> broken?"],
    ["Posted in", "One message per release now."],
  ]);
});

test("the summarise button is offered only while a long enough thread has no summary", () => {
  assert.equal(threads().summarise, true);
  const all = { "C1:300.000100": "a", "C1:200.000100": "b" };
  assert.equal(threads(DATA, { ...view, enrich: { "slack-summary": all } }).summarise, false);
  const short: SlackData = {
    ...DATA,
    threads: [thread("C1", "400.000100", { latestTs: today(120), messageCount: 2 })],
  };
  assert.equal(threads(short).summarise, false);
});

test("a thread that came with its own summary shows it, and needs no button", () => {
  const data: SlackData = {
    ...DATA,
    threads: [
      thread("C1", "300.000100", {
        latestTs: today(60),
        summary: "Sam asked about the <build>; Ana fixed it.",
      }),
    ],
  };
  const body = threads(data);
  assert.deepEqual(titles(body), [["Team", "Sam asked about the <build>; Ana fixed it."]]);
  assert.equal(body.summarise, false);
});

test("a thread with no words at all still has a title", () => {
  const data: SlackData = {
    ...DATA,
    threads: [thread("C1", "300.000100", { latestTs: today(60), excerpt: "" })],
  };
  assert.deepEqual(titles(threads(data)), [["Team", "(no text)"]]);
});

test("a quiet day says so, and holds nothing else", () => {
  assert.deepEqual(threads({ ...DATA, threads: [thread("C1", OLD)] }), {
    quiet: "Nothing new in Slack today.",
    summarise: false,
    groups: [],
    done: [],
  });
});

test("when every thread is ticked off the panel says so, above the folded ones", () => {
  const one: SlackData = {
    ...DATA,
    threads: [thread("C1", "300.000100", { latestTs: today(60) })],
  };
  const done = { ...view, done: { [`slack:C1:300.000100@${today(60)}`]: NOW } };
  const body = threads(one, done);
  assert.equal(body.quiet, "Nothing left in Slack today.");
  assert.deepEqual(body.groups, []);
  assert.deepEqual(
    body.done.map((t) => [t.title, t.done]),
    [["excerpt 300.000100", true]],
  );

  // While something is still open, the line is not there.
  assert.equal(threads(one).quiet, undefined);
  const two: SlackData = {
    ...DATA,
    threads: [...one.threads, thread("C1", "400.000100", { latestTs: today(120) })],
  };
  assert.equal(threads(two, done).quiet, undefined);
});

test("a thread's title shows emoji, not their names between colons", () => {
  const one: SlackData = {
    ...DATA,
    threads: [
      thread("C1", "300.000100", {
        latestTs: today(60),
        excerpt: ":loudspeaker: Release at 3 :partyparrot:",
      }),
      thread("C1", "400.000100", {
        latestTs: today(50),
        summary: "Agreed on Tuesday :+1:",
        excerpt: "long thread",
      }),
    ],
  };
  assert.deepEqual(titles(threads(one)), [["Team", "📢 Release at 3", "Agreed on Tuesday 👍"]]);
});

test("with a team id set, thread links open the Slack app; without one they stay web links", () => {
  const v = {
    ...view,
    config: { ...view.config, slack: { ...view.config.slack, teamId: "T02ABC" } },
  };
  const urls = (body: SlackThreadsBody) => body.groups.flatMap((g) => g.threads).map((t) => t.url);
  assert.ok(
    urls(threads(DATA, v)).includes("slack://channel?team=T02ABC&id=C1&message=200.000100"),
  );
  assert.ok(urls(threads(DATA, v)).every((url) => url.startsWith("slack://")));
  assert.ok(urls(threads()).every((url) => url.startsWith("https://w.slack.com/")));
});

test("done threads fold away, newest first, and a new reply brings one back", () => {
  const key = `slack:C1:300.000100@${today(60)}`;
  const v = { ...view, done: { [key]: NOW } };
  const body = threads(DATA, v);
  assert.deepEqual(
    body.done.map((t) => [t.title, t.doneKey, t.done]),
    [["Is the <build> broken?", key, true]],
  );
  assert.ok(!titles(body).flat().includes("Is the <build> broken?"));

  // A new reply moves latestTs, which changes the key.
  const replied: SlackData = {
    ...DATA,
    threads: DATA.threads.map((t) => (t.ts === "300.000100" ? { ...t, latestTs: today(200) } : t)),
  };
  assert.deepEqual(threads(replied, v).done, []);
});

test("a done thread needs no summary button", () => {
  const long: SlackData = {
    ...DATA,
    threads: [thread("C1", "300.000100", { latestTs: today(60), needsYou: "mentioned you" })],
  };
  const key = `slack:C1:300.000100@${today(60)}`;
  assert.equal(threads(long).summarise, true);
  assert.equal(threads(long, { ...view, done: { [key]: NOW } }).summarise, false);
});
