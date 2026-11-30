import assert from "node:assert/strict";
import { test } from "node:test";

import { recordAttempt } from "../attempts.ts";
import { fixOne } from "../run.ts";
import { KEY, SHA, FAILING, fixing, record, stops } from "./run.harness.ts";

test("a PR that may not be fixed is refused before any command runs, and nothing is recorded", async () => {
  const refused = { outcome: "refused", recorded: false, noGit: true };
  await stops(
    { pull: { ...FAILING, pull: { draft: true } } },
    { ...refused, text: /^the PR is a draft$/ },
  );
  await stops(
    { pull: { ...FAILING, pull: { state: "closed" } } },
    { ...refused, text: /^the PR is not open$/ },
  );
  await stops(
    { pull: { ...FAILING, pull: { user: { login: "ann" } } } },
    { ...refused, text: /^the PR is not yours$/ },
  );
  await stops(
    { pull: { ...FAILING, pull: { head: { sha: SHA, ref: "x", repo: { full_name: "ann/r" } } } } },
    { ...refused, text: /^the PR comes from a fork$/ },
  );
  await stops(
    { clone: null },
    { ...refused, text: /^no clone of o\/r is named in github\.fix\.clones$/ },
  );
  await stops(
    { pull: { ...FAILING, status: { state: "pending", total_count: 1 } } },
    { ...refused, text: /^CI is still running$/ },
  );
  await stops(
    { pull: { ...FAILING, status: { state: "success", total_count: 1 } } },
    { ...refused, text: /^nothing to fix$/ },
  );
});

test("a key that is not a PR, or a PR GitHub does not know, is refused", async () => {
  const s = await fixing();
  assert.deepEqual(await fixOne(s.ctx, "nonsense", { ask: s.ask }), {
    key: "nonsense",
    outcome: "refused",
    text: "nonsense is not a PR",
  });
  const missing = await fixOne(s.ctx, "o/r#999", { ask: s.ask });
  assert.equal(missing.outcome, "refused");
  assert.deepEqual(s.calls, []);
});

test("a clone that is not this repository is refused", async () => {
  await stops(
    { git: { "remote get-url origin": { stdout: "git@git.example.com:o/other.git\n" } } },
    { outcome: "refused", recorded: false, text: /its origin is not o\/r on git\.example\.com/ },
  );
  await stops(
    { clone: "/no/such/folder" },
    { outcome: "refused", recorded: false, text: /is not a git repository/ },
  );
});

test("at the limit a fix is refused in the page's words", async () => {
  const s = await fixing();
  recordAttempt(s.ctx, KEY, {
    at: 1,
    what: "ci",
    checks: [],
    startSha: "s0",
    pushedSha: "s1",
    outcome: "pushed",
    text: "one",
    ranClaude: true,
  });
  recordAttempt(s.ctx, KEY, {
    at: 2,
    what: "ci",
    checks: [],
    startSha: "s1",
    pushedSha: SHA,
    outcome: "pushed",
    text: "two",
    ranClaude: true,
  });
  assert.deepEqual(await fixOne(s.ctx, KEY, { ask: s.ask }), {
    key: KEY,
    outcome: "refused",
    text: "tried twice, over to you",
  });
  assert.equal(record(s.ctx).length, 2);
  assert.deepEqual(s.asked, []);

  const three = await fixing({ config: { maxAttempts: 3 } });
  recordAttempt(three.ctx, KEY, {
    at: 1,
    what: "ci",
    checks: [],
    startSha: "s0",
    pushedSha: "s1",
    outcome: "pushed",
    text: "one",
    ranClaude: true,
  });
  recordAttempt(three.ctx, KEY, {
    at: 2,
    what: "ci",
    checks: [],
    startSha: "s1",
    pushedSha: SHA,
    outcome: "pushed",
    text: "two",
    ranClaude: true,
  });
  assert.equal((await fixOne(three.ctx, KEY, { ask: three.ask })).outcome, "pushed");
});
