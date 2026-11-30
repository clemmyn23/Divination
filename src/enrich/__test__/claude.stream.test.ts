import assert from "node:assert/strict";
import { test } from "node:test";

import { runClaude } from "../claude.ts";
import { fixture, req, withClaude, events, INIT, RESULT, watched } from "./claude.harness.ts";

const delta = (text: string) => ({
  type: "stream_event",
  event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } },
});

const said = (...content: object[]) => ({
  type: "assistant",
  message: { role: "assistant", content },
});

test("the answer is the result line at the end of the stream", async () => {
  const stdout = events(INIT, said({ type: "text", text: "Working on it." }), RESULT);
  assert.deepEqual(await runClaude(withClaude(stdout).ctx, req), { doubled: 4 });
});

test("what Claude writes and the tools it uses are reported as they arrive", async () => {
  const stdout = events(
    INIT,
    delta("Reading "),
    delta("the diff."),
    said({ type: "text", text: "Reading the diff." }),
    said({ type: "tool_use", id: "t1", name: "Bash", input: { command: "gh pr diff 12" } }),
    {
      type: "user",
      message: {
        role: "user",
        content: [{ type: "tool_result", tool_use_id: "t1", content: "diff --git a/x b/x" }],
      },
    },
    delta("Done."),
    said({ type: "text", text: "Done." }),
    RESULT,
  );
  // Cut in awkward places: a chunk can end in the middle of a line.
  const chunks = [
    stdout.slice(0, 70),
    stdout.slice(70, 71),
    stdout.slice(71, 400),
    stdout.slice(400),
  ];
  const { ctx, during } = watched({ chunks });
  assert.deepEqual(await runClaude(ctx, req), { doubled: 4 });
  assert.deepEqual(during(), [
    ["llm-text", { text: "Reading ", start: true }],
    ["llm-text", { text: "the diff." }],
    ["llm-tool", { name: "Bash", detail: "gh pr diff 12" }],
    ["llm-text", { text: "Done.", start: true }],
  ]);
});

test("when no partial chunks come, each whole message is reported once", async () => {
  const { ctx, during } = watched({
    stdout: events(
      INIT,
      said(
        { type: "text", text: "Hello." },
        { type: "tool_use", id: "t1", name: "Read", input: { file_path: "a.md" } },
      ),
      RESULT,
    ),
  });
  await runClaude(ctx, req);
  assert.deepEqual(during(), [
    ["llm-text", { text: "Hello.", start: true }],
    ["llm-tool", { name: "Read", detail: '{"file_path":"a.md"}' }],
  ]);
});

test("a tool's input is cut short in the log, and what a tool returned is never logged", async () => {
  const stdout = events(
    said({ type: "tool_use", id: "t1", name: "Read", input: { file_path: "x".repeat(500) } }),
    {
      type: "user",
      message: {
        role: "user",
        content: [{ type: "tool_result", tool_use_id: "t1", content: "secret file body" }],
      },
    },
    RESULT,
  );
  const { ctx, logged, during } = watched({ stdout });
  await runClaude(ctx, req);
  const detail = String(during()[0][1].detail);
  assert.equal(detail.length, 200);
  assert.ok(detail.endsWith("…"));
  assert.ok(!JSON.stringify(logged).includes("secret file body"));
});

test("a logged-out stream fails in the CLI's own words, and the error is not shown as something Claude wrote", async () => {
  // The first three lines are cut down from the real output of a CLI whose login had lapsed (exit code 1).
  const { ctx, logged, during } = watched({
    stdout: fixture("claude-stream-auth-failure.jsonl"),
    code: 1,
  });
  await assert.rejects(runClaude(ctx, req), /Failed to authenticate/);
  assert.deepEqual(during(), []);
  assert.equal(logged.find(([event]) => event === "llm")![1].turns, 1);
});

test("a quiet run reports a tool by its file path only, and none of what Claude writes", async () => {
  const stdout = events(
    INIT,
    delta("The log says line 223 "),
    said({ type: "text", text: "The log says line 223 is wrong." }),
    said({
      type: "tool_use",
      id: "t1",
      name: "Edit",
      input: {
        file_path: "src/Writer.cs",
        old_string: "private secret body",
        new_string: "other secret body",
      },
    }),
    said({
      type: "tool_use",
      id: "t2",
      name: "Grep",
      input: { pattern: "secret pattern", path: "src" },
    }),
    said({ type: "tool_use", id: "t3", name: "Glob", input: { pattern: "**/*.cs" } }),
    RESULT,
  );
  const { ctx, logged, during } = watched({ stdout });
  await runClaude(ctx, { ...req, quiet: true });
  assert.deepEqual(during(), [
    ["llm-tool", { name: "Edit", detail: "src/Writer.cs" }],
    ["llm-tool", { name: "Grep", detail: "src" }],
    ["llm-tool", { name: "Glob", detail: "" }],
  ]);
  const all = JSON.stringify(logged);
  assert.ok(!all.includes("secret") && !all.includes("line 223"));
});
