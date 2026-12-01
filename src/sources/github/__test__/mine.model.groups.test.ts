import assert from "node:assert/strict";
import { test } from "node:test";

import { NOW, view } from "../../../../test/helpers.ts";
import { myDoneKey, myPrsModel } from "../mine.model.ts";
import type { MyPrsBody } from "../mine.model.ts";
import { githubModel } from "../model.ts";
import type { GithubData, MyPull } from "../types.ts";
import { BROKEN, DATA, DAY, DRAFT, READY, mine } from "./mine.model.harness.ts";

const body = (data: GithubData = DATA, v = view) =>
  myPrsModel(data, v).body as unknown as MyPrsBody;
const only = (prs: MyPull[], v = view) => body({ login: "me", prs: [], mine: prs }, v);

test("my PRs are a sky panel that shares a column with the review queue, below it", () => {
  // Two short panels in a row fill one column, the first on top.
  assert.deepEqual(
    githubModel(DATA, view).map((p) => [p.id, p.title, p.tint, p.size, p.kind]),
    [
      ["prs", "Review queue", "blush", "short", "review-queue"],
      ["my-prs", "My PRs", "sky", "short", "my-prs"],
    ],
  );
  assert.deepEqual(githubModel(DATA, view)[1], myPrsModel(DATA, view));
});

test("they are grouped by what each waits on, in a fixed order, and an empty group is left out", () => {
  assert.deepEqual(
    body().groups.map((g) => [g.on, g.title, g.items.map((i) => i.key)]),
    [
      ["me", "Needs you", ["o/r#7"]],
      ["fix", "To fix", ["o/r#8"]],
      ["others", "Waiting on others", ["o/r#9", "o/r#10"]],
      ["draft", "Drafts", ["o/r#11"]],
    ],
  );
  assert.deepEqual(
    only([DRAFT]).groups.map((g) => g.title),
    ["Drafts"],
  );
});

test("each PR carries its title and what its meta line is drawn from: where, size, CI, the verdict, and why", () => {
  const items = body().groups.flatMap((g) => g.items);
  assert.deepEqual(items[0], {
    key: "o/r#7",
    title: "My change 7",
    url: "https://git.example.com/o/r/pull/7",
    additions: 1200,
    deletions: 34,
    ci: "pass",
    verdict: "approved",
    why: "ready to merge",
    needsYou: true,
    fixNote: "",
    canFix: false,
    doneKey: myDoneKey(READY),
    done: false,
  });
  assert.deepEqual(
    items.map((i) => [i.ci, i.verdict, i.why]),
    [
      ["pass", "approved", "ready to merge"],
      // The CI mark already says it is failing, so the words do not say it again.
      ["fail", "", "merge conflicts, 2 comments to answer"],
      ["pending", "", "waiting on review"],
      ["pass", "changes requested", "waiting on a second look"],
      ["fail", "", ""],
    ],
  );
});

test("only a PR that calls for me is marked so", () => {
  assert.deepEqual(
    body()
      .groups.flatMap((g) => g.items)
      .map((i) => i.needsYou),
    [true, false, false, false, false],
  );
});

test("with none open, and in data collected before my PRs were, the panel is empty", () => {
  const empty = { groups: [], stale: [], done: [] };
  assert.deepEqual(only([]), empty);
  assert.deepEqual(body({ login: "me", prs: [] }), empty);
});

test("a review state or a count that is not one is not trusted", () => {
  const odd = mine(
    7,
    { on: "me", reasons: [] },
    {
      review: "toString" as never,
      additions: "9" as never,
      ci: "weird" as never,
    },
  );
  const [item] = only([odd]).groups[0].items;
  assert.deepEqual([item.verdict, item.additions, item.ci], ["", 0, "none"]);
});

test("a PR with nothing new for longer than the limit folds into the stale list", () => {
  const quiet = mine(12, { on: "fix", reasons: ["CI failing"] }, { updatedAt: NOW - 46 * DAY });
  const b = only([READY, quiet]);
  assert.deepEqual(
    b.groups.map((g) => g.title),
    ["Needs you"],
  );
  assert.deepEqual(
    b.stale.map((i) => i.key),
    ["o/r#12"],
  );
});

test("a PR can be ticked off, and comes back when its commit or what it waits on changes", () => {
  assert.equal(
    myDoneKey(BROKEN),
    "mine:o/r#8@sha8:CI failing,merge conflicts,2 comments to answer",
  );
  const done = { ...view, done: { [myDoneKey(BROKEN)]: NOW } };
  const b = body(DATA, done);
  assert.ok(!b.groups.some((g) => g.on === "fix"));
  assert.deepEqual(
    b.done.map((i) => [i.key, i.done, i.doneKey]),
    [["o/r#8", true, myDoneKey(BROKEN)]],
  );

  const another = {
    ...BROKEN,
    unanswered: 3,
    waits: {
      on: "fix" as const,
      reasons: ["CI failing", "merge conflicts", "3 comments to answer"],
    },
  };
  const back = only([another], done);
  assert.deepEqual([back.done, back.groups.map((g) => g.title)], [[], ["To fix"]]);
});
