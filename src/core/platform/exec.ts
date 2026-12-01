import { spawn } from "node:child_process";

import type { Exec } from "./types.ts";

const TIMED_OUT = 124;
const COULD_NOT_START = 127;
const STOPPED = 130;
/** The most output that is kept. A program that writes more is stopped, as if it had run out of time. */
const MAX_OUTPUT = 64 * 1024 * 1024;

/**
 * Run a program with its arguments passed as they are, never through a shell.
 * Always resolves: a program that cannot start exits 127, one that outlives its
 * timeout exits 124, and one stopped through `signal` exits 130.
 *
 * The program runs in a process group of its own. A Ctrl-C in the terminal goes to the
 * dashboard's group, so it reaches the dashboard, which can then let a fix in hand
 * finish, and not the `claude` and `git` that are doing the fixing. And when a program
 * is stopped here (its time is up, or `signal` says so), whatever it started stops with it.
 */
export const realExec: Exec = (cmd, args, opts = {}) =>
  new Promise((resolve) => {
    if (opts.signal?.aborted) {
      resolve({ code: STOPPED, stdout: "", stderr: "" }); // asked to stop before it began
      return;
    }
    const ownGroup = process.platform !== "win32";
    const child = spawn(cmd, args, {
      env: { ...process.env, ...opts.env },
      ...(opts.cwd ? { cwd: opts.cwd } : {}),
      detached: ownGroup,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });

    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let done = false;

    /** Stop the program and everything in its group. */
    const kill = () => {
      try {
        if (ownGroup && child.pid !== undefined) {
          process.kill(-child.pid, "SIGTERM");
        } else {
          child.kill("SIGTERM");
        }
      } catch {
        // It has already gone.
      }
    };
    const outOfTime = () => {
      timedOut = true;
      kill();
    };
    const timer = opts.timeoutMs ? setTimeout(outOfTime, opts.timeoutMs) : undefined;
    opts.signal?.addEventListener("abort", kill, { once: true });

    const finish = (code: number, errorText = "") => {
      if (done) {
        return;
      }
      done = true;
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", kill);
      if (opts.signal?.aborted) {
        resolve({ code: STOPPED, stdout, stderr: "" });
        return;
      }
      // Only a program that could not start has words of the runner's own worth keeping.
      resolve({ code, stdout, stderr: stderr || (code === COULD_NOT_START ? errorText : "") });
    };

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
      opts.onStdout?.(chunk);
      if (stdout.length > MAX_OUTPUT) {
        outOfTime();
      }
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
      if (stderr.length > MAX_OUTPUT) {
        outOfTime();
      }
    });

    // The program could not be started at all: there is no such program, or it may not be run.
    child.on("error", (error) => finish(COULD_NOT_START, error.message));
    child.on("close", (code) => {
      if (timedOut) {
        finish(TIMED_OUT);
      } else {
        // Ended by a signal that was not ours: it did not run to an end of its own.
        finish(code ?? COULD_NOT_START);
      }
    });

    child.stdin.on("error", () => {});
    child.stdin.end(opts.input ?? "");
  });
