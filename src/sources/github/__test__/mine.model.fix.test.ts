import assert from "node:assert/strict";
import { test } from "node:test";

import { NOW, view } from "../../../../test/helpers.ts";
import { myPrsModel } from "../mine.model.ts";
import type { MyItem, MyPrsBody } from "../mine.model.ts";
import { myDoneKey } from "../mine.panel.ts";
import type { MyPull } from "../types.ts";
import { DAY, DRAFT, READY, WAITING, mine } from "./mine.panel.harness.ts";

const CAN = { can: true, spent: false };

const fixable = (number: number, over: Partial<MyPull> = {}) =>
  mine(number, { on: "fix", reasons: ["CI failing"] }, { ci: "fail", fix: CAN, ...over });

const bodyOf = (prs: MyPull[], v = view) =>
  myPrsModel({ login: "me", prs: [], mine: prs }, v).body as unknown as MyPrsBody;
const itemsOf = (prs: MyPull[], v = view): MyItem[] => {
  const body = bodyOf(prs, v);
  return [...body.groups.flatMap((g) => g.items), ...body.stale, ...body.done];
};

test("a PR that can be fixed says so, and one that cannot does not", () => {
  const items = itemsOf([
    fixable(8),
    { ...WAITING, fix: { can: false, spent: false } },
    DRAFT,
    READY,
  ]);
  assert.deepEqual(
    items.filter((i) => i.canFix).map((i) => i.key),
    ["o/r#8"],
  );
});

test("the last attempt is told in one line", () => {
  const at = NOW + 42 * 60_000; // 10:42 in Sydney
  const noted = (last: { outcome: "pushed" | "gave-up" | "failed"; text: string }) =>
    itemsOf([fixable(8, { fix: { can: true, spent: false, last: { at, ...last } } })])[0].fixNote;
  assert.equal(
    noted({ outcome: "pushed", text: "Moved the helper." }),
    "Fix pushed 10:42: Moved the helper.",
  );
  assert.equal(
    noted({ outcome: "gave-up", text: "The test needs a database change." }),
    "Could not fix: The test needs a database change.",
  );
  assert.equal(noted({ outcome: "failed", text: "<b>x</b>" }), "Fix failed: <b>x</b>");
  assert.equal(itemsOf([fixable(8)])[0].fixNote, "");
});

test("a pushed fix whose CI is still running says it is waiting on CI, and cannot be fixed again yet", () => {
  const running = mine(
    9,
    { on: "others", reasons: ["CI running", "waiting on review"] },
    {
      ci: "pending",
      fix: {
        can: false,
        spent: false,
        last: { at: NOW + 42 * 60_000, outcome: "pushed", text: "Moved the helper." },
      },
    },
  );
  const [item] = itemsOf([running]);
  assert.equal(item.fixNote, "Fix pushed 10:42: Moved the helper. Waiting on CI.");
  assert.equal(item.canFix, false);
});

test("an attempt from another day is dated", () => {
  const last = { at: NOW - 2 * DAY, outcome: "pushed" as const, text: "Moved the helper." };
  const [item] = itemsOf([fixable(8, { fix: { can: true, spent: false, last } })]);
  assert.equal(item.fixNote, "Fix pushed 23 Nov: Moved the helper.");
});

test("at the limit the button gives way to words", () => {
  const spent = fixable(8, {
    fix: {
      can: false,
      spent: true,
      last: { at: NOW, outcome: "gave-up", text: "The test needs a database change." },
    },
  });
  const [item] = itemsOf([spent]);
  assert.equal(item.canFix, false);
  assert.equal(item.fixNote, "Tried twice, over to you. Last: The test needs a database change.");
  const three = {
    ...view,
    config: {
      ...view.config,
      github: { ...view.config.github, fix: { ...view.config.github.fix, maxAttempts: 3 } },
    },
  };
  assert.ok(itemsOf([spent], three)[0].fixNote.startsWith("Tried 3 times, over to you."));
});

test("Fix all is offered when two or more open PRs can be fixed, on one group, and counts them", () => {
  const fixAll = (prs: MyPull[], v = view) => bodyOf(prs, v).groups.map((g) => [g.on, g.fixAll]);
  assert.deepEqual(fixAll([fixable(8), fixable(9)]), [["fix", 2]]);
  assert.deepEqual(
    fixAll([fixable(8), mine(9, { on: "fix", reasons: ["CI failing"] }, { ci: "fail" })]),
    [["fix", 0]],
  );
  const asked = (n: number) =>
    mine(
      n,
      { on: "me", reasons: ["changes requested", "CI failing"] },
      { ci: "fail", review: "changes_requested", fix: CAN },
    );
  // With nothing in "To fix", it sits under "Needs you".
  assert.deepEqual(fixAll([asked(8), asked(9)]), [["me", 2]]);
  // With both, it sits under the last group it covers.
  assert.deepEqual(fixAll([asked(8), fixable(9)]), [
    ["me", 0],
    ["fix", 2],
  ]);
});

test("Fix all leaves out PRs that are old or ticked off, which keep their own button", () => {
  const old = fixable(12, { updatedAt: NOW - 46 * DAY });
  const ticked = fixable(13);
  const needsMe = mine(
    14,
    { on: "me", reasons: ["changes requested", "CI failing"] },
    { ci: "fail", review: "changes_requested", fix: CAN },
  );
  const prs = [fixable(8), old, ticked, needsMe, { ...WAITING, fix: { can: false, spent: false } }];
  const done = { ...view, done: { [myDoneKey(ticked)]: NOW } };
  const body = bodyOf(prs, done);
  assert.deepEqual(
    body.groups.map((g) => [g.on, g.fixAll]),
    [
      ["me", 0],
      ["fix", 2],
      ["others", 0],
    ],
  );
  assert.deepEqual(
    [body.stale.map((i) => [i.key, i.canFix]), body.done.map((i) => [i.key, i.canFix])],
    [[["o/r#12", true]], [["o/r#13", true]]],
  );
});
