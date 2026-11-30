// Everything the page server holds and does, with no HTTP in it: the job queue, the live
// timer, the activity log, and one method for each thing a page can ask for. Whatever
// answers requests (the old request handler, the Start app's server functions) is a thin
// layer over one of these.

import { tick } from "../cli/commands/tick.ts";
import { changedAt, markChanged } from "../core/pipeline/changed.ts";
import { DONE_KEY_MAX, setDone as markDone } from "../core/pipeline/done.ts";
import { type PageModel, pageModelFor } from "../core/pipeline/model.ts";
import { transportOf } from "../core/pipeline/reads.ts";
import { readEnvelope } from "../core/pipeline/sources.ts";
import type { Source } from "../core/pipeline/types.ts";
import { HttpError } from "../core/platform/http.ts";
import type { Context } from "../core/platform/types.ts";
import { errorMessage } from "../core/util/text.ts";
import { enrichOnDemand } from "../enrich/on-demand.ts";
import { sweepWorktrees } from "../sources/github/fix/git.ts";
import { type FixProgress, fixJob } from "../sources/github/fix/job.ts";
import { type fixOne, workRoot } from "../sources/github/fix/run.ts";
import {
  type PostResult,
  Refusal,
  parsePost,
  postReview as postToGithub,
} from "../sources/github/review/post.ts";
import { createActivity } from "./activity.ts";
import {
  claudeFed,
  createFeeder,
  everyMinutes,
  readsOnRefresh,
  setReadsOnRefresh,
} from "./feed.ts";
import { createJobs } from "./jobs.ts";
import { type Timers, createLive } from "./live.ts";
import { FIX_KEY } from "./schemas.ts";

const MAX_FIELD = 300;
const ERROR_MAX = 300;

/**
 * What a page is told when it asks for something. `started` marks an answer given as a
 * job began, not when it ended. A refusal says why in plain words: 400 for a request
 * that makes no sense, 409 for one that cannot be taken right now.
 */
export type Answer =
  | { ok: true; started?: true; status: Status }
  | { ok: false; code: 400 | 409; error: string };

/**
 * The page as data, with what it was drawn from: the stamp of the data as it stood, and
 * which start of the server drew it. A page compares these with the status it polls, so
 * it notices a change or a restart that happened before it first asked.
 */
export type PageView = PageModel & { drawnFrom: { changedAt: number; startedAt: number } };

/** What posting a review came to. 502 is GitHub's refusal, or GitHub not answering. */
export type PostAnswer =
  | { ok: true; posted: PostResult }
  | { ok: false; code: 400 | 409 | 502; error: string };

export type Runtime = ReturnType<typeof createRuntime>;
export type Status = ReturnType<Runtime["status"]>;

/**
 * The page server's state and work.
 *
 * It owns the live-update timer, and is the only way a button press reaches an LLM: a
 * sparkle button through `enrich` (and the same button, while Claude works for it, stops
 * that call), Refresh now and a source's Read now through `refresh` and `readNow`, a Fix
 * button through `fix`. The timer reaches one too, but only for a source given an
 * interval in `claudeReads.everyMinutes`. Two methods change something outside this
 * machine, and nothing else here does: `fix` pushes a commit to one of my own PRs, and
 * `postReview` posts a drafted review to its PR.
 */
export function createRuntime(
  base: Context,
  sources: Source<any>[],
  timers?: Timers,
  deps: { fix?: typeof fixOne; post?: typeof postToGithub } = {},
) {
  // Everything the tool reports through `log` is also kept for the page's activity view.
  const activity = createActivity(
    base.now,
    sources.map((source) => {
      const envelope = readEnvelope(source, base);
      return {
        id: source.id,
        title: source.title,
        state: envelope.ok ? ("ok" as const) : ("failed" as const),
        at: envelope.collectedAt,
        ...(envelope.ok || !envelope.error ? {} : { error: envelope.error }),
        ...(transportOf(base.config, source.id) === "inbox" ? { byHand: true } : {}),
      };
    }),
  );
  const ctx: Context = {
    ...base,
    log(event, fields) {
      base.log(event, fields);
      activity.record(event, fields);
    },
  };

  const jobs = createJobs(ctx.now);
  // The fix that is running, if one is: which PR it is on, and whether a Fix all has been asked to stop.
  let fixing: FixProgress | null = null;
  let stopping = false;
  // The Claude call a sparkle button started, while it runs: aborting this stops its program.
  let asking: AbortController | null = null;
  // Reviews on their way to GitHub. A post is not a job, but it is work in hand: a server
  // stopped in the middle of one would leave the page not knowing whether it went.
  let posting = 0;
  // A fix that was killed with the server leaves its worktree behind. Nothing waits on this.
  void sweepWorktrees(ctx.exec, Object.values(ctx.config.github.fix.clones), workRoot(ctx));
  const feed = createFeeder();
  const startedAt = ctx.now(); // changes on every restart, which tells an open page to reload

  // The timer: the plain refresh, then Claude reads any source whose interval in
  // `claudeReads.everyMinutes` has come round. Outside working hours neither happens.
  const live = createLive(
    ctx,
    () => {
      jobs.run("tick", async () => {
        if ((await tick(ctx, sources)) !== "ran") {
          return;
        }
        const failures = await feed(ctx, sources, { on: "timer" });
        if (failures.length > 0) {
          throw new Error(failures.join("; "));
        }
      });
    },
    timers,
  );

  // The sources Claude can read, and what Refresh now and the timer do for each.
  const feeds = () =>
    claudeFed(ctx, sources).map((source) => ({
      id: source.id,
      title: source.title,
      onRefresh: readsOnRefresh(ctx, source.id),
      everyMinutes: everyMinutes(ctx, source.id),
    }));

  const status = () => ({
    ...live.state(),
    /** When what the page shows last changed. A page that sees this move asks for the page again. */
    changedAt: changedAt(ctx),
    startedAt,
    sources: activity.sources(),
    feeds: feeds(),
    job: jobs.current(),
    lastJob: jobs.last(),
    fix: fixing ? { ...fixing, stopping } : null,
  });

  const taken = (): Answer => ({ ok: true, status: status() });
  const refused = (code: 400 | 409, error: string): Answer => ({ ok: false, code, error });
  /** The answer to a press that starts a job: taken if it started, busy if another is running. */
  const begun = (started: boolean): Answer =>
    started ? { ok: true, started: true, status: status() } : refused(409, "busy");
  const short = (v: unknown): v is string =>
    typeof v === "string" && v !== "" && v.length <= MAX_FIELD;

  return {
    ctx,
    activity,
    live,
    status,

    /**
     * The page as it stands right now, as data. Reads what was last gathered; calls nothing.
     * The stamp is read before the page is put together: a change made meanwhile then
     * looks newer than this page, and the page asks again.
     */
    view(): PageView {
      const drawnFrom = { changedAt: changedAt(ctx), startedAt };
      return { ...pageModelFor(ctx, sources), drawnFrom };
    },

    /** Start or pause the live timer. */
    setLive(on: unknown): Answer {
      if (typeof on !== "boolean") {
        return refused(400, '"on" must be true or false');
      }
      if (on) {
        live.start();
      } else {
        live.pause();
      }
      return taken();
    },

    /**
     * Refresh now: the plain refresh first, then Claude reads the sources switched on for
     * it (`claudeReads.onRefresh`, or my own choice for a source on the page).
     */
    refresh(): Answer {
      return begun(
        jobs.run("tick", async () => {
          await tick(ctx, sources, { force: true });
          const failures = await feed(ctx, sources);
          if (failures.length > 0) {
            throw new Error(failures.join("; "));
          }
        }),
      );
    },

    /** A source's own Read now button: Claude reads that one source at once. */
    readNow(id: unknown): Answer {
      const source =
        typeof id === "string" ? claudeFed(ctx, sources).find((s) => s.id === id) : undefined;
      if (!source) {
        return refused(400, '"source" must be a source that Claude reads');
      }
      return begun(
        jobs.run(`feed:${source.id}`, async () => {
          const failures = await feed(ctx, sources, { on: "force", source: source.id });
          if (failures.length > 0) {
            throw new Error(failures.join("; "));
          }
        }),
      );
    },

    /** The refresh options: whether Refresh now has Claude read a source. */
    setReads(id: unknown, on: unknown): Answer {
      const known = typeof id === "string" && claudeFed(ctx, sources).some((s) => s.id === id);
      if (!known || typeof on !== "boolean") {
        return refused(400, '"source" must be a source that Claude reads and "on" true or false');
      }
      setReadsOnRefresh(ctx, id, on);
      ctx.log("reads", { source: id, on });
      return taken();
    },

    /** Tick a line off, or take the tick back. */
    setDone(key: unknown, done: unknown): Answer {
      if (
        typeof key !== "string" ||
        key === "" ||
        key.length > DONE_KEY_MAX ||
        typeof done !== "boolean"
      ) {
        return refused(400, '"key" must be a short string and "done" true or false');
      }
      markDone(ctx, key, done);
      markChanged(ctx); // open pages see the change and show it
      return taken();
    },

    /** A sparkle button: an LLM call for a draft or a summary. `again` reruns an item that has an answer. */
    enrich(enricher: unknown, key: unknown, again?: unknown): Answer {
      if (!short(enricher) || !short(key)) {
        return refused(400, '"enricher" and "key" must be short strings');
      }
      if (again !== undefined && typeof again !== "boolean") {
        return refused(400, '"again" must be true or false');
      }
      return begun(
        jobs.run(`enrich:${enricher}:${key}`, async () => {
          // Every program this call runs can be stopped from the page.
          const stop = new AbortController();
          asking = stop;
          const stoppable: Context = {
            ...ctx,
            exec: (cmd, args, opts) => ctx.exec(cmd, args, { ...opts, signal: stop.signal }),
          };
          try {
            await enrichOnDemand(stoppable, sources, enricher, key, { again: again === true });
          } catch (e) {
            if (!stop.signal.aborted) {
              throw e;
            }
            // Stopped on purpose: nothing was kept for the item, and it is not a failure.
            ctx.log("enrich-stopped", { enricher, key });
            return;
          } finally {
            asking = null;
          }
          markChanged(ctx);
        }),
      );
    },

    /**
     * The Stop button a sparkle button turns into while Claude works for it: the run is
     * ended there and then, and what it had so far is thrown away. It stops nothing else:
     * a refresh, a Claude read and a fix all run to their end.
     */
    stopEnrich(): Answer {
      if (asking === null) {
        return refused(409, "nothing to stop");
      }
      asking.abort();
      return taken();
    },

    /**
     * The Fix button: Claude edits files in a throwaway worktree and this tool pushes the
     * result to that PR's branch. Like enrich, nothing but a press reaches it.
     */
    fix(key: unknown): Answer {
      if (typeof key !== "string" || key.length > MAX_FIELD || !FIX_KEY.test(key)) {
        return refused(400, '"key" must be a PR, as owner/repo#number, or "all"');
      }
      return begun(
        jobs.run(`fix:${key}`, async () => {
          try {
            await fixJob(ctx, sources, key, {
              shouldStop: () => stopping,
              onProgress: (progress) => {
                fixing = progress;
              },
              ...(deps.fix ? { fix: deps.fix } : {}),
            });
          } finally {
            fixing = null;
            stopping = false;
          }
        }),
      );
    },

    /**
     * Stop a Fix all after the PR it is on. The one method that acts while a job runs; a
     * fix in hand is never cut short.
     */
    stopFix(): Answer {
      if (jobs.current()?.name !== "fix:all") {
        return refused(409, "nothing to stop");
      }
      stopping = true;
      return taken();
    },

    /**
     * The Post button in a drafted review's dialog: the ticked notes go to the PR as one
     * review, under my name. Nothing but that press reaches this, and no LLM is involved.
     * It is answered when GitHub has answered, and is not a job: it does not wait for a
     * refresh that happens to be running.
     */
    async postReview(fields: Record<string, unknown>): Promise<PostAnswer> {
      const request = parsePost(fields);
      if (typeof request === "string") {
        return { ok: false, code: 400, error: request };
      }
      let posted: PostResult;
      posting++;
      try {
        posted = await (deps.post ?? postToGithub)(ctx, request);
      } catch (e) {
        const error = errorMessage(e).slice(0, ERROR_MAX);
        if (e instanceof Refusal) {
          return { ok: false, code: 409, error };
        }
        // GitHub's answer is shown in the dialog. The log gets only its status: an answer
        // may quote what it was sent, and a review's words are never logged.
        try {
          ctx.log("review-post-failed", {
            key: request.key.split("@")[0],
            error: e instanceof HttpError ? `GitHub answered ${e.status}` : error,
          });
        } catch {
          // The log could not be written; the answer below says what happened.
        }
        return { ok: false, code: 502, error };
      } finally {
        posting--;
      }
      // The review is on the PR. A page that cannot be redrawn must not turn that into a
      // failure, which would invite a second press and a second review.
      try {
        markChanged(ctx); // open pages show that it was posted
      } catch {
        // The next refresh redraws it.
      }
      return { ok: true, posted };
    },

    /** Whether anything is in hand that a restart should wait for: a job, or a review being posted. */
    busy: () => jobs.current() !== null || posting > 0,

    /** Run the live timer if it was left on. For when the server starts. */
    start(): void {
      if (live.state().live) {
        live.start();
      }
    },

    /** Stop the live timer without changing whether it is on. For when the server stops. */
    close(): void {
      live.stop();
    },
  };
}
