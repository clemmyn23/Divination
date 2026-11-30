import assert from "node:assert/strict";
import { test } from "node:test";

import { contextWith, fakeExec } from "../../../test/helpers.ts";
import { runClaude } from "../claude.ts";
import { fixture, req, withClaude, events, RESULT, settingsOf } from "./claude.harness.ts";

test("runClaude builds the command and reads the structured field", async () => {
  const { ctx, exec } = withClaude(fixture("claude-output.json"));
  assert.deepEqual(await runClaude(ctx, req), { doubled: 4 });

  const args = exec.calls[0];
  assert.deepEqual(args.slice(0, 3), ["claude", "-p", "Return the number doubled."]);
  for (const flag of [
    "--output-format",
    "--verbose",
    "--include-partial-messages",
    "--strict-mcp-config",
    "--no-session-persistence",
    "--json-schema",
  ]) {
    assert.ok(args.includes(flag), flag);
  }
  assert.equal(args[args.indexOf("--output-format") + 1], "stream-json");
  assert.equal(args[args.indexOf("--model") + 1], "haiku");
  assert.equal(args[args.indexOf("--json-schema") + 1], '{"type":"object"}');
  assert.equal(args[args.indexOf("--max-budget-usd") + 1], "0.25");
  assert.ok(!args.includes("--allowedTools"));
});

test("allowed tools go last, so they cannot swallow another argument", async () => {
  const { ctx, exec } = withClaude(fixture("claude-output.json"));
  await runClaude(ctx, { ...req, allowedTools: ["Bash(gh pr diff:*)", "Bash(gh pr view:*)"] });
  assert.deepEqual(exec.calls[0].slice(-3), [
    "--allowedTools",
    "Bash(gh pr diff:*)",
    "Bash(gh pr view:*)",
  ]);
});

test("without a structured field the result text is parsed, code fences and all", async () => {
  const plain = JSON.stringify({
    type: "result",
    is_error: false,
    result: '```json\n{"doubled": 4}\n```',
  });
  assert.deepEqual(await runClaude(withClaude(plain).ctx, req), { doubled: 4 });
});

test("runClaude rejects on failure or unparseable output", async () => {
  await assert.rejects(runClaude(withClaude("", 1).ctx, req), /claude failed/);
  await assert.rejects(runClaude(withClaude("not json").ctx, req), /claude failed/);
  const prose = JSON.stringify({
    type: "result",
    is_error: false,
    result: "Sure! The answer is 4.",
  });
  await assert.rejects(runClaude(withClaude(prose).ctx, req), /claude failed/);
});

test("an expired login is reported in the CLI's own words", async () => {
  // This fixture is the real output from a machine whose CLI login had lapsed (exit code 1).
  await assert.rejects(
    runClaude(withClaude(fixture("claude-auth-failure.json"), 1).ctx, req),
    /Failed to authenticate/,
  );
});

test("a run stopped at its spending limit says so and names the setting", async () => {
  // The shape seen from real runs: exit code 1, a result line with no text, the cost just past the limit.
  const stopped = JSON.stringify({
    type: "result",
    subtype: "error_max_budget_usd",
    is_error: true,
    total_cost_usd: 0.5072767,
    num_turns: 15,
  });
  const exec = fakeExec({ "claude -p": { stdout: stopped, code: 1 } });
  const ctx = contextWith({ enrich: { maxBudgetUsd: 0.5 } }, { exec });
  await assert.rejects(runClaude(ctx, req), {
    message:
      "claude failed: stopped at the $0.50 spending limit for one call (enrich.maxBudgetUsd)",
  });

  // Without the CLI naming the reason, a cost at or past the limit and no answer says the same.
  const unnamed = JSON.stringify({
    type: "result",
    is_error: true,
    total_cost_usd: 0.5,
    num_turns: 9,
  });
  const ctx2 = contextWith(
    { enrich: { maxBudgetUsd: 0.5 } },
    { exec: fakeExec({ "claude -p": { stdout: unnamed, code: 1 } }) },
  );
  await assert.rejects(runClaude(ctx2, req), /stopped at the \$0\.50 spending limit/);
});

test("a failure the CLI gives a reason code for, and no words, is reported by that code", async () => {
  const stopped = JSON.stringify({
    type: "result",
    subtype: "error_max_turns",
    is_error: true,
    total_cost_usd: 0.01,
    num_turns: 40,
  });
  await assert.rejects(runClaude(withClaude(stopped, 1).ctx, req), {
    message: "claude failed: error_max_turns",
  });
});

test("a timeout says so", async () => {
  await assert.rejects(runClaude(withClaude("", 124).ctx, req), /timed out/);
});

test("a run that was stopped says so, and is logged as stopped, not as a failure", async () => {
  const logged: [string, Record<string, unknown>][] = [];
  const ctx = contextWith(
    {},
    {
      exec: fakeExec({ "claude -p": { stdout: "", code: 130 } }),
      log: (event, fields) => logged.push([event, { ...(fields as object) }]),
    },
  );
  await assert.rejects(runClaude(ctx, req), { message: "claude was stopped" });
  const [event, end] = logged.at(-1)!;
  assert.deepEqual([event, end.ok, end.stopped, "error" in end], ["llm", false, true, false]);
});

test("a Claude run is given only the built-in tools its prompt names, and none when it names none", async () => {
  const stdout = JSON.stringify({ is_error: false, structured_output: { ok: true } });
  const none = fakeExec({ "claude -p": { stdout } });
  await runClaude(contextWith({}, { exec: none }), req);
  const bare = none.calls[0];
  assert.equal(bare[bare.indexOf("--tools") + 1], "");

  const some = fakeExec({ "claude -p": { stdout } });
  await runClaude(contextWith({}, { exec: some }), {
    ...req,
    allowedTools: ["Bash(gh pr diff:*)", "Bash(gh pr view:*)", "Read"],
  });
  const args = some.calls[0];
  assert.equal(args[args.indexOf("--tools") + 1], "Bash,Read");
  assert.ok(args.indexOf("--tools") < args.indexOf("--allowedTools")); // --allowedTools takes everything after it
});

test("no run loads the machine's skills or runs its hooks: a prompt here needs neither", async () => {
  const exec = fakeExec({ "claude -p": { stdout: events(RESULT) } });
  await runClaude(contextWith({}, { exec }), req);
  const args = exec.calls[0];
  assert.ok(args.includes("--disable-slash-commands"));
  assert.equal((settingsOf(args) as { disableAllHooks?: boolean }).disableAllHooks, true);
});

test("a note for this run is added after the prompt file's text", async () => {
  const exec = fakeExec({ "claude -p": { stdout: events(RESULT) } });
  await runClaude(contextWith({}, { exec }), { ...req, note: "## This run\n\nAnswer with JSON." });
  assert.equal(exec.calls[0][2], "Return the number doubled.\n\n## This run\n\nAnswer with JSON.");
});
