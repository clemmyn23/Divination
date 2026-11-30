import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { contextWith, fakeExec, tempRoot } from "../../../test/helpers.ts";

export const fixture = (name: string) =>
  readFileSync(
    fileURLToPath(new URL(`../../../test/fixtures/enrich/${name}`, import.meta.url)),
    "utf8",
  );

export const promptFile = join(tempRoot(), "prompt.md");

writeFileSync(promptFile, "Return the number doubled.");

export const req = { promptFile, input: '{"n":2}', model: "haiku", schema: { type: "object" } };

export function withClaude(stdout: string, code = 0) {
  const exec = fakeExec({ "claude -p": { stdout, code } });
  return { ctx: contextWith({ enrich: { maxBudgetUsd: 0.25 } }, { exec }), exec };
}

// Streaming: the CLI writes one JSON event per line while it works, and the result last

export const events = (...list: object[]) => list.map((e) => JSON.stringify(e)).join("\n") + "\n";

export const INIT = { type: "system", subtype: "init", model: "claude-haiku-4-5" };

export const RESULT = {
  type: "result",
  subtype: "success",
  is_error: false,
  structured_output: { doubled: 4 },
  total_cost_usd: 0.01,
  num_turns: 2,
};

export function watched(table: Parameters<typeof fakeExec>[0][string]) {
  const logged: [string, Record<string, unknown>][] = [];
  const ctx = contextWith(
    {},
    {
      exec: fakeExec({ "claude -p": table }),
      log: (event, fields) => logged.push([event, { ...(fields as object) }]),
    },
  );
  return {
    ctx,
    logged,
    during: () => logged.filter(([event]) => event === "llm-text" || event === "llm-tool"),
  };
}

export type Settings = { disableAllHooks?: boolean; deniedMcpServers?: { serverName: string }[] };

export const settingsOf = (args: string[]) =>
  JSON.parse(args[args.indexOf("--settings") + 1]) as Settings;
