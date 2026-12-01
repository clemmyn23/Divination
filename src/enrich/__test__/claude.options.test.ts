import assert from "node:assert/strict";
import { test } from "node:test";

import { contextWith, fakeExec } from "../../../test/helpers.ts";
import { runClaude } from "../claude.ts";
import { fixture, req, settingsOf, withClaude } from "./claude.harness.ts";

test("a run can be given a folder, its own budget and restricted mode", async () => {
  const { ctx, exec } = withClaude(fixture("claude-output.json"));
  await runClaude(ctx, {
    ...req,
    cwd: "/work/tree",
    maxBudgetUsd: 3,
    budgetSetting: "github.fix.maxBudgetUsd",
    restricted: true,
    allowedTools: ["Read", "Edit"],
  });
  const args = exec.calls[0];
  assert.equal(exec.opts[0]!.cwd, "/work/tree");
  assert.ok(args.includes("--restricted"));
  assert.equal(args[args.indexOf("--max-budget-usd") + 1], "3");
  assert.deepEqual(args.slice(-3), ["--allowedTools", "Read", "Edit"]); // still last
});

test("without those the run is as before: no folder, the usual budget, not restricted", async () => {
  const { ctx, exec } = withClaude(fixture("claude-output.json"));
  await runClaude(ctx, req);
  assert.ok(!exec.calls[0].includes("--restricted"));
  assert.equal(exec.calls[0][exec.calls[0].indexOf("--max-budget-usd") + 1], "0.25");
  assert.equal(exec.opts[0]!.cwd, undefined);
});

test("a run stopped at its own budget names that budget's setting", async () => {
  const stopped = JSON.stringify({
    type: "result",
    subtype: "error_max_budget_usd",
    is_error: true,
    total_cost_usd: 3.01,
    num_turns: 30,
  });
  const ctx = contextWith({}, { exec: fakeExec({ "claude -p": { stdout: stopped, code: 1 } }) });
  await assert.rejects(
    runClaude(ctx, { ...req, maxBudgetUsd: 3, budgetSetting: "github.fix.maxBudgetUsd" }),
    {
      message:
        "claude failed: stopped at the $3.00 spending limit for one call (github.fix.maxBudgetUsd)",
    },
  );
});

test("a run is given the dashboard's own PATH, whatever this machine's Claude settings say", async () => {
  const { ctx, exec } = withClaude(fixture("claude-output.json"));
  const before = process.env.PATH;
  process.env.PATH = "/opt/tools/bin:/usr/bin";
  try {
    await runClaude(ctx, req);
  } finally {
    process.env.PATH = before;
  }
  // Settings given to a run win over the machine's own, so the programs a prompt may run
  // (gh, for a review) are found where the dashboard itself finds them.
  assert.deepEqual((settingsOf(exec.calls[0]) as { env?: object }).env, {
    PATH: "/opt/tools/bin:/usr/bin",
  });
});

test("with no PATH of its own, the dashboard sets none for the run", async () => {
  const { ctx, exec } = withClaude(fixture("claude-output.json"));
  const before = process.env.PATH;
  delete process.env.PATH;
  try {
    await runClaude(ctx, req);
  } finally {
    process.env.PATH = before;
  }
  assert.equal((settingsOf(exec.calls[0]) as { env?: object }).env, undefined);
});

test("a run that reads long output can be shown more of it than Claude Code shows by default", async () => {
  const { ctx, exec } = withClaude(fixture("claude-output.json"));
  await runClaude(ctx, { ...req, commandOutputChars: 128_000 });
  await runClaude(ctx, req);
  type Sized = { bashOutputMaxChars?: number };
  assert.equal((settingsOf(exec.calls[0]) as Sized).bashOutputMaxChars, 128_000);
  assert.equal((settingsOf(exec.calls[1]) as Sized).bashOutputMaxChars, undefined);
});
