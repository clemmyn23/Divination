import assert from "node:assert/strict";
import { test } from "node:test";

import { NOW, view } from "../../../../test/helpers.ts";
import { github } from "../index.ts";
import { myDoneKey, myPrsPanel } from "../mine.panel.ts";
import { DAY, mine, READY, BROKEN, WAITING, DRAFT, DATA } from "./mine.panel.harness.ts";

const ASKED = mine(
  13,
  { on: "me", reasons: ["changes requested", "CI failing"] },
  { review: "changes_requested", ci: "fail" },
);

test("a PR can be ticked off, and comes back when its commit or what it waits on changes", () => {
  assert.equal(
    myDoneKey(BROKEN),
    "mine:o/r#8@sha8:CI failing,merge conflicts,2 comments to answer",
  );
  const done = { ...view, done: { [myDoneKey(BROKEN)]: NOW } };
  const html = myPrsPanel(DATA, done).html;
  assert.ok(!html.includes("To fix"));
  assert.ok(html.indexOf("My change 8") > html.indexOf('<details class="stale done">'));
  assert.ok(html.includes(`data-done="${myDoneKey(READY)}" data-state="open"`));
  assert.ok(html.includes(`data-done="${myDoneKey(BROKEN)}" data-state="done"`));

  const another = {
    ...BROKEN,
    unanswered: 3,
    waits: {
      on: "fix" as const,
      reasons: ["CI failing", "merge conflicts", "3 comments to answer"],
    },
  };
  assert.ok(
    myPrsPanel({ login: "me", prs: [], mine: [another] }, done).html.includes(
      '<h3 class="group">To fix · 1</h3>',
    ),
  );
});

test("a PR of mine is in Needs you only when it is ready to merge or changes were requested, marked as mine", () => {
  assert.deepEqual(github.attention(DATA, view), [
    {
      key: "mine:o/r#7",
      title: "My change 7",
      reason: "your PR, ready to merge",
      parts: [{ tag: "your PR" }, "ready to merge"],
      url: "https://git.example.com/o/r/pull/7",
      at: NOW - DAY,
      doneKey: myDoneKey(READY),
    },
  ]);
  assert.deepEqual(
    github.attention({ login: "me", prs: [], mine: [ASKED, BROKEN, WAITING, DRAFT] }, view),
    [
      {
        key: "mine:o/r#13",
        title: "My change 13",
        reason: "your PR, changes requested, CI failing",
        parts: [{ tag: "your PR" }, "changes requested, CI failing"],
        url: "https://git.example.com/o/r/pull/13",
        at: NOW - DAY,
        doneKey: myDoneKey(ASKED),
      },
    ],
  );
  assert.deepEqual(github.attention({ login: "me", prs: [] }, view), []);
});

test("validate refuses PRs of mine in the wrong shape and accepts data without any", () => {
  assert.deepEqual(github.validate(DATA), []);
  assert.deepEqual(github.validate({ login: "me", prs: [] }), []);
  assert.deepEqual(github.validate({ login: "me", prs: [], mine: {} }), ["mine must be a list"]);
  const problems = github.validate({
    login: "me",
    prs: [],
    mine: [{ key: "o/r#7", ci: "green", waits: { on: "nobody" } }],
  });
  assert.ok(
    problems.includes("mine[0] needs headSha") &&
      problems.includes("mine[0].additions must be a number"),
  );
  assert.ok(problems.includes("mine[0].ci must be one of pass, fail, pending, none"));
  assert.ok(
    problems.includes("mine[0] needs waits.on") && problems.includes("mine[0] needs waits.reasons"),
  );
  assert.ok(!problems.includes("mine[0] needs key"));
});

test("validate checks a PR's fix state, and accepts a PR collected before there was one", () => {
  const withFix = (fix: unknown) =>
    github.validate({ login: "me", prs: [], mine: [{ ...READY, fix }] });
  assert.deepEqual(withFix({ can: true, spent: false }), []);
  assert.deepEqual(
    withFix({
      can: false,
      spent: true,
      last: { at: 5, outcome: "pushed", text: "Moved the helper." },
    }),
    [],
  );
  assert.deepEqual(withFix({ can: "yes" }), [
    "mine[0].fix must say can and spent as true or false",
  ]);
  assert.deepEqual(withFix("on"), ["mine[0].fix must say can and spent as true or false"]);
  assert.deepEqual(
    withFix({ can: true, spent: false, last: { at: "now", outcome: "pushed", text: 7 } }),
    ["mine[0].fix.last needs at, outcome and text"],
  );
  assert.deepEqual(github.validate({ login: "me", prs: [], mine: [READY] }), []);
});
