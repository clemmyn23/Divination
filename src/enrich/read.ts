import type { Context } from "../core/platform/types.ts";
import { asRecord } from "../core/util/guards.ts";
import { runClaude } from "./claude.ts";

/** One source's read: what to ask, with which tools, and the list the answer must hold. */
export interface ClaudeRead {
  /** What is being read, as an error names it: "the calendar", "Slack". */
  what: string;
  /** The field of the answer that holds what was read. */
  list: string;
  promptFile: string;
  /** How this run differs from the hand-started one that shares its prompt. */
  note: string;
  input: unknown;
  model: string;
  /** The connector's read-only tools: the only tools the run may use. */
  tools: string[];
  schema: object;
}

/** The error a read ends in when it could not read its source. */
export const readFailed = (what: string, why: string) =>
  new Error(`could not read ${what}: ${why}`);

/**
 * Have Claude read a source through its connector, headless, and give back the list it
 * read. Throws when the answer says the read failed or holds no list, so a failed read is
 * never taken for an empty one.
 */
export async function claudeRead(ctx: Context, read: ClaudeRead): Promise<unknown[]> {
  const answer = asRecord(
    await runClaude(ctx, {
      promptFile: read.promptFile,
      note: read.note,
      input: JSON.stringify(read.input),
      model: read.model,
      schema: read.schema,
      allowedTools: read.tools,
      connectors: true,
      timeoutMs: ctx.config.claudeReads.timeoutMinutes * 60_000,
    }),
  );
  if (typeof answer.error === "string" && answer.error.trim() !== "") {
    throw readFailed(read.what, answer.error.trim());
  }
  const list = answer[read.list];
  if (!Array.isArray(list)) {
    throw readFailed(read.what, `the answer had no ${read.list} list`);
  }
  return list;
}
