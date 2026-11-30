import assert from "node:assert/strict";
import { test } from "node:test";

import { readDone } from "../../../../core/pipeline/done.ts";
import { Refusal, postedKey } from "../post.ts";
import { KEY, setup } from "./post.harness.ts";

test("a posted review is marked, so the page can say so", async () => {
  const { ctx, post } = setup();
  assert.equal(readDone(ctx)[postedKey(KEY)], undefined);
  await post({ message: "lgtm" });
  assert.equal(readDone(ctx)[postedKey(KEY)], ctx.now());
  assert.equal(postedKey(KEY), "posted:o/r#1@aaa111");
});

test("when GitHub refuses the review, its answer is the error and nothing is marked", async () => {
  const { ctx, post } = setup({
    review: async () => {
      throw new Error(
        "HTTP 422 from https://git.example.com/api/v3/repos/o/r/pulls/1/reviews: Unprocessable Entity",
      );
    },
  });
  await assert.rejects(
    post({ message: "lgtm" }),
    (e: unknown) => !(e instanceof Refusal) && /HTTP 422/.test((e as Error).message),
  );
  assert.equal(readDone(ctx)[postedKey(KEY)], undefined);
});

test("the log says which PR, what kind of review and how many notes, and none of the words", async () => {
  const { post, logged } = setup();
  await post({
    event: "APPROVE",
    message: "secret words",
    summary: "more words",
    notes: [
      { index: 0, text: "note words" },
      { index: 2, text: "loose words" },
    ],
  });
  assert.deepEqual(logged, [
    { event: "review-post", fields: { key: "o/r#1", event: "approve", comments: 1, inBody: 1 } },
  ]);
});

test("a link from GitHub that does not point at the configured host is dropped", async () => {
  const { post } = setup({ review: async () => ({ html_url: "https://evil.example/o/r/pull/1" }) });
  assert.deepEqual(await post({ message: "lgtm" }), { comments: 0, inBody: 0 });
});
