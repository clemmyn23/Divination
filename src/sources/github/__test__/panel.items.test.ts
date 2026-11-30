import assert from "node:assert/strict";
import { test } from "node:test";

import { NOW, view } from "../../../../test/helpers.ts";
import { github } from "../index.ts";
import { githubPanels } from "../panel.ts";
import type { GithubData, PullRequest } from "../types.ts";
import { pr, DATA } from "./panel.harness.ts";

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
    github.panels(DATA, view).map((p) => p.id),
    ["prs", "my-prs"],
  );
});

test("a PR raised by a crew member carries a lozenge on its meta line, and says so where it needs me", () => {
  const data: GithubData = {
    login: "me",
    prs: [pr(1, "review_now", { byCrew: true }), pr(2, "review_now")],
  };
  const html = githubPanels(data, view)[0].html;
  assert.equal(html.match(/<span class="tag crew">raised by crew member<\/span>/g)!.length, 1);
  const first = html.slice(html.indexOf("Change 1"), html.indexOf("Change 2"));
  assert.ok(
    first.includes(
      '<span class="tag">rotation</span> · <span class="tag crew">raised by crew member</span>',
    ),
  );

  const reasons = github.attention(data, view).map((a) => a.reason);
  assert.ok(reasons[0].endsWith("raised by crew member"));
  assert.ok(!reasons[1].includes("crew member"));
});

test("every PR carries a tick; a PR marked done folds away, is not counted, and can be unticked", () => {
  const data: GithubData = {
    login: "me",
    prs: [pr(1, "review_now"), pr(2, "review_now"), pr(3, "blocked")],
  };
  const open = githubPanels(data, view)[0].html;
  assert.equal(open.match(/class="tick"/g)!.length, 3);
  assert.ok(open.includes('data-done="pr:o/r#1@aaa111" data-state="open"'));
  assert.ok(!open.includes("Done ·"));

  const v = { ...view, done: { "pr:o/r#1@aaa111": NOW, "pr:o/r#3@sha3": NOW } };
  const html = githubPanels(data, v)[0].html;
  assert.ok(html.includes('<h3 class="group">Needs you · 1</h3>'));
  assert.ok(!html.includes("Waiting on authors"));
  const fold = html.slice(html.indexOf('<details class="stale done">'));
  assert.ok(fold.startsWith('<details class="stale done">\n<summary>Done · 2</summary>'));
  assert.ok(fold.includes("Change 1") && fold.includes("Change 3") && !fold.includes("Change 2"));
  assert.ok(fold.includes('data-done="pr:o/r#1@aaa111" data-state="done"'));

  // New commits change the key, so the PR comes back.
  const moved: GithubData = { login: "me", prs: [pr(1, "review_now", { headSha: "bbb222" })] };
  assert.ok(!githubPanels(moved, v)[0].html.includes("Done ·"));
});

test("a PR's needs-you item carries the same key, so ticking either clears both", () => {
  const data: GithubData = { login: "me", prs: [pr(1, "review_now")] };
  assert.equal(github.attention(data, view)[0].doneKey, "pr:o/r#1@aaa111");
});

test("numbers and CI words that came from a hand-dropped file cannot carry markup into the page", () => {
  const hostile = {
    ...pr(1, "review_now"),
    additions: "<img src=x onerror=alert(1)>",
    deletions: '"><script>x</script>',
    ci: 'pass"><b>x</b>',
  } as unknown as PullRequest;
  const html = githubPanels({ login: "me", prs: [hostile] }, view)[0].html;
  assert.ok(!html.includes("<img") && !html.includes("<script>") && !html.includes("<b>x</b>"));
  assert.ok(html.includes('<span class="adds">+0</span> <span class="dels">−0</span>'));
  assert.ok(html.includes('<span class="ci-none">no CI</span>'));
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
