// The shape of the settings: config/defaults.yaml with config/local.yaml merged over it.

export type Transport = "api" | "ics" | "inbox";

export interface SlackConversationConfig {
  id: string;
  name: string;
  dm?: boolean;
}

export interface SlackGroupConfig {
  name: string;
  kind: "digest" | "alerts";
  conversations: SlackConversationConfig[];
}

export interface RiskPath {
  pattern: string;
  label: string;
  weight: number;
}

export interface Config {
  me: { name: string; email: string; timezone: string };
  sources: string[];
  tick: { minutes: number; days: number[]; start: string; end: string };
  staleAfterMinutes: number;
  /** The same limit for a source fed by hand through its inbox, which is read far less often. */
  inboxStaleAfterMinutes: number;
  /** PRs and other waiting things older than this are folded into "stale tasks". 0 never folds. */
  hideOlderThanDays: number;
  enrich: { maxBudgetUsd: number };
  /**
   * Claude can do the reads that are otherwise started by hand, for sources on the inbox
   * transport. `onRefresh` is whether Refresh now starts them, unless I chose otherwise
   * for a source on the page. `throttleMinutes` is how soon after a source's last such
   * read Refresh now may start another; it limits only these Claude calls, never a plain
   * refresh. `everyMinutes` names the sources the live timer also reads, by source id,
   * and how often; a source that is not named, or is given 0, is never read on the timer.
   */
  claudeReads: {
    onRefresh: boolean;
    throttleMinutes: number;
    timeoutMinutes: number;
    everyMinutes: Record<string, number>;
  };
  server: { port: number };
  github: {
    transport: Transport;
    host: string;
    review: {
      model: string;
      /**
       * Drafting a review asks first when the PR changes more lines than this, added plus
       * removed: a big review takes Claude longer and costs more. 0 never asks.
       */
      confirmOverLines: number;
    };
    /** My own PRs. Comments from these GitHub usernames are not counted as waiting on an answer. */
    mine: { ignoreCommenters: string[] };
    /**
     * Fixing my own PRs. `clones` maps "owner/repo" to the absolute path of my local clone;
     * a repository that is not listed gets no Fix button, and with none listed the
     * feature is off.
     */
    fix: {
      clones: Record<string, string>;
      model: string;
      /** The most one fix may spend. `enrich.maxBudgetUsd` does not apply to a fix. */
      maxBudgetUsd: number;
      timeoutMinutes: number;
      /** Attempts in a row on one PR before it is handed back to me. */
      maxAttempts: number;
      /** A fix that changes a path matching one of these globs is thrown away. */
      neverTouch: string[];
      /** A fix that changes more files than this is thrown away. */
      maxFiles: number;
    };
    rank: {
      riskPaths: RiskPath[];
      docsPattern: string;
      quickWinMaxLines: number;
      largeLines: number;
    };
    /**
     * The review crew I am in, if any. Left empty there is no crew: nothing is a rotation
     * pick, nobody is a crew member and no review channel is read.
     */
    crew: {
      /** The crew's GitHub team. A review asked of it and of me in one action is a rotation pick. */
      rotationTeam: string;
      /** GitHub usernames of the crew's members. A PR one of them raises may bypass the crew's review. */
      members: string[];
      /** The Slack channel where the crew's reviews are asked for, and the reactions that mean "skip this one". */
      reviewChannel: { channelId: string; skipReactions: string[] };
    };
  };
  slack: {
    transport: Transport;
    workspaceUrl: string;
    /** The workspace's team id (`T…`). When set, Slack links open the Slack app instead of the browser. */
    teamId: string;
    userId: string;
    /** How far back Slack is read, in hours. */
    windowHours: number;
    /** How far back Slack is read on a Monday, so the weekend does not use up the window. */
    mondayWindowHours: number;
    /** Authors (names, or bot ids) whose threads are left out when nobody else wrote in them. */
    muteAuthors: string[];
    groups: SlackGroupConfig[];
    dynamic: { postedWithinDays: number; exclude: string[] };
    alerts: { firing: string; resolved: string };
    summary: { model: string; minMessages: number };
    /** The Claude run that sweeps Slack: its model, and the connector tools it may use (read-only ones). */
    sweep: { model: string; tools: string[] };
  };
  calendar: {
    transport: Transport;
    dayStart: string;
    dayEnd: string;
    /** The Claude run that reads the calendar: its model, and the connector tools it may use (read-only ones). */
    read: { model: string; tools: string[] };
  };
}
