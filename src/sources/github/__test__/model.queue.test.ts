import assert from "node:assert/strict";
import { test } from "node:test";

import { NOW, view } from "../../../../test/helpers.ts";
import { githubModel } from "../model.ts";
import type { QueueBody } from "../model.ts";
import type { Bucket, GithubData, PullRequest } from "../types.ts";
import { DATA, pr } from "./model.harness.ts";

const DAY = 86_400_000;
const queue = (data: GithubData = DATA, v = view) =>
  githubModel(data, v)[0].body as unknown as QueueBody;
const prs = (list: PullRequest[]): GithubData => ({ login: "me", prs: list });
const shape = (body: QueueBody) =>
  body.groups.map((g) => [g.id, g.title, g.items.map((i) => i.key)]);

test("the first panel is a short blush one called the review queue", () => {
  const [panel] = githubModel(DATA, view);
  assert.deepEqual(
    [panel.id, panel.title, panel.tint, panel.size, panel.kind],
    ["prs", "Review queue", "blush", "short", "review-queue"],
  );
});

test("PRs are grouped by what to do with them, in a fixed order, and an empty group is left out", () => {
  assert.deepEqual(shape(queue()), [
    ["needs-you", "Needs you", ["o/r#1", "o/r#2"]],
    ["waiting", "Waiting on authors", ["o/r#3"]],
    ["covered", "Covered or low priority", ["o/r#4"]],
  ]);
  assert.deepEqual(shape(queue(prs([pr(3, "blocked")]))), [
    ["waiting", "Waiting on authors", ["o/r#3"]],
  ]);
});

test("each PR carries what its title and one meta line are drawn from", () => {
  const [first] = queue().groups[0].items;
  assert.deepEqual(first, {
    key: "o/r#1",
    title: "Change 1",
    url: "https://git.example.com/o/r/pull/1",
    author: "ann",
    additions: 1200,
    deletions: 34,
    ci: "pass",
    request: "rotation",
    byCrew: false,
    why: "touches billing", // the lozenge and the CI mark already say the rest
    needsYou: true,
    reviewKey: "o/r#1@aaa111",
    confirmReview: "",
    doneKey: "pr:o/r#1@aaa111",
    done: false,
  });
  assert.equal(queue().groups[1].items[0].ci, "fail");
  assert.equal(queue().groups[1].items[0].why, "");
});

test("only PRs that need me are marked so", () => {
  const items = queue().groups.flatMap((g) => g.items);
  assert.deepEqual(
    items.map((i) => i.needsYou),
    [true, true, false, false],
  );
});

test("a PR raised by a crew member says so", () => {
  const body = queue(prs([pr(1, "review_now", { byCrew: true }), pr(2, "review_now")]));
  assert.deepEqual(
    body.groups[0].items.map((i) => i.byCrew),
    [true, false],
  );
});

test("PRs older than the limit fold into one list at the end, and the groups hold only what is shown", () => {
  const old = [
    pr(5, "review_now", { createdAt: NOW - 46 * DAY }),
    pr(6, "blocked", { createdAt: NOW - 100 * DAY, ci: "fail" }),
  ];
  const body = queue(prs([...DATA.prs, ...old]));
  assert.deepEqual(
    body.stale.map((i) => i.key),
    ["o/r#5", "o/r#6"],
  );
  assert.deepEqual(
    body.groups.map((g) => g.items.length),
    [2, 1, 1],
  );
  // A stale PR that needs me can still be drafted from inside the accordion.
  assert.deepEqual([body.stale[0].needsYou, body.stale[0].reviewKey], [true, "o/r#5@sha5"]);
});

test("exactly at the limit is not stale, and a limit of 0 never folds", () => {
  assert.deepEqual(queue(prs([pr(5, "review_now", { createdAt: NOW - 45 * DAY })])).stale, []);
  const never = { ...view, config: { ...view.config, hideOlderThanDays: 0 } };
  const ancient = pr(6, "review_now", { createdAt: NOW - 900 * DAY });
  assert.deepEqual(queue(prs([ancient]), never).stale, []);
});

test("a queue with only stale PRs has no groups, and an empty queue has nothing at all", () => {
  const body = queue(prs([pr(5, "review_now", { createdAt: NOW - 60 * DAY })]));
  assert.deepEqual([body.groups, body.stale.length, body.done], [[], 1, []]);
  assert.deepEqual(queue(prs([])), { groups: [], stale: [], done: [] });
});

test("a PR marked done folds away and is not counted; new commits bring it back", () => {
  const data = prs([pr(1, "review_now"), pr(2, "review_now"), pr(3, "blocked")]);
  assert.deepEqual(queue(data).done, []);

  const v = { ...view, done: { "pr:o/r#1@aaa111": NOW, "pr:o/r#3@sha3": NOW } };
  const body = queue(data, v);
  assert.deepEqual(shape(body), [["needs-you", "Needs you", ["o/r#2"]]]);
  assert.deepEqual(
    body.done.map((i) => [i.key, i.done]),
    [
      ["o/r#1", true],
      ["o/r#3", true],
    ],
  );

  // New commits change the key, so the PR comes back.
  assert.deepEqual(queue(prs([pr(1, "review_now", { headSha: "bbb222" })]), v).done, []);
});

test("counts and the CI word are checked, not trusted: the data may have come from a dropped file", () => {
  const hostile = {
    ...pr(1, "review_now"),
    additions: "<img src=x onerror=alert(1)>",
    deletions: Number.NaN,
    ci: 'pass"><b>x</b>',
  } as unknown as PullRequest;
  const [item] = queue(prs([hostile])).groups[0].items;
  assert.deepEqual([item.additions, item.deletions, item.ci], [0, 0, "none"]);
});

test("text from GitHub is carried as it is: drawing it safely is the page's job", () => {
  const evil = pr(1, "review_now", {
    title: "<img src=x onerror=alert(1)>",
    author: '"><b>',
    url: "javascript:alert(1)",
  });
  const [item] = queue(prs([evil])).groups[0].items;
  assert.deepEqual(
    [item.title, item.author, item.url],
    ["<img src=x onerror=alert(1)>", '"><b>', "javascript:alert(1)"],
  );
});

const withLimit = (lines: number) => ({
  ...view,
  config: {
    ...view.config,
    github: {
      ...view.config.github,
      review: { ...view.config.github.review, confirmOverLines: lines },
    },
  },
});
const question = (additions: number, deletions: number, v = view, bucket: Bucket = "review_now") =>
  queue(prs([pr(1, bucket, { additions, deletions })]), v)
    .groups.flatMap((g) => g.items)
    .map((i) => i.confirmReview)[0];

test("a PR that changes more lines than the limit asks before it is reviewed", () => {
  assert.equal(question(2990, 10), ""); // 3,000 exactly is not over it
  assert.equal(
    question(2990, 11),
    "This PR changes 3,001 lines. A review of more than 3,000 takes Claude longer and costs more.",
  );
});

test("the limit is a setting, and 0 never asks", () => {
  assert.equal(
    question(400, 101, withLimit(500)),
    "This PR changes 501 lines. A review of more than 500 takes Claude longer and costs more.",
  );
  assert.equal(question(400, 100, withLimit(500)), "");
  assert.equal(question(90_000, 0, withLimit(0)), "");
});

test("a PR that is not waiting on me has no review to ask about", () => {
  assert.equal(question(9000, 0, view, "blocked"), "");
});
