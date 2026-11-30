import type { AttentionItem, Check, Source } from "../../core/pipeline/types.ts";
import type { Context } from "../../core/platform/types.ts";
import { asRecord } from "../../core/util/guards.ts";
import { errorMessage } from "../../core/util/text.ts";
import { claudeCheck } from "../../enrich/claude.ts";
import { createGithub } from "./client.ts";
import { collectGithub } from "./collect.ts";
import { checkClone } from "./fix/git.ts";
import { myDoneKey } from "./mine.panel.ts";
import { githubModel } from "./model.ts";
import { CREW, NEEDS_YOU, githubPanels, prDoneKey } from "./panel.ts";
import { prReview } from "./review.enricher.ts";
import type { GithubData, MyPull, PullRequest } from "./types.ts";

/** The lozenge in Needs you on a PR that I raised, which tells it from one waiting on my review. */
const MINE = "your PR";

const BUCKETS = new Set(["review_now", "quick_win", "flagged", "blocked", "skip", "excluded"]);
const CI = ["pass", "fail", "pending", "none"];
const WAITS_ON = new Set<unknown>(["me", "fix", "others", "draft"]);

const strings = (value: unknown) =>
  Array.isArray(value) && value.every((v) => typeof v === "string");

/** What is wrong with the list of my own PRs. It may be missing: data collected before they were has none. */
const FIX_OUTCOMES = new Set<unknown>(["pushed", "gave-up", "failed"]);

function validateMine(mine: unknown): string[] {
  if (mine === undefined) {
    return [];
  }
  if (!Array.isArray(mine)) {
    return ["mine must be a list"];
  }
  const problems: string[] = [];
  mine.forEach((raw: unknown, i) => {
    const pr = asRecord(raw);
    const waits = asRecord(pr.waits);
    for (const field of ["key", "headSha", "title", "url"]) {
      if (typeof pr[field] !== "string") {
        problems.push(`mine[${i}] needs ${field}`);
      }
    }
    for (const field of ["additions", "deletions", "updatedAt"]) {
      if (typeof pr[field] !== "number" || !Number.isFinite(pr[field])) {
        problems.push(`mine[${i}].${field} must be a number`);
      }
    }
    if (!CI.includes(pr.ci as string)) {
      problems.push(`mine[${i}].ci must be one of ${CI.join(", ")}`);
    }
    if (!WAITS_ON.has(waits.on)) {
      problems.push(`mine[${i}] needs waits.on`);
    }
    if (!strings(waits.reasons)) {
      problems.push(`mine[${i}] needs waits.reasons`);
    }
    // Missing in data collected before fixes were.
    if (pr.fix !== undefined) {
      const fix = asRecord(pr.fix);
      if (typeof fix.can !== "boolean" || typeof fix.spent !== "boolean") {
        problems.push(`mine[${i}].fix must say can and spent as true or false`);
      } else if (fix.last !== undefined) {
        const last = asRecord(fix.last);
        if (
          typeof last.at !== "number" ||
          !FIX_OUTCOMES.has(last.outcome) ||
          typeof last.text !== "string"
        ) {
          problems.push(`mine[${i}].fix.last needs at, outcome and text`);
        }
      }
    }
  });
  return problems;
}

/** Every field the panel prints or sorts by is checked, so data in the wrong shape is refused before it is drawn. */
function validate(data: unknown): string[] {
  if (typeof data !== "object" || data === null) {
    return ["github data must be an object"];
  }
  const d = data as { login?: unknown; prs?: unknown; mine?: unknown };
  const problems: string[] = [];
  if (typeof d.login !== "string") {
    problems.push("login must be a string");
  }
  if (!Array.isArray(d.prs)) {
    return [...problems, "prs must be a list"];
  }
  d.prs.forEach((raw: unknown, i) => {
    const pr = asRecord(raw);
    const rank = asRecord(pr.rank);
    for (const field of ["key", "headSha", "title", "url", "author", "request"]) {
      if (typeof pr[field] !== "string") {
        problems.push(`prs[${i}] needs ${field}`);
      }
    }
    for (const field of ["additions", "deletions", "createdAt"]) {
      if (typeof pr[field] !== "number" || !Number.isFinite(pr[field])) {
        problems.push(`prs[${i}].${field} must be a number`);
      }
    }
    if (!CI.includes(pr.ci as string)) {
      problems.push(`prs[${i}].ci must be one of ${CI.join(", ")}`);
    }
    if (!BUCKETS.has(rank.bucket as string)) {
      problems.push(`prs[${i}] needs rank.bucket`);
    }
    if (!Array.isArray(rank.reasons) || !rank.reasons.every((r) => typeof r === "string")) {
      problems.push(`prs[${i}] needs rank.reasons`);
    }
  });
  return [...problems, ...validateMine(d.mine)];
}

/** A PR waiting on my review, as a line in Needs you. */
function reviewItem(pr: PullRequest): AttentionItem {
  // The request ("rotation") is a lozenge here as it is in the queue, so it is not said again in words.
  const rest = pr.rank.reasons.filter((reason) => reason !== pr.request).join(", ");
  return {
    key: pr.key,
    title: pr.title,
    reason: [...pr.rank.reasons, ...(pr.byCrew ? [CREW] : [])].join(", "),
    // Who raised it comes first, with the crew lozenge beside the name it is about.
    parts: [
      { who: pr.author },
      ...(pr.byCrew ? [{ tag: CREW, kind: "crew" as const }] : []),
      { tag: pr.request },
      ...(rest ? [rest] : []),
    ],
    url: pr.url,
    at: pr.createdAt,
    doneKey: prDoneKey(pr),
  };
}

/** A PR of my own that calls for me (ready to merge, or changes requested), as a line in Needs you. */
function myItem(pr: MyPull): AttentionItem {
  const why = pr.waits.reasons.join(", ");
  return {
    key: `mine:${pr.key}`,
    title: pr.title,
    reason: `${MINE}, ${why}`,
    parts: [{ tag: MINE }, why],
    url: pr.url,
    at: pr.updatedAt,
    doneKey: myDoneKey(pr),
  };
}

async function doctor(ctx: Context): Promise<Check[]> {
  const host = ctx.config.github.host;
  if (!host) {
    return [
      {
        name: "host",
        ok: false,
        detail: "github.host is not set",
        fix: "set github.host in config/local.yaml",
      },
    ];
  }
  const checks: Check[] = [{ name: "host", ok: true, detail: host }];

  const token = await ctx.exec("gh", ["auth", "token", "--hostname", host]);
  if (token.code !== 0 || !token.stdout.trim()) {
    checks.push({
      name: "gh login",
      ok: false,
      detail: `gh is not logged in to ${host}`,
      fix: `gh auth login --hostname ${host}`,
    });
    return checks;
  }
  checks.push({ name: "gh login", ok: true, detail: `gh has a token for ${host}` });

  try {
    const login = await createGithub(ctx).login();
    checks.push({ name: "api", ok: true, detail: `signed in as ${login}` });
  } catch (e) {
    checks.push({ name: "api", ok: false, detail: errorMessage(e) });
  }
  return [...checks, ...(await fixChecks(ctx))];
}

/** What the Fix button needs, checked only when a clone is named: each clone, the build-log tool and Claude. */
async function fixChecks(ctx: Context): Promise<Check[]> {
  const clones = Object.entries(ctx.config.github.fix.clones);
  if (clones.length === 0) {
    return [];
  }
  const checks: Check[] = [];
  for (const [repo, clone] of clones) {
    try {
      await checkClone(ctx.exec, clone, ctx.config.github.host, repo);
      checks.push({ name: `fix clone ${repo}`, ok: true, detail: clone });
    } catch (e) {
      checks.push({
        name: `fix clone ${repo}`,
        ok: false,
        detail: errorMessage(e),
        fix: `set github.fix.clones in config/local.yaml to the path of your clone of ${repo}`,
      });
    }
  }
  const signedIn =
    (await ctx.exec("teamcity", ["auth", "status"], { timeoutMs: 15_000 })).code === 0;
  checks.push(
    signedIn
      ? { name: "teamcity", ok: true, detail: "the teamcity tool is signed in" }
      : {
          name: "teamcity",
          ok: false,
          detail: "the teamcity tool is not signed in, so a fix cannot read build logs",
          fix: "teamcity auth login",
        },
  );
  checks.push(await claudeCheck(ctx));
  return checks;
}

/** The PR review queue on the configured GitHub host. */
export const github: Source<GithubData> = {
  id: "github",
  title: "Review queue",
  doctor,
  collect: collectGithub,
  validate,
  attention: (data) => [
    ...data.prs.filter((pr) => NEEDS_YOU.includes(pr.rank.bucket)).map(reviewItem),
    ...(data.mine ?? []).filter((pr) => pr.waits.on === "me").map(myItem),
  ],
  panels: githubPanels,
  model: githubModel,
  enrichers: [prReview],
};
