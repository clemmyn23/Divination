import { NOW } from "../../../../test/helpers.ts";
import type { GithubData, MyPull, Waits } from "../types.ts";

export const DAY = 86_400_000;

export function mine(number: number, waits: Waits, over: Partial<MyPull> = {}): MyPull {
  return {
    key: `o/r#${number}`,
    repo: "o/r",
    number,
    title: `My change ${number}`,
    url: `https://git.example.com/o/r/pull/${number}`,
    headSha: `sha${number}`,
    createdAt: NOW - 3 * DAY,
    updatedAt: NOW - DAY,
    draft: waits.on === "draft",
    additions: 1200,
    deletions: 34,
    ci: "pass",
    review: "none",
    conflicts: false,
    unanswered: 0,
    waits,
    ...over,
  };
}

export const READY = mine(7, { on: "me", reasons: ["ready to merge"] }, { review: "approved" });

export const BROKEN = mine(
  8,
  { on: "fix", reasons: ["CI failing", "merge conflicts", "2 comments to answer"] },
  { ci: "fail", conflicts: true, unanswered: 2 },
);

export const WAITING = mine(
  9,
  { on: "others", reasons: ["CI running", "waiting on review"] },
  { ci: "pending" },
);

export const SECOND_LOOK = mine(
  10,
  { on: "others", reasons: ["waiting on a second look"] },
  { review: "changes_requested" },
);

export const DRAFT = mine(11, { on: "draft", reasons: [] }, { ci: "fail" });

export const DATA: GithubData = {
  login: "me",
  prs: [],
  mine: [READY, BROKEN, WAITING, SECOND_LOOK, DRAFT],
};
