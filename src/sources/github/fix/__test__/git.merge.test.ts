import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import {
  addWorktree,
  changedSince,
  commitAll,
  fetchBranches,
  markersLeft,
  snapshot,
  startMerge,
} from "../git.ts";
import { exec, git, skip, BRANCH, setup } from "./git.harness.ts";

test(
  "a merge lists what conflicted, and only what was changed after it counts",
  { skip },
  async () => {
    const s = setup();
    await fetchBranches(exec, s.clone, BRANCH, "main");
    const tree = await addWorktree(exec, s.clone, s.tree, s.head);
    assert.deepEqual(await startMerge(exec, tree, "main"), { conflicted: ["a.txt"] });
    assert.deepEqual(await markersLeft(exec, tree, ["a.txt"]), ["a.txt"]);

    const before = await snapshot(exec, tree);
    writeFileSync(join(s.tree, "a.txt"), "one\nTWO from both\nthree\n");
    assert.deepEqual(await changedSince(exec, tree, before), ["a.txt"]); // not b.txt, which main brought in
    assert.deepEqual(await markersLeft(exec, tree, ["a.txt"]), []);
    assert.deepEqual(await markersLeft(exec, tree, []), []);

    const sha = await commitAll(exec, tree, "Merge main into me/ABC-101-writer\n\nKept both.");
    assert.equal(git(s.tree, "rev-list", "--parents", "-1", sha).split(" ").length, 3); // a merge: two parents
    assert.equal(git(s.tree, "show", `${sha}:b.txt`), "new on main");
  },
);

test("a merge with nothing to do, or that cannot start, says so", { skip }, async () => {
  const s = setup();
  await fetchBranches(exec, s.clone, "main", "main");
  const main = git(s.clone, "rev-parse", "refs/remotes/origin/main");
  const tree = await addWorktree(exec, s.clone, s.tree, main);
  await assert.rejects(startMerge(exec, tree, "main"), /nothing to merge/);
  await assert.rejects(startMerge(exec, tree, "no-such-branch"), /could not merge/);
});
