import { NOW, view } from "../../../../test/helpers.ts";
import { githubPanels } from "../panel.ts";
import type { Bucket, GithubData, PullRequest } from "../types.ts";

export function pr(number: number, bucket: Bucket, over: Partial<PullRequest> = {}): PullRequest {
  return {
    key: `o/r#${number}`,
    repo: "o/r",
    number,
    title: `Change ${number}`,
    url: `https://git.example.com/o/r/pull/${number}`,
    author: "ann",
    headSha: number === 1 ? "aaa111" : `sha${number}`,
    createdAt: NOW - 86_400_000,
    updatedAt: NOW,
    draft: false,
    additions: 1200,
    deletions: 34,
    changedFiles: 3,
    paths: ["src/app.ts"],
    ci: "pass",
    request: "rotation",
    reviewedByMeAtHead: false,
    rank: { score: 3, bucket, reasons: ["touches billing", "rotation", "CI passing"] },
    ...over,
  };
}

export const DATA: GithubData = {
  login: "me",
  prs: [
    pr(1, "review_now"),
    pr(2, "quick_win", {
      rank: { score: 1, bucket: "quick_win", reasons: ["quick win", "CI passing"] },
      request: "direct",
    }),
    pr(3, "blocked", {
      ci: "fail",
      rank: { score: 0, bucket: "blocked", reasons: ["CI failing"] },
    }),
    pr(4, "skip", { rank: { score: 0, bucket: "skip", reasons: ["docs only"] }, request: "team" }),
  ],
};

// ---- The review dialog ----

export const DRAFT = {
  verdict: "request_changes",
  summary: "Adds an avatar menu.",
  findings: [
    { file: "src/a.ts", line: "3", severity: "blocker", comment: "The handler is never removed." },
    { file: "src/b.ts", line: "9-12", severity: "nit", comment: "Rename `x`." },
  ],
};

export const drafted = (draft: object = DRAFT, done: Record<string, number> = {}) =>
  githubPanels(DATA, { ...view, done, enrich: { "pr-review": { "o/r#1@aaa111": draft } } })[0].html;
