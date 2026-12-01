// These tests run real git in throwaway folders: a bare "origin", a clone of it, and a
// PR branch that clashes with main. Nothing leaves the temp folder.

import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { realExec } from "../../../../core/platform/exec.ts";
import type { Exec } from "../../../../core/platform/types.ts";
import { withoutHooks } from "../git.ts";

// The machine's own git settings (signing, hooks, templates) stay out of it.
export const ENV = {
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_TERMINAL_PROMPT: "0",
};

export const plain: Exec = (cmd, args, opts) =>
  realExec(cmd, args, { ...opts, env: { ...opts?.env, ...ENV } });

// One empty folder for hooks, shared by every test: git is pointed at it so no hook runs.
export const NO_HOOKS = realpathSync(mkdtempSync(join(tmpdir(), "divination-no-hooks-")));

export const exec = withoutHooks(plain, NO_HOOKS);

export const git = (dir: string, ...args: string[]) =>
  execFileSync("git", ["-C", dir, ...args], {
    env: { ...process.env, ...ENV },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();

export let hasGit = true;

try {
  execFileSync("git", ["--version"], { stdio: "ignore" });
} catch {
  hasGit = false;
}

export const skip = hasGit ? false : "git is not installed";

export const BRANCH = "me/ABC-101-writer";

export function setup() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "divination-git-")));
  const origin = join(root, "origin.git");
  const clone = join(root, "clone");
  const work = join(root, "work");
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", origin], {
    env: { ...process.env, ...ENV },
  });
  execFileSync("git", ["clone", "-q", origin, clone], {
    env: { ...process.env, ...ENV },
    stdio: "ignore",
  });
  git(clone, "config", "user.name", "Test Person");
  git(clone, "config", "user.email", "test@example.com");
  const commit = (dir: string, files: Record<string, string>, message: string) => {
    for (const [name, body] of Object.entries(files)) {
      writeFileSync(join(dir, name), body);
    }
    git(dir, "add", "-A");
    git(dir, "commit", "-q", "-m", message);
    return git(dir, "rev-parse", "HEAD");
  };
  git(clone, "checkout", "-q", "-b", "main");
  commit(clone, { "a.txt": "one\ntwo\nthree\n", ".gitignore": "ignored/\n" }, "start");
  git(clone, "push", "-q", "origin", "main");
  git(clone, "checkout", "-q", "-b", BRANCH);
  const head = commit(clone, { "a.txt": "one\nTWO from the branch\nthree\n" }, "branch change");
  git(clone, "push", "-q", "origin", BRANCH);
  git(clone, "checkout", "-q", "main");
  commit(
    clone,
    { "a.txt": "one\ntwo from main\nthree\n", "b.txt": "new on main\n" },
    "main moves on",
  );
  git(clone, "push", "-q", "origin", "main");
  return { root, origin, clone, work, head, commit, tree: join(work, "acme-monolith-501") };
}
