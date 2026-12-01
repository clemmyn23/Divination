import { isDone } from "../../core/pipeline/done.ts";
import { isOld } from "../../core/pipeline/old.ts";
import type { PanelModel, View } from "../../core/pipeline/types.ts";
import { hashOf } from "../../core/platform/cache.ts";
import { asRecord } from "../../core/util/guards.ts";
import { when } from "../../core/util/time.ts";
import { panel } from "../models.ts";
import { myPrsModel } from "./mine.model.ts";
import { postedKey } from "./review/post.ts";
import type { Bucket, Ci, GithubData, PullRequest } from "./types.ts";

/** The lozenge on a PR raised by a member of the review crew: such a PR may bypass the crew's review. */
export const CREW = "raised by crew member";

/** The buckets that count as waiting on me. */
export const NEEDS_YOU: Bucket[] = ["review_now", "quick_win", "flagged"];

/** The key that marks a PR done. It includes the head commit, so new commits bring the PR back. */
export const prDoneKey = (pr: PullRequest) => `pr:${pr.key}@${pr.headSha}`;

/** Names a PR's drafted review: the PR at its head commit. A new commit needs a new draft. */
export const reviewKey = (pr: PullRequest): string => `${pr.key}@${pr.headSha}`;

/** One note of a drafted review. */
export interface FindingModel {
  file: string;
  line: string;
  severity: string;
  comment: string;
}

/** A drafted review of a PR at its head commit. */
export interface DraftModel {
  /** A fingerprint of the stored draft. Sent back with a post, so the server can refuse a stale one. */
  fingerprint: string;
  /** In plain words: "request changes". */
  verdict: string;
  summary: string;
  findings: FindingModel[];
  /** "Posted 10:42", or "" when it has not been posted. */
  posted: string;
}

/** One PR of the review queue: a title and one meta line. */
export interface QueueItem {
  /** `owner/repo#number` */
  key: string;
  title: string;
  url: string;
  author: string;
  additions: number;
  deletions: number;
  ci: Ci;
  /** How the review was asked of me: the lozenge on the meta line. */
  request: string;
  /** Raised by a member of the review crew. */
  byCrew: boolean;
  /** The ranking's reasons that the marks and lozenges do not already show, joined with ", ". */
  why: string;
  /** In a bucket that waits on me: it can be drafted. */
  needsYou: boolean;
  /** Names this PR's draft to the server: `owner/repo#number@sha`. */
  reviewKey: string;
  /** What to ask before a review of this PR is drafted, because it is a big one. "" asks nothing. */
  confirmReview: string;
  draft?: DraftModel;
  doneKey: string;
  done: boolean;
}

/** The review queue: PRs grouped by what to do with them. */
export interface QueueBody {
  /** In a fixed order. A group with nothing in it is left out. */
  groups: { id: string; title: string; items: QueueItem[] }[];
  /** PRs opened longer ago than `hideOlderThanDays`. */
  stale: QueueItem[];
  /** PRs I ticked off. */
  done: QueueItem[];
}

// `id` names the group's section on the page, which remembers the ones I folded shut.
const GROUPS: { id: string; title: string; buckets: Bucket[] }[] = [
  { id: "needs-you", title: "Needs you", buckets: NEEDS_YOU },
  { id: "waiting", title: "Waiting on authors", buckets: ["blocked"] },
  { id: "covered", title: "Covered or low priority", buckets: ["skip", "excluded"] },
];

// Already shown on the meta line by the CI mark and the request lozenge.
const SHOWN_ELSEWHERE = new Set(["rotation", "CI passing", "CI failing"]);

const CI_WORDS = new Set<unknown>(["pass", "fail", "pending", "none"]);

// Counts and the CI word are checked, not trusted: the data may have come from a dropped file.

/** A count that is a real number, otherwise 0. */
export const count = (n: unknown): number => (typeof n === "number" && Number.isFinite(n) ? n : 0);

/** One of the four CI words, otherwise "none". */
export const ciOf = (value: unknown): Ci => (CI_WORDS.has(value) ? (value as Ci) : "none");

/** A word or a number as text; anything else as nothing. */
const text = (value: unknown): string =>
  typeof value === "string" ? value : typeof value === "number" ? String(value) : "";

/** The cached review of a PR as a draft, when what is cached really is one. */
function draftOf(value: unknown, key: string, view: View): DraftModel | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const v = value as { verdict?: unknown; summary?: unknown; findings?: unknown };
  if (
    typeof v.verdict !== "string" ||
    typeof v.summary !== "string" ||
    !Array.isArray(v.findings)
  ) {
    return undefined;
  }
  const at = view.done[postedKey(key)];
  return {
    fingerprint: hashOf(value),
    verdict: v.verdict.replaceAll("_", " "),
    summary: v.summary,
    findings: v.findings.map((f: unknown) => {
      const note = asRecord(f);
      return {
        file: text(note.file),
        line: text(note.line),
        severity: text(note.severity),
        comment: text(note.comment),
      };
    }),
    posted: at === undefined ? "" : `Posted ${when(at, view.now, view.config.me.timezone)}`,
  };
}

const thousands = (n: number) => n.toLocaleString("en-US");

/** The question a big PR's review is held for: one that changes more lines than `github.review.confirmOverLines`. */
function confirmReview(pr: PullRequest, view: View): string {
  const limit = view.config.github.review.confirmOverLines;
  const lines = count(pr.additions) + count(pr.deletions);
  if (limit <= 0 || lines <= limit) {
    return "";
  }
  return `This PR changes ${thousands(lines)} lines. A review of more than ${thousands(limit)} takes Claude longer and costs more.`;
}

function item(pr: PullRequest, view: View): QueueItem {
  const needsYou = NEEDS_YOU.includes(pr.rank.bucket);
  const key = reviewKey(pr);
  const draft = needsYou ? draftOf(view.enrich["pr-review"]?.[key], key, view) : undefined;
  const doneKey = prDoneKey(pr);
  return {
    key: pr.key,
    title: pr.title,
    url: pr.url,
    author: pr.author,
    additions: count(pr.additions),
    deletions: count(pr.deletions),
    ci: ciOf(pr.ci),
    request: pr.request,
    byCrew: pr.byCrew === true,
    why: pr.rank.reasons.filter((r) => !SHOWN_ELSEWHERE.has(r)).join(", "),
    needsYou,
    reviewKey: key,
    confirmReview: needsYou ? confirmReview(pr, view) : "",
    ...(draft ? { draft } : {}),
    doneKey,
    done: isDone(doneKey, view),
  };
}

function queueBody(data: GithubData, view: View): QueueBody {
  const done = data.prs.filter((pr) => isDone(prDoneKey(pr), view));
  const open = data.prs.filter((pr) => !isDone(prDoneKey(pr), view));
  const stale = open.filter((pr) => isOld(pr.createdAt, view));
  const fresh = open.filter((pr) => !isOld(pr.createdAt, view));
  const items = (prs: PullRequest[]) => prs.map((pr) => item(pr, view));
  return {
    groups: GROUPS.map(({ id, title, buckets }) => ({
      id,
      title,
      items: items(fresh.filter((pr) => buckets.includes(pr.rank.bucket))),
    })).filter((group) => group.items.length > 0),
    stale: items(stale),
    done: items(done),
  };
}

/**
 * The review queue, as data: PRs grouped by what to do with them. PRs opened longer ago
 * than `hideOlderThanDays` are set apart, and so are the ones ticked off by hand. My own
 * PRs follow in a panel of their own; both are short, so the two share a column.
 */
export function githubModel(data: GithubData, view: View): PanelModel[] {
  return [
    panel(
      "review-queue",
      { id: "prs", title: "Review queue", tint: "blush", size: "short" },
      queueBody(data, view),
    ),
    myPrsModel(data, view),
  ];
}
