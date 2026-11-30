import { view } from "../../../../test/helpers.ts";
import { slackPanels } from "../panel.ts";
import type { SlackData, SlackThread } from "../types.ts";

// NOW is Wednesday 10:00 in Sydney; the day started at 2026-11-24T13:00:00Z.
export const today = (minutesAfterMidnight: number) =>
  `${Date.parse("2026-11-24T13:00:00Z") / 1000 + minutesAfterMidnight * 60}.000100`;

export const OLD = "1795300000.000100"; // Sunday

export function thread(
  channelId: string,
  ts: string,
  over: Partial<SlackThread> = {},
): SlackThread {
  return {
    channelId,
    ts,
    url: `https://w.slack.com/archives/${channelId}/p${ts.replace(".", "")}`,
    authors: ["Sam", "Ana"],
    excerpt: `excerpt ${ts}`,
    text: "Sam: hi\nAna: hello",
    messageCount: 4,
    latestTs: ts,
    ...over,
  };
}

export const DATA: SlackData = {
  conversations: [
    { id: "C1", name: "team-dev", group: "Team", kind: "channel" },
    { id: "D1", name: "Ana", group: "Team", kind: "dm" },
    { id: "C3", name: "ui-guild", group: "Starred", kind: "channel" },
    { id: "C2", name: "svc-alerts", group: "Alerts", kind: "alerts" },
    { id: "C4", name: "usage-reports", group: "Alerts", kind: "alerts" },
    { id: "C7", name: "deploys", group: "Posted in", kind: "channel" },
  ],
  threads: [
    thread("C1", OLD, { excerpt: "old quiet excerpt" }),
    thread("C1", "300.000100", { latestTs: today(60), excerpt: "Is the <build> broken?" }),
    thread("C1", "200.000100", {
      latestTs: OLD,
      needsYou: "mentioned you",
      excerpt: "Sam, can you confirm?",
    }),
    thread("C1", "400.000100", {
      latestTs: today(120),
      messageCount: 1,
      authors: ["Rio"],
      excerpt: "Staging is back.",
    }),
    thread("D1", "500.000100", {
      latestTs: today(30),
      needsYou: "waiting on your reply",
      messageCount: 1,
      authors: ["Ana"],
      excerpt: "Ten minutes?",
    }),
    thread("C7", "600.000100", {
      latestTs: today(10),
      messageCount: 2,
      excerpt: "One message per release now.",
    }),
  ],
  alerts: {
    C2: [
      {
        title: "Triggered: 5xx <rate>",
        count: 3,
        state: "firing",
        latestTs: today(90),
        url: "https://w.slack.com/archives/C2/p1",
      },
      {
        title: "Recovered: queue depth",
        count: 1,
        state: "resolved",
        latestTs: today(80),
        url: "https://w.slack.com/archives/C2/p2",
      },
    ],
    C4: [],
  },
};

export const slackHtml = (v = view) => slackPanels(DATA, v).find((p) => p.id === "slack")!.html;
