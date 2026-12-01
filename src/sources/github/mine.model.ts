import { isDone } from "../../core/pipeline/done.ts";
import { isOld } from "../../core/pipeline/old.ts";
import type { PanelModel, View } from "../../core/pipeline/types.ts";
import { panel } from "../models.ts";
import { tried } from "./fix/rules.ts";
import { ciOf, count } from "./model.ts";
import type { Ci, GithubData, MyPull, ReviewState, Waits } from "./types.ts";

/** One of my PRs: a title and one meta line. */
export interface MyItem {
  /** `owner/repo#number` */
  key: string;
  title: string;
  url: string;
  additions: number;
  deletions: number;
  ci: Ci;
  /** "approved", "changes requested" or "". */
  verdict: string;
  /** Why it waits, in the words the marks and the verdict do not already say. */
  why: string;
  /** It calls for me now. */
  needsYou: boolean;
  /** What the latest fix attempt did, as one line, or "". Times in it are already written out. */
  fixNote: string;
  /** A Fix button belongs on this PR now. */
  canFix: boolean;
  doneKey: string;
  done: boolean;
}

/** My own open PRs, grouped by what each is waiting on. */
export interface MyPrsBody {
  /**
   * In a fixed order; a group with nothing in it is left out. `fixAll` is how many PRs
   * this group's Fix all button covers, and 0 means the group has no such button.
   */
  groups: { on: Waits["on"]; title: string; items: MyItem[]; fixAll: number }[];
  /** PRs with nothing new for longer than `hideOlderThanDays`. */
  stale: MyItem[];
  /** PRs I ticked off. */
  done: MyItem[];
}

const GROUPS: { title: string; on: Waits["on"] }[] = [
  { title: "Needs you", on: "me" },
  { title: "To fix", on: "fix" },
  { title: "Waiting on others", on: "others" },
  { title: "Drafts", on: "draft" },
];

const VERDICT: Record<ReviewState, string> = {
  approved: "approved",
  changes_requested: "changes requested",
  none: "",
};

// Already shown on the meta line by the CI mark and the verdict's lozenge.
const SHOWN_ELSEWHERE = new Set(["CI failing", "CI running", "changes requested"]);

// The groups whose PRs are mine to act on. Fix all works through these, in this order.
const MINE_TO_FIX: Waits["on"][] = ["me", "fix"];

/**
 * The key that marks one of my PRs done. It includes the head commit and what the PR is
 * waiting on, so a new commit, a new comment or a CI failure brings the PR back.
 */
export const myDoneKey = (pr: MyPull) =>
  `mine:${pr.key}@${pr.headSha}:${pr.waits.reasons.join(",")}`;

/**
 * The PRs that Fix all covers, in the panel's order: fixable ones in the open groups. A PR
 * folded away as old, or ticked off, is left out; it keeps its own Fix button, so fixing a
 * long-quiet PR is always a deliberate press.
 */
export function openFixable(mine: MyPull[], view: View): MyPull[] {
  const open = mine.filter(
    (pr) => pr.fix?.can && !isDone(myDoneKey(pr), view) && !isOld(pr.updatedAt, view),
  );
  return MINE_TO_FIX.flatMap((on) => open.filter((pr) => pr.waits.on === on));
}

/** A time today as `10:42`, an earlier day as `23 Nov`, in my time zone. */
function when(at: number, view: View): string {
  const timeZone = view.config.me.timezone;
  const day = (ms: number) =>
    new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric", month: "short" }).format(
      new Date(ms),
    );
  if (day(at) !== day(view.now)) {
    return day(at);
  }
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(at));
}

/** What the latest attempt at fixing this PR did, as one line; and at the limit, that it is over to me. */
function fixNote(pr: MyPull, view: View): string {
  const last = pr.fix?.last;
  if (pr.fix?.spent) {
    const said = tried(view.config.github.fix.maxAttempts);
    return `${said[0].toUpperCase()}${said.slice(1)}.${last ? ` Last: ${last.text}` : ""}`;
  }
  if (last?.outcome === "pushed") {
    return `Fix pushed ${when(last.at, view)}: ${last.text}${pr.ci === "pending" ? " Waiting on CI." : ""}`;
  }
  if (last?.outcome === "gave-up") {
    return `Could not fix: ${last.text}`;
  }
  return last ? `Fix failed: ${last.text}` : "";
}

function item(pr: MyPull, view: View): MyItem {
  const doneKey = myDoneKey(pr);
  return {
    key: pr.key,
    title: pr.title,
    url: pr.url,
    additions: count(pr.additions),
    deletions: count(pr.deletions),
    ci: ciOf(pr.ci),
    verdict: Object.hasOwn(VERDICT, pr.review) ? VERDICT[pr.review] : "",
    why: pr.waits.reasons.filter((r) => !SHOWN_ELSEWHERE.has(r)).join(", "),
    needsYou: pr.waits.on === "me",
    fixNote: fixNote(pr, view),
    canFix: pr.fix?.can === true,
    doneKey,
    done: isDone(doneKey, view),
  };
}

/**
 * My own open PRs, as data: grouped by what each is waiting on. PRs with nothing new for
 * longer than `hideOlderThanDays` are set apart, and so are the ones ticked off by hand.
 * A PR that can be fixed says so, and one that has been tried says what the last attempt did.
 */
export function myPrsModel(data: GithubData, view: View): PanelModel {
  const all = data.mine ?? [];
  const done = all.filter((pr) => isDone(myDoneKey(pr), view));
  const open = all.filter((pr) => !isDone(myDoneKey(pr), view));
  const stale = open.filter((pr) => isOld(pr.updatedAt, view));
  const fresh = open.filter((pr) => !isOld(pr.updatedAt, view));
  const items = (prs: MyPull[]) => prs.map((pr) => item(pr, view));

  // Fix all sits under the heading of the last group it covers: "To fix", or "Needs you" when that is all there is.
  const toFix = openFixable(all, view);
  const fixAllUnder =
    toFix.length < 2
      ? undefined
      : MINE_TO_FIX.findLast((on) => toFix.some((pr) => pr.waits.on === on));

  return panel(
    "my-prs",
    { id: "my-prs", title: "My PRs", tint: "sky", size: "short" },
    {
      groups: GROUPS.map(({ title, on }) => ({
        on,
        title,
        items: items(fresh.filter((pr) => pr.waits.on === on)),
        fixAll: on === fixAllUnder ? toFix.length : 0,
      })).filter((group) => group.items.length > 0),
      stale: items(stale),
      done: items(done),
    },
  );
}
