import { isDone } from "../../core/pipeline/done.ts";
import type { PanelModel, View } from "../../core/pipeline/types.ts";
import { startOfDay } from "../../core/util/time.ts";
import { panel } from "../models.ts";
import { emojify } from "./emoji.ts";
import { appLink } from "./normalise.ts";
import type { AlertCount, SlackConversation, SlackData, SlackThread } from "./types.ts";

/** The cache key, attention key and summary key of a thread. */
export const threadKey = (t: SlackThread) => `${t.channelId}:${t.ts}`;

/** The key that marks a thread done. It includes the latest reply, so a new reply brings the thread back. */
export const threadDoneKey = (t: SlackThread) => `slack:${t.channelId}:${t.ts}@${t.latestTs}`;

/** The key that marks an alert row done. It includes the newest alert, so a repeat brings the row back. */
export const alertDoneKey = (channelId: string, row: AlertCount) =>
  `alert:${channelId}:${row.title}@${row.latestTs}`;

/** A Slack timestamp (`seconds.micros`) in epoch milliseconds. */
export const tsMs = (ts: string) => Number(ts.split(".")[0]) * 1000;

/** A thread is on the page when something happened in it today, or it is waiting on me. */
export function isShown(thread: SlackThread, now: number, tz: string): boolean {
  return thread.needsYou !== undefined || tsMs(thread.latestTs) >= startOfDay(now, tz);
}

/** One thread: a title and one meta line. */
export interface ThreadRow {
  /** The summary, the excerpt or "(no text)", with emoji names already turned into emoji. */
  title: string;
  /** Where the thread opens: the Slack app when a team id is set, otherwise the web. */
  url: string;
  /** Where it is, who is in it (not for a direct message), how many messages, why it needs me. */
  meta: string[];
  needsYou: boolean;
  doneKey: string;
  done: boolean;
}

/** Today's threads by group, the ones waiting on me first. */
export interface SlackThreadsBody {
  /** "Nothing new in Slack today." or "Nothing left in Slack today.", when one applies. */
  quiet?: string;
  /** Whether a long enough thread still has no summary, so the button is offered. */
  summarise: boolean;
  /** In config order, "Posted in" last. A group with nothing open is left out. */
  groups: { name: string; threads: ThreadRow[] }[];
  /** Threads I ticked off, newest first. */
  done: ThreadRow[];
}

export interface AlertRow {
  count: number;
  title: string;
  url: string;
  state: AlertCount["state"];
  doneKey: string;
  done: boolean;
}

/** Each alert channel's alerts counted by title, with the quiet channels named. */
export interface SlackAlertsBody {
  /** No alert channels are set up. */
  none: boolean;
  /** Channels that still have an alert I have not ticked off. */
  channels: { name: string; rows: AlertRow[] }[];
  /** Channels with no alerts today, as "#name". */
  quiet: string[];
  done: AlertRow[];
}

const where = (c: SlackConversation) => (c.kind === "dm" ? c.name : `#${c.name}`);

function threadRow(thread: SlackThread, conversation: SlackConversation, view: View): ThreadRow {
  const summary = view.enrich["slack-summary"]?.[threadKey(thread)];
  const title =
    (typeof summary === "string" && summary !== "" ? summary : thread.summary) ||
    thread.excerpt ||
    "(no text)";
  // A direct message is named after the other person, so listing the authors would repeat it.
  const authors = conversation.kind === "dm" ? [] : [thread.authors.join(", ")];
  const doneKey = threadDoneKey(thread);
  return {
    title: emojify(title),
    url: appLink(thread.url, view.config.slack.teamId),
    meta: [
      where(conversation),
      ...authors,
      String(thread.messageCount),
      ...(thread.needsYou ? [thread.needsYou] : []),
    ],
    needsYou: thread.needsYou !== undefined,
    doneKey,
    done: isDone(doneKey, view),
  };
}

function threadsBody(data: SlackData, view: View): SlackThreadsBody {
  const tz = view.config.me.timezone;
  const byId = new Map(data.conversations.map((c) => [c.id, c]));
  const visible = data.threads.filter(
    (t) =>
      byId.has(t.channelId) && byId.get(t.channelId)!.kind !== "alerts" && isShown(t, view.now, tz),
  );
  if (visible.length === 0) {
    return { quiet: "Nothing new in Slack today.", summarise: false, groups: [], done: [] };
  }
  const done = visible.filter((t) => isDone(threadDoneKey(t), view));
  const shown = visible.filter((t) => !isDone(threadDoneKey(t), view));
  const row = (t: SlackThread) => threadRow(t, byId.get(t.channelId)!, view);

  const min = view.config.slack.summary.minMessages;
  const summaries = view.enrich["slack-summary"] ?? {};
  const summarise = shown.some(
    (t) =>
      t.messageCount >= min && t.text !== "" && !t.summary && summaries[threadKey(t)] === undefined,
  );

  // Groups in the order their conversations are listed, which is config order with "Posted in" last.
  const names = [
    ...new Set(data.conversations.filter((c) => c.kind !== "alerts").map((c) => c.group)),
  ];
  const groups = names
    .map((name) => ({
      name,
      threads: shown
        .filter((t) => byId.get(t.channelId)!.group === name)
        .toSorted(
          (a, b) =>
            Number(b.needsYou !== undefined) - Number(a.needsYou !== undefined) ||
            tsMs(b.latestTs) - tsMs(a.latestTs) ||
            b.latestTs.localeCompare(a.latestTs),
        )
        .map(row),
    }))
    .filter((group) => group.threads.length > 0);

  return {
    // Everything is ticked off: say so, or the panel is a folded "Done" and nothing else.
    ...(shown.length === 0 ? { quiet: "Nothing left in Slack today." } : {}),
    summarise,
    groups,
    done: done.toSorted((a, b) => tsMs(b.latestTs) - tsMs(a.latestTs)).map(row),
  };
}

function alertsBody(data: SlackData, view: View): SlackAlertsBody {
  const channels = data.conversations.filter((c) => c.kind === "alerts");
  const body: SlackAlertsBody = { none: channels.length === 0, channels: [], quiet: [], done: [] };
  for (const channel of channels) {
    const rows = (data.alerts[channel.id] ?? []).map((r): AlertRow => {
      const doneKey = alertDoneKey(channel.id, r);
      return {
        count: r.count,
        title: r.title,
        url: appLink(r.url, view.config.slack.teamId),
        state: r.state,
        doneKey,
        done: isDone(doneKey, view),
      };
    });
    if (rows.length === 0) {
      body.quiet.push(`#${channel.name}`);
      continue;
    }
    body.done.push(...rows.filter((r) => r.done));
    const open = rows.filter((r) => !r.done);
    if (open.length > 0) {
      body.channels.push({ name: channel.name, rows: open });
    } // otherwise everything here is ticked off
  }
  return body;
}

/**
 * Two panels, as data. Slack: today's threads by group, the ones waiting on me first.
 * Alerts: each alert channel's alerts counted by title, with the channels that had none
 * today named.
 */
export function slackModel(data: SlackData, view: View): PanelModel[] {
  return [
    panel("slack-threads", { id: "slack", title: "Slack", tint: "mint" }, threadsBody(data, view)),
    panel("slack-alerts", { id: "alerts", title: "Alerts", tint: "lilac" }, alertsBody(data, view)),
  ];
}
