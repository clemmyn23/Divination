import { HOST } from "../../../../../test/fixtures/github/api.ts";
import { contextWith } from "../../../../../test/helpers.ts";
import { cachePut, hashOf } from "../../../../core/platform/cache.ts";
import type { Github, NewReview } from "../../client.ts";
import { type PostRequest, postReview } from "../post.ts";

export const KEY = "o/r#1@aaa111";

export const DRAFT = {
  verdict: "request_changes",
  summary: "Adds an avatar menu.",
  findings: [
    { file: "src/a.ts", line: "3", severity: "blocker", comment: "The handler is never removed." },
    { file: "src/a.ts", line: "2-4", severity: "nit", comment: "Rename `x`." },
    { file: "src/b.ts", line: "90", severity: "should-fix", comment: "Not in the diff." },
  ],
};

export const PATCH = "@@ -1,3 +1,4 @@\n one\n+two\n three\n four";

export function setup(
  over: {
    pull?: object;
    draft?: unknown;
    review?: (review: NewReview) => Promise<{ html_url?: string }>;
    logBroken?: boolean;
  } = {},
) {
  const logged: { event: string; fields?: object }[] = [];
  const ctx = contextWith(
    { github: { host: HOST } },
    {
      log: (event, fields) => {
        if (over.logBroken) {
          throw new Error("ENOSPC: the log could not be written");
        }
        logged.push({ event, ...(fields ? { fields } : {}) });
      },
    },
  );
  if (over.draft !== null) {
    cachePut(ctx, "pr-review", hashOf(KEY), over.draft ?? DRAFT);
  }
  const posted: { repo: string; number: number; review: NewReview }[] = [];
  const asked: string[] = [];
  const github = () =>
    ({
      pull: async () => {
        asked.push("pull");
        return { state: "open", head: { sha: "aaa111" }, ...over.pull };
      },
      patches: async () => {
        asked.push("patches");
        return [{ filename: "src/a.ts", patch: PATCH }, { filename: "logo.png" }];
      },
      review: async (repo: string, number: number, review: NewReview) => {
        posted.push({ repo, number, review });
        return over.review
          ? over.review(review)
          : { html_url: `https://${HOST}/o/r/pull/1#pullrequestreview-9` };
      },
    }) as unknown as Github;
  const post = (req: Partial<PostRequest>) =>
    postReview(
      ctx,
      {
        key: KEY,
        draft: hashOf(over.draft ?? DRAFT),
        event: "COMMENT",
        message: "",
        notes: [],
        ...req,
      },
      { github },
    );
  return { ctx, post, posted, asked, logged };
}
