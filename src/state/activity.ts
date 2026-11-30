// The activity log, as the page holds it: what the server has sent, oldest first.

import { clock } from "./status-text.ts";

/** One entry of the log. A line Claude is still writing grows as more of it arrives. */
export interface LogLine {
  id: number;
  at: number;
  level?: "info" | "error";
  text: string;
}

/** As many entries as the server keeps. */
export const LOG_MAX = 300;

/**
 * Take a line the server sent. One already held is replaced (sent again after a
 * reconnect, it may have grown); a newer one is added at the end; an older one that is
 * not held is dropped. Past the limit, the oldest goes.
 */
export function mergeLine(entries: LogLine[], line: LogLine): LogLine[] {
  const index = entries.findIndex((entry) => entry.id === line.id);
  if (index !== -1) {
    return entries.with(index, line);
  }
  if (entries.length > 0 && line.id <= entries.at(-1)!.id) {
    return entries;
  }
  const next = [...entries, line];
  return next.length > LOG_MAX ? next.slice(next.length - LOG_MAX) : next;
}

/** Add to the text of a line that is still being written. A line that is not held is ignored. */
export function appendMore(entries: LogLine[], more: { id: number; text: string }): LogLine[] {
  const index = entries.findIndex((entry) => entry.id === more.id);
  if (index === -1) {
    return entries;
  }
  const entry = entries[index];
  return entries.with(index, { ...entry, text: entry.text + more.text });
}

/** Each entry is a time and a line; an error is flagged, and any detail lines keep their place under it. */
export function formatLog(entries: LogLine[]): string {
  return entries
    .map((entry) => {
      const [first, ...rest] = entry.text.split("\n");
      const head = `${clock(entry.at, true)} ${entry.level === "error" ? "! " : " "}${first}`;
      return [head, ...rest.map((line) => `${" ".repeat(10)}${line}`)].join("\n");
    })
    .join("\n");
}
