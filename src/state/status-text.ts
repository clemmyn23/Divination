// What the status line says, as plain functions of what the server reported.

import type { Status } from "./api.tsx";

/** Whether the server has answered yet, and whether its last answer came. */
export type Connection = "waiting" | "online" | "offline";

/** A time as this browser's clock shows it: 14:05, or 14:05:09. */
export function clock(ms: number, withSeconds = false): string {
  return new Date(ms).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    ...(withSeconds ? { second: "2-digit" } : {}),
    hour12: false,
  });
}

/** How long something took: "0.4 s", "12 s". */
export function seconds(ms: number): string {
  const s = ms / 1000;
  return `${s >= 10 ? Math.round(s) : Math.round(s * 10) / 10} s`;
}

/** One line per source: is it being read, when was it last read, or why did it fail. */
export function breakdown(sources: Status["sources"]): string {
  const width = Math.max(0, ...sources.map((s) => s.title.length));
  return sources
    .map((s) => {
      const name = s.title.padEnd(width);
      if (s.state === "running") {
        return `… ${name}  ${s.asking ? "Claude is reading…" : "reading…"}`;
      }
      if (s.state === "failed") {
        return `✗ ${name}  failed: ${s.error ?? "unknown error"}`;
      }
      if (!s.at) {
        return `✓ ${name}  never read`;
      }
      if (s.byHand) {
        return `✓ ${name}  read by hand at ${clock(s.at)}`;
      }
      return `✓ ${name}  updated ${clock(s.at)}${typeof s.ms === "number" ? ` in ${seconds(s.ms)}` : ""}`;
    })
    .join("\n");
}

/**
 * The status line. Nothing before the server's first answer; that it is not running when
 * it does not answer; otherwise what it is doing. A note (why the last press was not
 * taken) stands in for it until the next answer.
 */
export function statusText(
  status: Status | null,
  connection: Connection,
  note: string | null = null,
): string {
  if (connection === "offline") {
    return "server not running";
  }
  if (status === null) {
    return "";
  }
  if (note !== null) {
    return note;
  }
  const { job } = status;
  if (job?.name.startsWith("fix:")) {
    const at = status.fix;
    return at ? `fixing ${at.key}${at.total > 1 ? `, ${at.index} of ${at.total}` : ""}` : "fixing…";
  }
  if (job) {
    const running = status.sources.filter((s) => s.state === "running");
    const reading = running.length > 0 ? ` ${running.map((s) => s.title).join(", ")}` : "";
    // Claude is at work for a sparkle button, or for a source it is reading after Refresh now.
    const asking = job.name.startsWith("enrich") || running.some((s) => s.asking);
    return asking ? `asking Claude…${reading}` : `updating…${reading}`;
  }
  if (status.lastJob && !status.lastJob.ok) {
    return `failed: ${status.lastJob.error}`;
  }
  if (!status.live) {
    return "paused";
  }
  return status.nextTickAt ? `next update ${clock(status.nextTickAt)}` : "live";
}
