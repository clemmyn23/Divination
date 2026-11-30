import assert from "node:assert/strict";
import { test } from "node:test";

import { BASE, HOST, MINE1, MINE2, githubRoutes } from "../../../../test/fixtures/github/api.ts";
import { collectGithub } from "../collect.ts";
import { recordAttempt } from "../fix/attempts.ts";
import { setup } from "./collect.harness.ts";

const WITH_CLONE = { github: { host: HOST, fix: { clones: { "o/r": "/work/monolith" } } } };

const tried = (startSha: string, pushedSha: string, text = "Moved the helper.") => ({
  at: 5,
  what: "ci" as const,
  checks: [],
  startSha,
  pushedSha,
  outcome: "pushed" as const,
  text,
  ranClaude: true,
});

test("each PR of mine says whether it can be fixed", async () => {
  const withClone = await collectGithub(
    setup(githubRoutes([], "me", [MINE1, MINE2]), WITH_CLONE).ctx,
  );
  assert.deepEqual(
    withClone.mine!.map((p) => [p.key, p.fix]),
    [
      ["o/r#7", { can: false, spent: false }], // green: nothing to fix
      ["o/r#8", { can: true, spent: false }], // red and conflicted
    ],
  );
  const without = await collectGithub(setup(githubRoutes([], "me", [MINE1, MINE2])).ctx);
  assert.deepEqual(
    without.mine!.map((p) => p.fix),
    [
      { can: false, spent: false },
      { can: false, spent: false },
    ],
  );
});

test("after two attempts in a row a PR says so, with what the last one did", async () => {
  // "s0" is my own last commit: both commits after it were pushed by fixes.
  const routes = {
    ...githubRoutes([], "me", [MINE2]),
    [`${BASE}/repos/o/r/commits/s0`]: {
      sha: "s0",
      commit: { committer: { date: MINE2.pushedAt } },
    },
  };
  const { ctx } = setup(routes, WITH_CLONE);
  recordAttempt(ctx, "o/r#8", tried("s0", "s1", "First try."));
  recordAttempt(ctx, "o/r#8", tried("s1", MINE2.sha, "Second try."));
  assert.deepEqual((await collectGithub(ctx)).mine![0].fix, {
    can: false,
    spent: true,
    last: { at: 5, outcome: "pushed", text: "Second try." },
  });
});

test("a fix's push is not my answer: changes requested before it still wait on me", async () => {
  // Changes were requested at 05:00. The head commit, made at 09:00, is one a fix pushed;
  // my own last commit was at 02:00.
  const asked = {
    ...MINE1,
    sha: "fixsha",
    pushedAt: "2026-11-23T09:00:00Z",
    reviews: [
      {
        user: { login: "ann", type: "User" },
        state: "CHANGES_REQUESTED",
        submitted_at: "2026-11-23T05:00:00Z",
        commit_id: "minesha",
        body: "",
      },
    ],
  };
  const routes = () => ({
    ...githubRoutes([], "me", [asked]),
    [`${BASE}/repos/o/r/commits/minesha`]: {
      sha: "minesha",
      commit: { committer: { date: "2026-11-23T02:00:00Z" } },
    },
  });

  const fixed = setup(routes(), WITH_CLONE);
  recordAttempt(fixed.ctx, "o/r#7", tried("minesha", "fixsha"));
  assert.deepEqual((await collectGithub(fixed.ctx)).mine![0].waits, {
    on: "me",
    reasons: ["changes requested"],
  });
  assert.ok(fixed.http.calls.includes(`${BASE}/repos/o/r/commits/minesha`));
  assert.ok(!fixed.http.calls.includes(`${BASE}/repos/o/r/commits/fixsha`));

  // The same PR where the head commit is my own: my push answered the review.
  const mine = setup(routes(), WITH_CLONE);
  assert.deepEqual((await collectGithub(mine.ctx)).mine![0].waits, {
    on: "others",
    reasons: ["waiting on a second look"],
  });
});
