import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { fixOne, workRoot } from "../run.ts";
import { KEY, SHA, CONFLICTED, fixing, said, steps, ran, record } from "./run.harness.ts";

test("a failing PR is fixed: logs, worktree, Claude, commit, push, clean up", async () => {
  const s = await fixing();
  const result = await fixOne(s.ctx, KEY, { ask: s.ask });
  assert.deepEqual(result, {
    key: KEY,
    outcome: "pushed",
    text: "Moved the helper above the struct.",
  });

  assert.deepEqual(steps(s.calls), [
    "rev-parse --git-dir",
    "remote get-url",
    "teamcity run log",
    "fetch --no-tags",
    "rev-parse refs/remotes/origin/me/ABC-8",
    "worktree add",
    "rev-parse --absolute-git-dir",
    "add -A",
    "write-tree",
    "add -A",
    "write-tree",
    "diff --name-only",
    "add -A",
    "commit --no-verify",
    "rev-parse HEAD",
    "push --no-verify",
    "worktree prune",
  ]);

  const tree = join(workRoot(s.ctx), "o-r-8");
  const commit = s.calls.find((c) => c.includes("commit"))!;
  const push = s.calls.find((c) => c.includes("push"))!;
  // Every git call runs with hooks off, and every call in the worktree names git's own folder for it.
  assert.ok(
    s.calls
      .filter((c) => c[0] === "git")
      .every((c) => c[1] === "-c" && c[2].startsWith("core.hooksPath=")),
  );
  for (const inTree of s.calls.filter(
    (c) => c[0] === "git" && ["add", "write-tree", "diff", "commit", "push"].includes(said(c)[0]),
  )) {
    assert.ok(
      inTree.includes(`--work-tree=${tree}`) &&
        inTree.includes("--git-dir=/the/clone/.git/worktrees/o-r-8"),
      inTree.join(" "),
    );
  }
  assert.ok(!existsSync(tree));
  assert.equal(commit.at(-1), "ABC-8: fix Style check\n\nMoved the helper above the struct.");
  assert.deepEqual(push.slice(-2), ["origin", "HEAD:refs/heads/me/ABC-8"]);
  // Nothing is ever forced.
  assert.deepEqual(
    s.calls.filter((c) =>
      c.some((a) => /^(--force|-f|--force-with-lease)$/.test(a) || a.startsWith("+HEAD")),
    ),
    [],
  );

  assert.deepEqual(
    s.asked.map((j) => [j.dir, j.what, j.title, j.conflicted]),
    [[tree, "ci", "ABC-8: PR number 8", []]],
  );
  assert.deepEqual(s.asked[0].logs, [
    { name: "Style check", log: "Writer.cs(223,28): [SA1201] ZEBRAWORD\n" },
  ]);
  assert.deepEqual(record(s.ctx), [
    {
      at: s.ctx.now(),
      what: "ci",
      checks: ["Style check"],
      startSha: SHA,
      pushedSha: "fixsha",
      outcome: "pushed",
      text: "Moved the helper above the struct.",
      ranClaude: true,
      costUsd: 0.42,
    },
  ]);
});

test("each step is told as it happens, and nothing from the log or the files is logged", async () => {
  const s = await fixing();
  await fixOne(s.ctx, KEY, { ask: s.ask });
  assert.deepEqual(
    s.logged.filter(([e]) => e.startsWith("fix-")),
    [
      ["fix-start", { key: KEY, what: "ci" }],
      ["fix-step", { key: KEY, step: "reading the log of Style check" }],
      ["fix-step", { key: KEY, step: "making the worktree" }],
      ["fix-step", { key: KEY, step: "asking Claude" }],
      ["fix-step", { key: KEY, step: "checking the change" }],
      ["fix-step", { key: KEY, step: "committing" }],
      ["fix-step", { key: KEY, step: "pushing" }],
      ["fix-end", { key: KEY, outcome: "pushed", text: "Moved the helper above the struct." }],
    ],
  );
  assert.ok(!JSON.stringify(s.logged).includes("ZEBRAWORD"));
});

test("a conflicted PR gets the merge, and its CI is left for next time", async () => {
  const s = await fixing({
    pull: CONFLICTED,
    git: { "diff --name-only -z tree-before tree-after": { stdout: "a.txt\0" } },
  });
  const result = await fixOne(s.ctx, KEY, { ask: s.ask });
  assert.equal(result.outcome, "pushed");
  assert.ok(ran(s.calls, "merge --no-commit") && !ran(s.calls, "teamcity"));
  assert.deepEqual(said(s.calls.find((c) => c.includes("merge"))!), [
    "merge",
    "--no-commit",
    "--no-ff",
    "origin/main",
  ]);
  assert.deepEqual(
    s.asked.map((j) => [j.what, j.conflicted, j.logs]),
    [["conflicts", ["a.txt"], []]],
  );
  assert.ok(
    s.calls
      .find((c) => c.includes("commit"))!
      .at(-1)!
      .startsWith("Merge main into me/ABC-8\n\n"),
  );
  assert.ok(s.logged.some(([e, f]) => e === "fix-step" && f.step === "merging main"));
  assert.deepEqual(
    record(s.ctx).map((a) => [a.what, a.checks, a.outcome]),
    [["conflicts", [], "pushed"]],
  );
});
