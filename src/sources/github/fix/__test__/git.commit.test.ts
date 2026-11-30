import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import {
  addWorktree,
  changedSince,
  commitAll,
  fetchBranches,
  markersLeft,
  push,
  snapshot,
  startMerge,
} from "../git.ts";
import { ENV, exec, git, skip, BRANCH, setup } from "./git.harness.ts";

test("ignored files are not counted and not committed", { skip }, async () => {
  const s = setup();
  await fetchBranches(exec, s.clone, BRANCH, "main");
  const tree = await addWorktree(exec, s.clone, s.tree, s.head);
  const before = await snapshot(exec, tree);
  mkdirSync(join(s.tree, "ignored"));
  writeFileSync(join(s.tree, "ignored", "x"), "planted\n");
  writeFileSync(join(s.tree, "c.txt"), "added\n");
  assert.deepEqual(await changedSince(exec, tree, before), ["c.txt"]);
  const sha = await commitAll(exec, tree, "Fix it");
  assert.deepEqual(git(s.tree, "show", "--name-only", "--format=", sha).split("\n"), ["c.txt"]);
});

test(
  "nothing changed means nothing to list, and a commit of nothing is refused",
  { skip },
  async () => {
    const s = setup();
    await fetchBranches(exec, s.clone, BRANCH, "main");
    const tree = await addWorktree(exec, s.clone, s.tree, s.head);
    const before = await snapshot(exec, tree);
    assert.deepEqual(await changedSince(exec, tree, before), []);
    await assert.rejects(commitAll(exec, tree, "Nothing"), /could not commit/);
  },
);

test("a push to a branch that moved is refused and nothing is forced", { skip }, async () => {
  const s = setup();
  await fetchBranches(exec, s.clone, BRANCH, "main");
  const tree = await addWorktree(exec, s.clone, s.tree, s.head);

  const other = join(s.root, "other");
  execFileSync("git", ["clone", "-q", "-b", BRANCH, s.origin, other], {
    env: { ...process.env, ...ENV },
    stdio: "ignore",
  });
  git(other, "config", "user.name", "Someone Else");
  git(other, "config", "user.email", "else@example.com");
  writeFileSync(join(other, "theirs.txt"), "theirs\n");
  git(other, "add", "-A");
  git(other, "commit", "-q", "-m", "their commit");
  git(other, "push", "-q", "origin", BRANCH);
  const theirs = git(other, "rev-parse", "HEAD");

  writeFileSync(join(s.tree, "c.txt"), "added\n");
  await commitAll(exec, tree, "Fix it");
  await assert.rejects(push(exec, tree, BRANCH), /the branch moved/);
  assert.equal(git(s.origin, "rev-parse", `refs/heads/${BRANCH}`), theirs);
});

test("names git would put in quotes are listed as they are", { skip }, async () => {
  const s = setup();
  // A file with an accent in its name, changed on both sides.
  git(s.clone, "checkout", "-q", BRANCH);
  const head = s.commit(s.clone, { "café.txt": "from the branch\n" }, "branch adds a file");
  git(s.clone, "push", "-q", "origin", BRANCH);
  git(s.clone, "checkout", "-q", "main");
  s.commit(s.clone, { "café.txt": "from main\n" }, "main adds the same file");
  git(s.clone, "push", "-q", "origin", "main");

  await fetchBranches(exec, s.clone, BRANCH, "main");
  const tree = await addWorktree(exec, s.clone, s.tree, head);
  assert.deepEqual((await startMerge(exec, tree, "main")).conflicted.toSorted(), [
    "a.txt",
    "café.txt",
  ]);
  assert.deepEqual(await markersLeft(exec, tree, ["café.txt"]), ["café.txt"]);

  const before = await snapshot(exec, tree);
  mkdirSync(join(s.tree, ".github", "workflows"), { recursive: true });
  writeFileSync(join(s.tree, ".github", "workflows", 'é "new".yml'), "on: push\n");
  assert.deepEqual(await changedSince(exec, tree, before), ['.github/workflows/é "new".yml']);
});
