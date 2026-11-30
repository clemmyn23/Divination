import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import {
  addWorktree,
  changedSince,
  commitAll,
  fetchBranches,
  push,
  removeWorktree,
  snapshot,
  startMerge,
  tampered,
} from "../git.ts";
import { plain, exec, git, skip, BRANCH, setup } from "./git.harness.ts";

test(
  "hooks in the clone's own hooks folder do not run for the commit or the push",
  { skip },
  async () => {
    const s = setup();
    const ran = join(s.root, "hook-ran");
    for (const hook of ["pre-commit", "commit-msg", "pre-push"]) {
      const file = join(s.clone, ".git", "hooks", hook);
      writeFileSync(file, `#!/bin/sh\necho ran >> "${ran}"\nexit 1\n`);
      chmodSync(file, 0o755);
    }
    // The hooks are live: an ordinary commit in the clone is stopped by them.
    writeFileSync(join(s.clone, "x.txt"), "x\n");
    git(s.clone, "add", "-A");
    assert.throws(() => git(s.clone, "commit", "-q", "-m", "stopped"));
    assert.ok(existsSync(ran));
    writeFileSync(ran, "");
    git(s.clone, "reset", "-q", "--hard");

    await fetchBranches(exec, s.clone, BRANCH, "main");
    const tree = await addWorktree(exec, s.clone, s.tree, s.head);
    writeFileSync(join(s.tree, "c.txt"), "added\n");
    const sha = await commitAll(exec, tree, "Fix it");
    await push(exec, tree, BRANCH);
    assert.equal(readFileSync(ran, "utf8"), "");
    assert.equal(git(s.origin, "rev-parse", `refs/heads/${BRANCH}`), sha);
  },
);

test(
  "a replaced .git file is noticed, and git never reads what it points at",
  { skip },
  async () => {
    const s = setup();
    await fetchBranches(exec, s.clone, BRANCH, "main");
    const tree = await addWorktree(exec, s.clone, s.tree, s.head);
    assert.equal(tree.dir, s.tree);
    assert.equal(tree.gitDir, join(s.clone, ".git", "worktrees", "acme-monolith-501"));
    assert.equal(tampered(tree), false);
    const before = await snapshot(exec, tree);

    // What a model with write access to the folder could do: point .git at a folder of its
    // own, whose config names a program for git to run.
    const ran = join(s.root, "planted-program-ran");
    mkdirSync(join(s.tree, "evil", "refs"), { recursive: true });
    mkdirSync(join(s.tree, "evil", "objects"));
    writeFileSync(join(s.tree, "evil", "HEAD"), "ref: refs/heads/main\n");
    writeFileSync(
      join(s.tree, "evil", "config"),
      `[core]\n\trepositoryformatversion = 0\n\tfsmonitor = "touch ${ran}; false"\n`,
    );
    writeFileSync(join(s.tree, ".git"), "gitdir: evil\n");
    writeFileSync(join(s.tree, "c.txt"), "added\n");
    assert.equal(tampered(tree), true);

    // Git is told where its own folder is, so the planted one is only files to it.
    assert.ok((await changedSince(exec, tree, before)).includes("c.txt"));
    assert.ok(!existsSync(ran));

    await removeWorktree(exec, s.clone, s.tree);
    assert.ok(!existsSync(s.tree) && !existsSync(ran));
    assert.equal(git(s.clone, "worktree", "list").split("\n").length, 1);
  },
);

test("a .git that has become a folder, or gone, counts as tampered", { skip }, async () => {
  const s = setup();
  await fetchBranches(exec, s.clone, BRANCH, "main");
  const tree = await addWorktree(exec, s.clone, s.tree, s.head);
  assert.equal(tampered({ ...tree, dir: join(s.root, "nowhere") }), true);
  assert.equal(tampered({ ...tree, dir: s.clone }), true); // the clone's .git is a folder
  assert.equal(tampered({ ...tree, dotGit: "gitdir: somewhere else\n" }), true);
  assert.equal(tampered(tree), false);
});

test("hooks the repository itself configures run for no step at all", { skip }, async () => {
  const s = setup();
  const ran = join(s.root, "hook-ran");
  const hooks = join(s.root, "configured-hooks");
  mkdirSync(hooks);
  for (const hook of [
    "post-checkout",
    "reference-transaction",
    "pre-commit",
    "commit-msg",
    "post-commit",
    "pre-push",
    "post-merge",
    "pre-merge-commit",
  ]) {
    writeFileSync(join(hooks, hook), `#!/bin/sh\necho ${hook} >> "${ran}"\n`);
    chmodSync(join(hooks, hook), 0o755);
  }
  git(s.clone, "config", "core.hooksPath", hooks);

  // The hooks are live: making a worktree the ordinary way runs them.
  await addWorktree(plain, s.clone, join(s.work, "ordinary"), s.head);
  assert.ok(existsSync(ran));
  await removeWorktree(plain, s.clone, join(s.work, "ordinary"));
  writeFileSync(ran, "");

  await fetchBranches(exec, s.clone, BRANCH, "main");
  const tree = await addWorktree(exec, s.clone, s.tree, s.head);
  await startMerge(exec, tree, "main");
  const before = await snapshot(exec, tree);
  writeFileSync(join(s.tree, "a.txt"), "one\nTWO from both\nthree\n");
  await changedSince(exec, tree, before);
  await commitAll(exec, tree, "Merge main");
  await push(exec, tree, BRANCH);
  await removeWorktree(exec, s.clone, s.tree);
  assert.equal(readFileSync(ran, "utf8"), "");
});
