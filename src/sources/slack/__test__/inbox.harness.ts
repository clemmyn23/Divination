import { SLACK_LOCAL } from "../../../../test/fixtures/slack/api.ts";
import { contextWith } from "../../../../test/helpers.ts";

export const ctx = () =>
  contextWith({ ...SLACK_LOCAL, slack: { ...SLACK_LOCAL.slack, transport: "inbox" } });

export const START_OF_TODAY = Date.parse("2026-11-24T13:00:00Z") / 1000; // Sydney midnight, in seconds

export const today = (minutes: number) => `${START_OF_TODAY + minutes * 60}.000100`;

export const thread = (ts: string, over: object = {}) => ({
  ts,
  latestTs: ts,
  authors: ["Sam"],
  messageCount: 1,
  excerpt: `about ${ts}`,
  ...over,
});

export const swept = (conversations: object[]) => ({ conversations });
