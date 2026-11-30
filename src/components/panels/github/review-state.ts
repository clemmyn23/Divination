// What a review's dialog holds, what it would send, and what it keeps across a reload.
// Plain functions: the dialog is a form over these.

import type { DraftModel } from "../../../sources/github/model.ts";
import type { PostRequest } from "../../../state/api.tsx";

export type ReviewEvent = PostRequest["event"];

/** One tickable entry: the summary, or a note by its place in the draft. */
export interface Pick {
  /** "summary", or a note's index as a string. */
  pick: string;
  on: boolean;
  text: string;
}

/** The form's values: each entry's tick and text, the kind of review, my own message. */
export interface ReviewValues {
  picks: Pick[];
  event: ReviewEvent;
  message: string;
}

const KINDS: Record<ReviewEvent, string> = {
  COMMENT: "Comment",
  APPROVE: "Approve",
  REQUEST_CHANGES: "Request changes",
};

/** The kinds of review, in the order they are offered. */
export const EVENTS = Object.entries(KINDS) as [ReviewEvent, string][];

/**
 * A draft as its dialog first shows it. Nothing is ticked, and Comment is the kind
 * selected whatever the draft says: an approval or a change request only goes out when
 * I pick it.
 */
export function freshValues(draft: DraftModel): ReviewValues {
  return {
    picks: [
      { pick: "summary", on: false, text: draft.summary },
      ...draft.findings.map((finding, index) => ({
        pick: String(index),
        on: false,
        text: finding.comment,
      })),
    ],
    event: "COMMENT",
    message: "",
  };
}

/**
 * What Post would send: only what is ticked and still has words in it. A note is named
 * by its place in the draft and carries only its text. The file and line it goes on are
 * read from the stored draft on the server; the page has no way to say where one lands.
 * The draft's fingerprint goes too: the server refuses if the draft has been rerun since.
 */
export function toRequest(key: string, draft: DraftModel, values: ReviewValues): PostRequest {
  const ticked = values.picks.filter((entry) => entry.on && entry.text.trim() !== "");
  const summary = ticked.find((entry) => entry.pick === "summary");
  return {
    key,
    draft: draft.fingerprint,
    event: values.event,
    message: values.message,
    ...(summary ? { summary: summary.text } : {}),
    notes: ticked
      .filter((entry) => entry.pick !== "summary")
      .map((entry) => ({ index: Number(entry.pick), text: entry.text })),
  };
}

/** What the Post button says it will send. */
export function postLabel(request: PostRequest): string {
  const count = request.notes.length;
  const what = count === 0 ? "Post" : `Post ${count} ${count === 1 ? "comment" : "comments"}`;
  return `${what} · ${KINDS[request.event] ?? KINDS.COMMENT}`;
}

/** An approval may be bare; a comment or a change request must say something. */
export function hasSomething(request: PostRequest): boolean {
  return (
    request.notes.length > 0 ||
    request.message.trim() !== "" ||
    request.summary !== undefined ||
    request.event === "APPROVE"
  );
}

/** What a posted review came to, in words. */
export function postedText(answer: { comments?: number; inBody?: number }): string {
  const comments = answer.comments ?? 0;
  const inBody = answer.inBody ?? 0;
  const parts = [
    ...(comments > 0
      ? [comments === 1 ? "1 comment on a line" : `${comments} comments on lines`]
      : []),
    ...(inBody > 0 ? [`${inBody} in the overall comment`] : []),
  ];
  return parts.length > 0 ? `Posted: ${parts.join(", ")}.` : "Posted.";
}

const REVIEW_KEY = "divination-review";

function allKept(): Record<string, unknown> {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(REVIEW_KEY) ?? "null");
    return saved !== null && typeof saved === "object" && !Array.isArray(saved)
      ? (saved as Record<string, unknown>)
      : {};
  } catch {
    return {}; // nothing usable was kept
  }
}

/**
 * Keep a dialog's values in this tab, so a reload does not undo my ticks; `null` drops
 * them. They are kept with the draft's fingerprint, and are only ever put back on that
 * very draft.
 */
export function keep(key: string, fingerprint: string, values: ReviewValues | null): void {
  try {
    const all = allKept();
    if (values === null) {
      delete all[key];
    } else {
      all[key] = { draft: fingerprint, ...values };
    }
    sessionStorage.setItem(REVIEW_KEY, JSON.stringify(all));
  } catch {
    // Storage can be blocked; the ticks then last until the page reloads.
  }
}

/**
 * What was kept for this draft, laid over how it first shows; or just how it first
 * shows, when nothing was kept, what was kept is junk, or it was kept for another draft
 * (a rerun starts clean).
 */
export function kept(key: string, fingerprint: string, fresh: ReviewValues): ReviewValues {
  const all = allKept();
  const was = Object.hasOwn(all, key) ? all[key] : null;
  if (was === null || typeof was !== "object") {
    return fresh;
  }
  const saved = was as { draft?: unknown; picks?: unknown; event?: unknown; message?: unknown };
  if (saved.draft !== fingerprint) {
    return fresh;
  }
  const entries = new Map<unknown, { on?: unknown; text?: unknown }>();
  for (const entry of Array.isArray(saved.picks) ? (saved.picks as unknown[]) : []) {
    if (entry !== null && typeof entry === "object") {
      entries.set((entry as { pick?: unknown }).pick, entry);
    }
  }
  return {
    picks: fresh.picks.map((entry) => {
      const before = entries.get(entry.pick);
      return before === undefined
        ? entry
        : {
            pick: entry.pick,
            on: before.on === true,
            text: typeof before.text === "string" ? before.text : entry.text,
          };
    }),
    event:
      typeof saved.event === "string" && Object.hasOwn(KINDS, saved.event)
        ? (saved.event as ReviewEvent)
        : fresh.event,
    message: typeof saved.message === "string" ? saved.message : fresh.message,
  };
}
