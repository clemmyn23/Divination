import assert from "node:assert/strict";
import { test } from "node:test";

import { NOW, view } from "../../../../test/helpers.ts";
import { slack } from "../index.ts";
import { slackPanels } from "../panel.ts";
import type { SlackData } from "../types.ts";
import { today, OLD, thread, DATA, slackHtml } from "./panel.harness.ts";

test("there are two panels: Slack in mint and alerts in lilac", () => {
  assert.deepEqual(
    slackPanels(DATA, view).map((p) => [p.id, p.title, p.tint]),
    [
      ["slack", "Slack", "mint"],
      ["alerts", "Alerts", "lilac"],
    ],
  );
});

test("panel shows today's threads, needs-you first, summary over excerpt", () => {
  const v = { ...view, enrich: { "slack-summary": { "C1:300.000100": "Build is fixed." } } };
  const html = slackHtml(v);
  assert.ok(html.indexOf('thread needs-you"') < html.indexOf("Build is fixed."));
  assert.ok(html.indexOf('thread needs-you"') >= 0);
  assert.ok(!html.includes("old quiet excerpt"));
  assert.ok(!html.includes("Is the &lt;build&gt; broken?")); // replaced by its summary
  assert.ok(
    slackHtml().includes(
      '<button data-enrich="slack-summary" data-key="all">Summarise threads</button>',
    ),
  );
});

test("each thread is a linked title and one meta line that starts with where it is", () => {
  const html = slackHtml();
  assert.ok(
    html.includes(
      '<li class="item thread needs-you"><a href="https://w.slack.com/archives/C1/p200000100" target="_blank" rel="noopener noreferrer">Sam, can you confirm?</a>\n<p class="meta">#team-dev · Sam, Ana · 4 · mentioned you</p><button type="button" class="tick" data-done="slack:C1:200.000100@1795300000.000100" data-state="open"',
    ),
  );
  assert.ok(html.includes('<p class="meta">Ana · 1 · waiting on your reply</p>')); // a direct message has no #, and its name is the author
  assert.ok(html.includes("Is the &lt;build&gt; broken?"));
  assert.ok(html.includes('<p class="meta">#team-dev · Rio · 1</p>'));
});

test("each group is a section I can fold shut: open to start, named after the group", () => {
  const html = slackHtml();
  assert.deepEqual(
    html.match(
      /<details class="fold" data-fold="[^"]+" open>\n<summary><h3 class="group">.*<\/h3><\/summary>/g,
    ),
    [
      '<details class="fold" data-fold="Team" open>\n<summary><h3 class="group">Team</h3></summary>',
      '<details class="fold" data-fold="Posted in" open>\n<summary><h3 class="group">Posted in</h3></summary>',
    ],
  );
  // A group's name comes from my config, and is escaped wherever it lands.
  const odd = {
    ...DATA,
    conversations: DATA.conversations.map((c) =>
      c.group === "Team" ? { ...c, group: 'A "b" <c>' } : c,
    ),
  };
  const oddHtml = slackPanels(odd, view).find((p) => p.id === "slack")!.html;
  assert.ok(
    oddHtml.includes(
      '<details class="fold" data-fold="A &quot;b&quot; &lt;c&gt;" open>\n<summary><h3 class="group">A &quot;b&quot; &lt;c&gt;</h3></summary>',
    ),
  );
});

test("groups come in config order with Posted in last, needs-you first then newest, and empty groups are left out", () => {
  const html = slackHtml();
  const order = [
    "Team</h3>",
    "Ten minutes?",
    "Sam, can you confirm?",
    "Staging is back.",
    "Is the &lt;build&gt; broken?",
    "Posted in</h3>",
    "One message per release now.",
  ];
  const at = order.map((piece) => html.indexOf(piece));
  assert.ok(
    at.every((i) => i >= 0),
    JSON.stringify(at),
  );
  assert.deepEqual(
    at,
    [...at].toSorted((a, b) => a - b),
  );
  assert.ok(!html.includes("Starred</h3>"));
  assert.ok(!html.includes("Alerts</h3>"));
});

test("the summarise button is offered only while a long enough thread has no summary", () => {
  const all = { "C1:300.000100": "a", "C1:200.000100": "b" };
  assert.ok(!slackHtml({ ...view, enrich: { "slack-summary": all } }).includes("data-enrich"));
  const none: SlackData = {
    ...DATA,
    threads: [thread("C1", "400.000100", { latestTs: today(120), messageCount: 2 })],
  };
  assert.ok(
    !slackPanels(none, view)
      .find((p) => p.id === "slack")!
      .html.includes("data-enrich"),
  );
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
  const html = slackPanels(data, view).find((p) => p.id === "slack")!.html;
  assert.ok(html.includes("Sam asked about the &lt;build&gt;; Ana fixed it."));
  assert.ok(!html.includes("excerpt 300.000100"));
  assert.ok(!html.includes("data-enrich"));
});

test("a quiet day says so", () => {
  const html = slackPanels({ ...DATA, threads: [thread("C1", OLD)] }, view).find(
    (p) => p.id === "slack",
  )!.html;
  assert.equal(html, '<p class="quiet">Nothing new in Slack today.</p>');
});

test("when every thread is ticked off the panel says so, above the folded ones", () => {
  const one: SlackData = {
    ...DATA,
    threads: [thread("C1", "300.000100", { latestTs: today(60) })],
  };
  const done = { ...view, done: { [`slack:C1:300.000100@${today(60)}`]: NOW } };
  const html = slackPanels(one, done).find((p) => p.id === "slack")!.html;
  assert.ok(
    html.startsWith(
      '<p class="quiet">Nothing left in Slack today.</p>\n<details class="stale done">',
    ),
  );

  // While something is still open, the line is not there.
  assert.ok(
    !slackPanels(one, view)
      .find((p) => p.id === "slack")!
      .html.includes('class="quiet"'),
  );
  const two: SlackData = {
    ...DATA,
    threads: [...one.threads, thread("C1", "400.000100", { latestTs: today(120) })],
  };
  assert.ok(
    !slackPanels(two, done)
      .find((p) => p.id === "slack")!
      .html.includes('class="quiet"'),
  );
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
  const html = slackPanels(one, view).find((p) => p.id === "slack")!.html;
  assert.ok(html.includes(">📢 Release at 3</a>"));
  assert.ok(html.includes(">Agreed on Tuesday 👍</a>"));
  assert.ok(!html.includes(":loudspeaker:") && !html.includes(":partyparrot:"));
});

test("with a team id set, thread, alert and needs-you links open the Slack app; without one they stay web links", () => {
  const v = {
    ...view,
    config: { ...view.config, slack: { ...view.config.slack, teamId: "T02ABC" } },
  };
  const [slackPanel, alertsPanel] = slackPanels(DATA, v);
  assert.ok(
    slackPanel.html.includes(
      '<a href="slack://channel?team=T02ABC&amp;id=C1&amp;message=200.000100">Sam, can you confirm?</a>',
    ),
  );
  assert.ok(!slackPanel.html.includes("https://w.slack.com"));
  // The alert links in this fixture are not real message links, so they stay as they are.
  assert.ok(alertsPanel.html.includes('href="https://w.slack.com/archives/C2/p1"'));
  assert.equal(
    slack.attention(DATA, v)[0].url,
    "slack://channel?team=T02ABC&id=C1&message=200.000100",
  );

  assert.ok(
    slackHtml().includes('href="https://w.slack.com/archives/C1/p200000100" target="_blank"'),
  );
  assert.equal(slack.attention(DATA, view)[0].url, "https://w.slack.com/archives/C1/p200000100");
});
