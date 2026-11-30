import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  MINE2,
  type MyPullFixture,
  githubRoutes,
} from "../../../../../test/fixtures/github/api.ts";
import { contextWith, fakeHttp } from "../../../../../test/helpers.ts";
import type { Exec } from "../../../../core/platform/types.ts";
import type { Attempt } from "../../types.ts";
import type { FixAnswer, askForFix } from "../ask.ts";
import { readAttempts } from "../attempts.ts";
import { fixOne, workRoot } from "../run.ts";

export const KEY = "o/r#8";

export const SHA = MINE2.sha;

export const BUILD = "https://ci.example.com/teamcity/buildConfiguration/Acme_Style/4090522";

export const FAILING: MyPullFixture = {
  ...MINE2,
  mergeable: true,
  statuses: [{ state: "failure", context: "Style check", target_url: BUILD }],
};

export const CONFLICTED: MyPullFixture = { ...MINE2, mergeable: false };

export type Reply = { code?: number; stdout?: string; stderr?: string };

/** A stand-in for git and teamcity: the first pattern found in the command line answers it. */
export function scripted(over: Record<string, Reply | (() => Reply)> = {}) {
  const calls: string[][] = [];
  const trees = ["tree-before", "tree-after"];
  const usual: Record<string, Reply | (() => Reply)> = {
    "remote get-url origin": { stdout: "git@git.example.com:o/r.git\n" },
    "teamcity run log": { stdout: "Writer.cs(223,28): [SA1201] ZEBRAWORD\n" },
    "rev-parse refs/remotes/origin/": { stdout: `${SHA}\n` },
    "merge --no-commit": { code: 1, stdout: "CONFLICT (content)" },
    "diff --name-only --diff-filter=U": { stdout: "a.txt\0" },
    "write-tree": () => ({ stdout: `${trees.shift() ?? "tree-after"}\n` }),
    "diff --name-only -z tree-before tree-after": { stdout: "src/Writer.cs\0" },
    " grep -l": { code: 1 },
    "rev-parse HEAD": { stdout: "fixsha\n" },
    "rev-parse --absolute-git-dir": { stdout: "/the/clone/.git/worktrees/o-r-8\n" },
  };
  const table = Object.entries({ ...over, ...usual, ...over }); // what a test gives is looked at first
  const exec: Exec = async (cmd, args) => {
    if (cmd === "gh") {
      return { code: 0, stdout: "a-token\n", stderr: "" };
    } // the API client asking for its token
    calls.push([cmd, ...args]);
    const line = [cmd, ...args].join(" ");
    const found = table.find(([pattern]) => line.includes(pattern))?.[1];
    const reply = typeof found === "function" ? found() : (found ?? {});
    // As git would: a worktree that was made is a folder with a .git file in it.
    const made = args.indexOf("--detach");
    if (made >= 0 && (reply.code ?? 0) === 0) {
      mkdirSync(args[made + 1], { recursive: true });
      writeFileSync(join(args[made + 1], ".git"), "gitdir: /the/clone/.git/worktrees/o-r-8\n");
    }
    return { code: reply.code ?? 0, stdout: reply.stdout ?? "", stderr: reply.stderr ?? "" };
  };
  return { exec, calls };
}

export interface Setup {
  pull?: MyPullFixture;
  git?: Record<string, Reply | (() => Reply)>;
  answer?: FixAnswer | Error;
  config?: object;
  clone?: string | null;
}

export async function fixing(setup: Setup = {}) {
  const clone =
    setup.clone === undefined ? mkdtempSync(join(tmpdir(), "divination-clone-")) : setup.clone;
  const { exec, calls } = scripted(setup.git);
  const logged: [string, Record<string, unknown>][] = [];
  const ctx = contextWith(
    {
      github: {
        host: "git.example.com",
        fix: { clones: clone === null ? {} : { "o/r": clone }, ...setup.config },
      },
    },
    {
      exec,
      http: fakeHttp(githubRoutes([], "me", [setup.pull ?? FAILING])),
      log: (event, fields) => logged.push([event, { ...(fields as object) }]),
    },
  );
  const asked: Parameters<typeof askForFix>[1][] = [];
  const ask: typeof askForFix = async (_ctx, job) => {
    asked.push(job);
    job.onUsage?.({ costUsd: 0.42 });
    const answer = setup.answer ?? {
      outcome: "fixed",
      summary: "Moved the helper above the struct.",
    };
    if (answer instanceof Error) {
      throw answer;
    }
    return answer;
  };
  return { ctx, calls, logged, asked, ask, clone: clone ?? "" };
}

/** A git command without the options that say where and how it runs: `git -c x -C dir --git-dir=y add -A` is `add -A`. */
export function said(call: string[]): string[] {
  const out: string[] = [];
  for (let i = 1; i < call.length; i++) {
    const arg = call[i];
    if (out.length === 0 && (arg === "-c" || arg === "-C")) {
      i++;
    } else if (
      out.length === 0 &&
      (arg.startsWith("--git-dir=") || arg.startsWith("--work-tree="))
    ) {
      continue;
    } else {
      out.push(arg);
    }
  }
  return out;
}

/** The git and teamcity commands that ran, each as its first words. */
export const steps = (calls: string[][]) =>
  calls.map((c) => (c[0] === "git" ? said(c).slice(0, 2) : c.slice(0, 3)).join(" "));

export const ran = (calls: string[][], word: string) =>
  steps(calls).some((s) => s.startsWith(word));

export const record = (ctx: Parameters<typeof readAttempts>[0]): Attempt[] =>
  readAttempts(ctx)[KEY] ?? [];

/** A fix that must end without a commit or a push, with the worktree removed if one was made. */
export async function stops(
  setup: Setup,
  expected: {
    outcome: string;
    text: RegExp;
    recorded: boolean;
    ranClaude?: boolean;
    madeTree?: boolean;
    noGit?: boolean;
  },
) {
  const s = await fixing(setup);
  const result = await fixOne(s.ctx, KEY, { ask: s.ask });
  assert.equal(result.outcome, expected.outcome, result.text);
  assert.match(result.text, expected.text);
  assert.ok(!ran(s.calls, "commit") && !ran(s.calls, "push"), "nothing may be committed or pushed");
  if (expected.madeTree ?? ran(s.calls, "worktree add")) {
    assert.ok(ran(s.calls, "worktree prune"), "the worktree must be removed");
  }
  assert.ok(!existsSync(join(workRoot(s.ctx), "o-r-8")), "no worktree may be left behind");
  if (expected.noGit) {
    assert.deepEqual(s.calls, []);
  }
  const kept = record(s.ctx);
  assert.equal(kept.length, expected.recorded ? 1 : 0);
  if (expected.recorded) {
    assert.equal(kept[0].ranClaude, expected.ranClaude);
    assert.equal(kept[0].outcome, expected.outcome);
    assert.equal(kept[0].pushedSha, undefined);
  }
  assert.deepEqual(
    s.logged.filter(([e]) => e === "fix-end").map(([, f]) => f.outcome),
    [expected.outcome],
  );
  return s;
}
