import assert from "node:assert/strict";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import type { askForFix } from "../ask.ts";
import { fixOne, workRoot } from "../run.ts";
import { KEY, FAILING, CONFLICTED, fixing, steps, ran, record, stops } from "./run.harness.ts";

test("a fix that ends before Claude is asked is recorded but does not count", async () => {
  const early = { outcome: "failed", recorded: true, ranClaude: false };
  await stops(
    { git: { "teamcity run log": { code: 1 } } },
    { ...early, text: /^could not read any failing log$/ },
  );
  await stops(
    { pull: { ...FAILING, statuses: [{ state: "failure", context: "Style check" }] } },
    { ...early, text: /^could not read any failing log$/ },
  );
  await stops(
    { git: { "rev-parse refs/remotes/origin/": { stdout: "someone-elses-sha\n" } } },
    { ...early, text: /the branch moved/ },
  );
  await stops(
    { git: { " fetch ": { code: 1, stderr: "fatal: could not read from remote" } } },
    { ...early, text: /could not fetch the PR's branches/ },
  );
  await stops(
    { git: { "worktree add": { code: 128, stderr: "fatal: already exists" } } },
    { ...early, text: /could not make the worktree/, madeTree: true },
  );
  await stops(
    {
      pull: CONFLICTED,
      git: { "rev-parse -q --verify MERGE_HEAD": { code: 1 }, "merge --no-commit": { code: 0 } },
    },
    { ...early, text: /nothing to merge/ },
  );
});

test("when Claude cannot fix it, or changes nothing, nothing is pushed", async () => {
  const gaveUp = { outcome: "gave-up", recorded: true, ranClaude: true };
  await stops(
    {
      answer: {
        outcome: "cannot",
        summary: "Not fixed.",
        reason: "The build machine ran out of disk.",
      },
    },
    { ...gaveUp, text: /^The build machine ran out of disk\.$/ },
  );
  await stops(
    { git: { "write-tree": { stdout: "same-tree\n" } } },
    { ...gaveUp, text: /^Claude changed nothing$/ },
  );
});

test("a fix that breaks a rule, or that Claude could not finish, is thrown away", async () => {
  const failed = { outcome: "failed", recorded: true, ranClaude: true };
  const changed = (paths: string[]) => ({
    "diff --name-only -z tree-before tree-after": { stdout: `${paths.join("\0")}\0` },
  });
  await stops(
    { git: changed(["src/Writer.cs", ".github/workflows/ci.yml"]) },
    {
      ...failed,
      text: /^the fix changed \.github\/workflows\/ci\.yml, which a fix may not touch$/,
    },
  );
  await stops(
    { git: changed(Array.from({ length: 21 }, (_, i) => `src/f${i}.cs`)) },
    { ...failed, text: /^the fix changed 21 files; the limit is 20$/ },
  );
  await stops(
    { pull: CONFLICTED, git: { ...changed(["a.txt"]), " grep -l": { stdout: "a.txt\0" } } },
    { ...failed, text: /^a\.txt still has conflict markers$/ },
  );
  await stops(
    { answer: new Error("claude failed: timed out") },
    { ...failed, text: /^claude failed: timed out$/ },
  );
  await stops(
    { answer: new Error("claude answered in the wrong shape") },
    { ...failed, text: /wrong shape/ },
  );
});

test("a commit or a push that fails leaves nothing pushed on record", async () => {
  const s = await fixing({
    git: {
      "push --no-verify": { code: 1, stderr: " ! [rejected] HEAD -> me/ABC-8 (fetch first)" },
    },
  });
  const result = await fixOne(s.ctx, KEY, { ask: s.ask });
  assert.equal(result.outcome, "failed");
  assert.match(result.text, /the branch moved/);
  assert.ok(ran(s.calls, "worktree prune") && !existsSync(join(workRoot(s.ctx), "o-r-8")));
  assert.deepEqual(
    record(s.ctx).map((a) => [a.outcome, a.ranClaude, a.pushedSha]),
    [["failed", true, undefined]],
  );

  const t = await fixing({
    git: { "commit --no-verify": { code: 1, stderr: "error: gpg failed to sign the data" } },
  });
  const second = await fixOne(t.ctx, KEY, { ask: t.ask });
  assert.match(second.text, /could not commit the fix: error: gpg failed to sign the data/);
  assert.ok(!ran(t.calls, "push") && ran(t.calls, "worktree prune"));
});

test("a leftover worktree is swept before the fix starts", async () => {
  const s = await fixing();
  const leftover = join(workRoot(s.ctx), "o-r-3");
  mkdirSync(leftover, { recursive: true });
  await fixOne(s.ctx, KEY, { ask: s.ask });
  assert.ok(!existsSync(leftover));
  const sweep = steps(s.calls).indexOf("worktree prune");
  assert.ok(sweep >= 0 && sweep < steps(s.calls).indexOf("teamcity run log"));
});

test("a long reason is cut to fit a line", async () => {
  const s = await fixing({ answer: { outcome: "cannot", summary: "x", reason: "r".repeat(1000) } });
  const result = await fixOne(s.ctx, KEY, { ask: s.ask });
  assert.equal(result.text.length, 300);
  assert.ok(result.text.endsWith("…"));
});

test("a .git file changed while Claude worked throws the fix away, and git is not run on the worktree again", async () => {
  const s = await fixing();
  const tree = join(workRoot(s.ctx), "o-r-8");
  const ask: typeof askForFix = async (ctx, job) => {
    writeFileSync(join(job.dir, ".git"), "gitdir: evil\n"); // what a model with write access to the folder could do
    return s.ask(ctx, job);
  };
  const before = () => steps(s.calls).indexOf("write-tree");
  const result = await fixOne(s.ctx, KEY, { ask });
  assert.deepEqual(result, {
    key: KEY,
    outcome: "failed",
    text: "the worktree's .git file was changed, so the fix was thrown away",
  });
  // The snapshot before Claude was the last git command in the worktree.
  assert.deepEqual(steps(s.calls).slice(before() + 1), ["worktree prune"]);
  assert.ok(!existsSync(tree));
  assert.deepEqual(
    record(s.ctx).map((a) => [a.outcome, a.ranClaude, a.pushedSha]),
    [["failed", true, undefined]],
  );
});
