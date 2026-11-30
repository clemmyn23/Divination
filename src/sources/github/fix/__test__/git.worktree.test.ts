import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import {
  addWorktree,
  changedSince,
  checkClone,
  commitAll,
  fetchBranches,
  push,
  removeWorktree,
  snapshot,
  sweepWorktrees,
} from "../git.ts";
import { exec, git, skip, BRANCH, setup } from "./git.harness.ts";

test("the clone must be a repository whose origin is this one", { skip }, async () => {
  const s = setup();
  git(s.clone, "remote", "set-url", "origin", "git@git.example.com:acme/monolith.git");
  await checkClone(exec, s.clone, "git.example.com", "acme/monolith");
  await assert.rejects(
    checkClone(exec, s.clone, "git.example.com", "acme/other"),
    /origin is not acme\/other/,
  );
  await assert.rejects(
    checkClone(exec, s.root, "git.example.com", "acme/monolith"),
    /not a git repository/,
  );
  await assert.rejects(
    checkClone(exec, join(s.root, "nowhere"), "git.example.com", "acme/monolith"),
    /not a git repository/,
  );
});

test(
  "a branch with slashes is fetched, checked out detached and pushed back",
  { skip },
  async () => {
    const s = setup();
    assert.deepEqual(await fetchBranches(exec, s.clone, BRANCH, "main"), { headSha: s.head });
    const tree = await addWorktree(exec, s.clone, s.tree, s.head);
    assert.equal(git(s.tree, "rev-parse", "HEAD"), s.head);
    assert.equal(git(s.tree, "rev-parse", "--abbrev-ref", "HEAD"), "HEAD"); // detached

    const before = await snapshot(exec, tree);
    writeFileSync(join(s.tree, "c.txt"), "added\n");
    assert.deepEqual(await changedSince(exec, tree, before), ["c.txt"]);
    const sha = await commitAll(exec, tree, "ABC-101: fix Style check\n\nAdded the file.");
    await push(exec, tree, BRANCH);

    assert.equal(git(s.origin, "rev-parse", `refs/heads/${BRANCH}`), sha);
    assert.equal(git(s.origin, "rev-parse", `${sha}^`), s.head);
    assert.equal(
      git(s.origin, "log", "-1", "--format=%s%n%n%b", sha),
      "ABC-101: fix Style check\n\nAdded the file.",
    );
  },
);

test(
  "the same branch checked out in the clone does not stop the worktree, and the clone is left alone",
  { skip },
  async () => {
    const s = setup();
    git(s.clone, "checkout", "-q", BRANCH);
    writeFileSync(join(s.clone, "scratch.txt"), "the owner's unsaved work\n");
    await fetchBranches(exec, s.clone, BRANCH, "main");
    const tree = await addWorktree(exec, s.clone, s.tree, s.head);
    writeFileSync(join(s.tree, "c.txt"), "added\n");
    await commitAll(exec, tree, "Fix it");
    await push(exec, tree, BRANCH);
    await removeWorktree(exec, s.clone, s.tree);

    assert.equal(git(s.clone, "rev-parse", "--abbrev-ref", "HEAD"), BRANCH);
    assert.equal(git(s.clone, "rev-parse", "HEAD"), s.head); // its branch was not moved under it
    assert.equal(readFileSync(join(s.clone, "scratch.txt"), "utf8"), "the owner's unsaved work\n");
    assert.equal(git(s.clone, "stash", "list"), "");
  },
);

test("removing and sweeping leave nothing behind, and never throw", { skip }, async () => {
  const s = setup();
  await fetchBranches(exec, s.clone, BRANCH, "main");
  await addWorktree(exec, s.clone, s.tree, s.head);
  writeFileSync(join(s.tree, "half-done.txt"), "uncommitted\n");
  await removeWorktree(exec, s.clone, s.tree);
  assert.ok(!existsSync(s.tree));
  assert.equal(git(s.clone, "worktree", "list").split("\n").length, 1);
  await removeWorktree(exec, s.clone, s.tree); // already gone

  await addWorktree(exec, s.clone, s.tree, s.head);
  mkdirSync(join(s.work, "stray"));
  writeFileSync(join(s.work, "stray", "junk"), "x");
  await sweepWorktrees(exec, [s.clone], s.work);
  assert.ok(!existsSync(s.tree) && !existsSync(join(s.work, "stray")));
  assert.equal(git(s.clone, "worktree", "list").split("\n").length, 1);

  await sweepWorktrees(exec, [s.clone], join(s.root, "no-such-folder"));
  await sweepWorktrees(exec, [join(s.root, "not-a-clone")], s.work);
});
