import assert from "node:assert/strict";
import { test } from "node:test";

import { NOW, view } from "../../../../test/helpers.ts";
import { myPrsPanel } from "../mine.panel.ts";
import { githubPanels } from "../panel.ts";
import { DAY, mine, READY, DRAFT, DATA } from "./mine.panel.harness.ts";

test("my PRs are a sky panel that shares a column with the review queue, below it", () => {
  const panels = githubPanels(DATA, view);
  // Two short panels in a row fill one column, the first on top.
  assert.deepEqual(
    panels.map((p) => [p.id, p.title, p.tint, p.size]),
    [
      ["prs", "Review queue", "blush", "short"],
      ["my-prs", "My PRs", "sky", "short"],
    ],
  );
  assert.equal(panels[1].html, myPrsPanel(DATA, view).html);
});

test("they are grouped by what each waits on, with counts, and an empty group is left out", () => {
  const html = myPrsPanel(DATA, view).html;
  assert.deepEqual(html.match(/<h3 class="group">.*<\/h3>/g), [
    '<h3 class="group">Needs you · 1</h3>',
    '<h3 class="group">To fix · 1</h3>',
    '<h3 class="group">Waiting on others · 2</h3>',
    '<h3 class="group">Drafts · 1</h3>',
  ]);
  const onlyDraft = myPrsPanel({ login: "me", prs: [], mine: [DRAFT] }, view).html;
  assert.deepEqual(onlyDraft.match(/<h3 class="group">.*<\/h3>/g), [
    '<h3 class="group">Drafts · 1</h3>',
  ]);
});

test("each group is a section I can fold shut: open to start, named after what it waits on, its heading the handle", () => {
  const html = myPrsPanel(DATA, view).html;
  assert.deepEqual(
    html.match(
      /<details class="fold" data-fold="[a-z]+" open>\n<summary><h3 class="group">.*<\/h3><\/summary>/g,
    ),
    [
      '<details class="fold" data-fold="me" open>\n<summary><h3 class="group">Needs you · 1</h3></summary>',
      '<details class="fold" data-fold="fix" open>\n<summary><h3 class="group">To fix · 1</h3></summary>',
      '<details class="fold" data-fold="others" open>\n<summary><h3 class="group">Waiting on others · 2</h3></summary>',
      '<details class="fold" data-fold="draft" open>\n<summary><h3 class="group">Drafts · 1</h3></summary>',
    ],
  );
  // Each section holds its own PRs and nothing else.
  const toFix = html.slice(html.indexOf('data-fold="fix"'), html.indexOf('data-fold="others"'));
  assert.ok(
    toFix.includes("My change 8") &&
      toFix.trimEnd().endsWith('</ul>\n</details>\n<details class="fold"'),
  );
  assert.ok(!toFix.includes("My change 7") && !toFix.includes("My change 9"));
});

test("each PR is a title and one meta line: where, size, CI, the review's verdict, and why", () => {
  const html = myPrsPanel(DATA, view).html;
  assert.ok(
    html.includes(
      '<a href="https://git.example.com/o/r/pull/7" target="_blank" rel="noopener noreferrer">My change 7</a>',
    ),
  );
  const metas = html.match(/<p class="meta">.*<\/p>/g);
  assert.deepEqual(metas, [
    '<p class="meta">o/r#7 · <span class="adds">+1,200</span> <span class="dels">−34</span> · <span class="ci-pass">CI ✓</span> · <span class="tag">approved</span> · ready to merge</p>',
    // The CI mark already says it is failing, so the words do not say it again.
    '<p class="meta">o/r#8 · <span class="adds">+1,200</span> <span class="dels">−34</span> · <span class="ci-fail">CI ✗</span> · merge conflicts, 2 comments to answer</p>',
    '<p class="meta">o/r#9 · <span class="adds">+1,200</span> <span class="dels">−34</span> · <span class="ci-pending">CI …</span> · waiting on review</p>',
    '<p class="meta">o/r#10 · <span class="adds">+1,200</span> <span class="dels">−34</span> · <span class="ci-pass">CI ✓</span> · <span class="tag">changes requested</span> · waiting on a second look</p>',
    '<p class="meta">o/r#11 · <span class="adds">+1,200</span> <span class="dels">−34</span> · <span class="ci-fail">CI ✗</span></p>',
  ]);
});

test("only a PR that calls for me gets the star", () => {
  const html = myPrsPanel(DATA, view).html;
  assert.equal((html.match(/class="item pr needs-you"/g) ?? []).length, 1);
  assert.equal((html.match(/class="item pr"/g) ?? []).length, 4);
  assert.ok(html.indexOf("My change 7") > html.indexOf('class="item pr needs-you"'));
  assert.ok(html.indexOf("My change 7") < html.indexOf('class="item pr"'));
});

test("with none open, and in data collected before my PRs were, the panel says so", () => {
  assert.equal(
    myPrsPanel({ login: "me", prs: [], mine: [] }, view).html,
    '<p class="quiet">No open PRs of yours.</p>',
  );
  assert.equal(
    myPrsPanel({ login: "me", prs: [] }, view).html,
    '<p class="quiet">No open PRs of yours.</p>',
  );
});

test("text from GitHub is escaped", () => {
  const evil = mine(
    7,
    { on: "me", reasons: ["<b>why</b>"] },
    { title: "<img src=x onerror=alert(1)>", key: '"><i>', url: "javascript:alert(1)" },
  );
  const html = myPrsPanel({ login: "me", prs: [], mine: [evil] }, view).html;
  assert.ok(
    !html.includes("<img") &&
      !html.includes("<b>") &&
      !html.includes("<i>") &&
      !html.includes("javascript:"),
  );
  assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt;"));
});

test("a PR with nothing new for longer than the limit folds into the accordion", () => {
  const quiet = mine(12, { on: "fix", reasons: ["CI failing"] }, { updatedAt: NOW - 46 * DAY });
  const html = myPrsPanel({ login: "me", prs: [], mine: [READY, quiet] }, view).html;
  assert.ok(html.includes('<h3 class="group">Needs you · 1</h3>') && !html.includes("To fix"));
  assert.ok(html.indexOf("My change 12") > html.indexOf('<details class="stale">'));
  assert.ok(html.indexOf("My change 7") < html.indexOf('<details class="stale">'));
});
