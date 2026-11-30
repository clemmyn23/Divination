import assert from "node:assert/strict";
import { test } from "node:test";

import { NOW, view } from "../../../../test/helpers.ts";
import { github } from "../index.ts";
import type { GithubData } from "../types.ts";
import { pr, DATA } from "./model.harness.ts";

test("PRs that need you become needs-you items with their reasons", () => {
  const items = github.attention(DATA, view);
  assert.deepEqual(items, [
    {
      key: "o/r#1",
      title: "Change 1",
      reason: "touches billing, rotation, CI passing",
      parts: [{ who: "ann" }, { tag: "rotation" }, "touches billing, CI passing"],
      url: "https://git.example.com/o/r/pull/1",
      at: NOW - 86_400_000,
      doneKey: "pr:o/r#1@aaa111",
    },
    {
      key: "o/r#2",
      title: "Change 2",
      reason: "quick win, CI passing",
      parts: [{ who: "ann" }, { tag: "direct" }, "quick win, CI passing"],
      url: "https://git.example.com/o/r/pull/2",
      at: NOW - 86_400_000,
      doneKey: "pr:o/r#2@sha2",
    },
  ]);
  assert.deepEqual(
    github.model(DATA, view).map((p) => p.id),
    ["prs", "my-prs"],
  );
});

test("a PR's needs-you item carries the same key, so ticking either clears both", () => {
  const data: GithubData = { login: "me", prs: [pr(1, "review_now")] };
  assert.equal(github.attention(data, view)[0].doneKey, "pr:o/r#1@aaa111");
});

test("a PR's needs-you item names its author, then carries the same lozenges as the queue, then the other reasons", () => {
  const data: GithubData = {
    login: "me",
    prs: [
      pr(1, "review_now", { author: "kit", byCrew: true }),
      pr(2, "quick_win", { rank: { score: 1, bucket: "quick_win", reasons: ["rotation"] } }),
    ],
  };
  const [crew, plain] = github.attention(data, view);
  // The author sits beside the crew lozenge; "rotation" is a lozenge, so it is not said again in words.
  assert.deepEqual(crew.parts, [
    { who: "kit" },
    { tag: "raised by crew member", kind: "crew" },
    { tag: "rotation" },
    "touches billing, CI passing",
  ]);
  assert.equal(crew.reason, "touches billing, rotation, CI passing, raised by crew member"); // the plain words are unchanged
  assert.deepEqual(plain.parts, [{ who: "ann" }, { tag: "rotation" }]); // nothing left to say in words
});

test("validate checks every field the panel prints, so a half-shaped file is refused before it is drawn", () => {
  const good: GithubData = { login: "me", prs: [pr(1, "review_now")] };
  assert.deepEqual(github.validate(good), []);
  const broken = (over: object) =>
    github.validate({ login: "me", prs: [{ ...pr(1, "review_now"), ...over }] });
  assert.match(broken({ rank: { bucket: "review_now", score: 1 } }).join(), /rank\.reasons/);
  assert.match(broken({ additions: "many" }).join(), /additions/);
  assert.match(broken({ ci: "exploded" }).join(), /ci/);
  assert.match(broken({ title: 7 }).join(), /title/);
  assert.match(broken({ createdAt: "yesterday" }).join(), /createdAt/);
  assert.match(
    broken({ rank: { bucket: "nonsense", score: 1, reasons: [] } }).join(),
    /rank\.bucket/,
  );
});

test("a PR raised by a crew member says so where it needs me", () => {
  const data: GithubData = {
    login: "me",
    prs: [pr(1, "review_now", { byCrew: true }), pr(2, "review_now")],
  };
  const reasons = github.attention(data, view).map((a) => a.reason);
  assert.ok(reasons[0].endsWith("raised by crew member"));
  assert.ok(!reasons[1].includes("crew member"));
});
