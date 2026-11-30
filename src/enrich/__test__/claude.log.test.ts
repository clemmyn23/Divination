import assert from "node:assert/strict";
import { test } from "node:test";

import { contextWith, fakeExec } from "../../../test/helpers.ts";
import { runClaude } from "../claude.ts";
import { fixture, req, withClaude, events, INIT, RESULT, watched } from "./claude.harness.ts";

test("a Claude call is logged at start and end with its model, tools, time, cost and answer, and never its input", async () => {
  const stdout = JSON.stringify({
    type: "result",
    is_error: false,
    structured_output: { doubled: 4 },
    duration_ms: 4200,
    total_cost_usd: 0.0312,
    num_turns: 3,
  });
  const exec = fakeExec({ "claude -p": { stdout } });
  const logged: [string, Record<string, unknown>][] = [];
  const ctx = contextWith(
    {},
    { exec, log: (event, fields) => logged.push([event, { ...(fields as object) }]) },
  );
  await runClaude(ctx, {
    ...req,
    input: "private thread text",
    allowedTools: ["Bash(gh pr view:*)"],
  });

  assert.deepEqual(logged[0], [
    "llm-start",
    { model: "haiku", prompt: "prompt.md", tools: ["Bash(gh pr view:*)"] },
  ]);
  const [event, end] = logged[1];
  assert.equal(event, "llm");
  assert.deepEqual(
    { ...end, ms: 0 },
    { ok: true, ms: 0, model: "haiku", costUsd: 0.0312, turns: 3, output: '{\n  "doubled": 4\n}' },
  );
  assert.equal(typeof end.ms, "number");
  assert.ok(!JSON.stringify(logged).includes("private thread text"));
});

test("a failed Claude call is logged with its error, and a very long answer is cut", async () => {
  const logged: [string, Record<string, unknown>][] = [];
  const failing = contextWith(
    {},
    {
      exec: fakeExec({ "claude -p": { stdout: fixture("claude-auth-failure.json"), code: 1 } }),
      log: (event, fields) => logged.push([event, { ...(fields as object) }]),
    },
  );
  await assert.rejects(runClaude(failing, req));
  const end = logged.find(([event]) => event === "llm")![1];
  assert.equal(end.ok, false);
  assert.match(String(end.error), /^claude failed: /);
  assert.equal(end.turns, 1);

  const long: [string, Record<string, unknown>][] = [];
  const stdout = JSON.stringify({ is_error: false, structured_output: { text: "x".repeat(9000) } });
  await runClaude(
    contextWith(
      {},
      {
        exec: fakeExec({ "claude -p": { stdout } }),
        log: (event, fields) => long.push([event, { ...(fields as object) }]),
      },
    ),
    req,
  );
  const output = String(long.find(([event]) => event === "llm")![1].output);
  assert.equal(output.length, 4000);
  assert.ok(output.endsWith("…"));
});

test("tools the run was refused are named in the log, so a wrong tool name in config can be found", async () => {
  const stdout = events({
    ...RESULT,
    permission_denials: [
      { tool_name: "mcp__claude_ai_Slack__slack_send_message" },
      { tool_name: "Bash" },
      { tool_name: "Bash" },
    ],
  });
  const { ctx, logged } = watched({ stdout });
  await runClaude(ctx, req);
  assert.deepEqual(logged.find(([event]) => event === "llm")![1].denied, [
    "mcp__claude_ai_Slack__slack_send_message",
    "Bash",
  ]);
});

test("the tokens a run used are logged, on a failure too", async () => {
  const usage = {
    input_tokens: 1200,
    cache_creation_input_tokens: 30_000,
    cache_read_input_tokens: 400_000,
    output_tokens: 950,
  };
  const ok = watched({ stdout: events(INIT, { ...RESULT, usage }) });
  await runClaude(ok.ctx, req);
  assert.deepEqual(ok.logged.find(([event]) => event === "llm")![1].tokens, {
    in: 1200,
    cacheWrite: 30_000,
    cacheRead: 400_000,
    out: 950,
  });

  const stopped = watched({
    stdout: events(INIT, {
      type: "result",
      subtype: "error_max_budget_usd",
      is_error: true,
      total_cost_usd: 9,
      usage,
    }),
    code: 1,
  });
  await assert.rejects(runClaude(stopped.ctx, req));
  assert.deepEqual(stopped.logged.find(([event]) => event === "llm")![1].tokens, {
    in: 1200,
    cacheWrite: 30_000,
    cacheRead: 400_000,
    out: 950,
  });

  const none = watched({ stdout: events(INIT, RESULT) });
  await runClaude(none.ctx, req);
  assert.ok(!("tokens" in none.logged.find(([event]) => event === "llm")![1]));
});

test("what a run loaded before it began is logged as counts, with the MCP servers by name", async () => {
  const init = {
    ...INIT,
    tools: [
      "mcp__claude_ai_Slack__slack_read_channel",
      "mcp__claude_ai_Slack__slack_read_thread",
      "mcp__playwright__browser_click",
    ],
    mcp_servers: [
      { name: "claude.ai Slack", status: "connected" },
      { name: "playwright", status: "connected" },
    ],
    skills: ["review-queue", "start-coding"],
    plugins: [{ name: "figma", path: "/somewhere/private" }],
  };
  const { ctx, logged } = watched({ stdout: events(init, RESULT) });
  await runClaude(ctx, req);
  assert.deepEqual(logged.find(([event]) => event === "llm-loaded")![1], {
    tools: 3,
    servers: ["claude.ai Slack", "playwright"],
    skills: 2,
    plugins: 1,
  });

  // The start-up line of a run that names nothing still counts as nothing loaded.
  const bare = watched({ stdout: events(INIT, RESULT) });
  await runClaude(bare.ctx, req);
  assert.deepEqual(bare.logged.find(([event]) => event === "llm-loaded")![1], {
    tools: 0,
    servers: [],
    skills: 0,
    plugins: 0,
  });
});

test("the cost is reported when the run ends, whether it worked or not", async () => {
  const seen: { costUsd?: number }[] = [];
  const good = events({ ...RESULT, total_cost_usd: 0.42 });
  await runClaude(withClaude(good).ctx, { ...req, onUsage: (u) => seen.push(u) });
  const bad = JSON.stringify({
    type: "result",
    subtype: "error_max_turns",
    is_error: true,
    total_cost_usd: 0.07,
  });
  await assert.rejects(runClaude(withClaude(bad, 1).ctx, { ...req, onUsage: (u) => seen.push(u) }));
  assert.deepEqual(seen, [{ costUsd: 0.42 }, { costUsd: 0.07 }]);
});
