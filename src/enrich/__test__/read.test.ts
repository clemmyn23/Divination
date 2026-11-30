import assert from "node:assert/strict";
import { test } from "node:test";

import { contextWith, fakeExec } from "../../../test/helpers.ts";
import { claudeRead } from "../read.ts";

const result = (answer: object) =>
  JSON.stringify({
    type: "result",
    subtype: "success",
    is_error: false,
    structured_output: answer,
  }) + "\n";

function reading(answer: object) {
  const exec = fakeExec({ "claude -p": { stdout: result(answer) } });
  const ctx = contextWith({ claudeReads: { timeoutMinutes: 3 } }, { exec });
  const read = {
    what: "the shelf",
    list: "books",
    promptFile: new URL("../../../prompts/calendar-read.md", import.meta.url).pathname,
    note: "## This run",
    input: { shelf: 2 },
    model: "haiku",
    tools: ["mcp__x__list_books"],
    schema: { type: "object" },
  };
  return { ctx, exec, read };
}

test("a read gives back the list it asked for, using only the tools it was given", async () => {
  const { ctx, exec, read } = reading({ books: ["one", "two"], extra: true });
  assert.deepEqual(await claudeRead(ctx, read), ["one", "two"]);

  const args = exec.calls.find((call) => call[1] === "-p")!;
  assert.equal(args[args.indexOf("--model") + 1], "haiku");
  assert.deepEqual(args.slice(-2), ["--allowedTools", "mcp__x__list_books"]);
  assert.match(args[2], /## This run/);
});

test("an answer that says the read failed is an error that says why", async () => {
  const { ctx, read } = reading({ error: " the connector is missing " });
  await assert.rejects(claudeRead(ctx, read), {
    message: "could not read the shelf: the connector is missing",
  });
});

test("an answer without the list is an error, not an empty list", async () => {
  const { ctx, read } = reading({ books: "none" });
  await assert.rejects(claudeRead(ctx, read), {
    message: "could not read the shelf: the answer had no books list",
  });
});
