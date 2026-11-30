import assert from "node:assert/strict";
import { existsSync, mkdirSync } from "node:fs";
import { test } from "node:test";

import { contextWith, fakeExec, fakeTimers, settle, sourceWith } from "../../../test/helpers.ts";
import type { Enricher } from "../../core/pipeline/types.ts";
import { HttpError } from "../../core/platform/http.ts";
import { type PostRequest, type PostResult, Refusal } from "../../sources/github/review/post.ts";
import { createApp } from "../server.ts";
import { req } from "./server.harness.ts";

// ---- Posting a review ----

/** An app whose posting is a stand-in that records what it was asked and answers as told. */
function reviewApp(
  answer: () => Promise<PostResult> = async () => ({
    comments: 2,
    inBody: 1,
    url: "https://git.example.com/o/r/pull/1#pullrequestreview-9",
  }),
) {
  const asked: PostRequest[] = [];
  const logged: string[] = [];
  const fields: Record<string, object | undefined> = {}; // what each event was last logged with
  const c = contextWith(
    { sources: ["fake"] },
    {
      exec: fakeExec({}),
      log: (event, given) => {
        logged.push(event);
        fields[event] = given;
      },
    },
  );
  const slow: Enricher<unknown> = {
    id: "slow-enricher",
    items: () => [{ key: "a", hash: "slow-a", input: 1 }],
    run: () => new Promise(() => {}),
  };
  const posting = createApp(c, [sourceWith(c, slow)], "tok", fakeTimers(), {
    post: async (_ctx, request) => {
      asked.push(request);
      return answer();
    },
  });
  const send = async (body: string, headers?: Record<string, string>) => {
    const res = await posting.handle(
      req("POST", "/api/review/post", { body, ...(headers ? { headers } : {}) }),
    );
    return { status: res.status, body: JSON.parse(res.body) };
  };
  return { ctx: c, app: posting, asked, send, logged, fields };
}

const REVIEW = {
  key: "o/r#1@aaa111",
  draft: "0123456789abcdef",
  event: "APPROVE",
  message: "lgtm",
  notes: [{ index: 0, text: "Rename `x`." }],
};

test("a press of Post posts that review and answers with what was posted", async () => {
  const r = reviewApp();
  const res = await r.send(JSON.stringify(REVIEW));
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, {
    comments: 2,
    inBody: 1,
    url: "https://git.example.com/o/r/pull/1#pullrequestreview-9",
  });
  assert.deepEqual(r.asked, [REVIEW]);
  assert.ok(existsSync(r.ctx.paths.site)); // redrawn, so open pages show that it was posted
});

test("a review is not posted without the page's token, or from another host", async () => {
  const r = reviewApp();
  assert.equal(
    (await r.send(JSON.stringify(REVIEW), { "x-divination-token": "wrong" })).status,
    403,
  );
  assert.equal((await r.send(JSON.stringify(REVIEW), { host: "evil.example" })).status, 403);
  assert.equal((await r.app.handle(req("GET", "/api/review/post"))).status, 405);
  assert.deepEqual(r.asked, []);
});

test("a malformed review request is refused and nothing is posted", async () => {
  const r = reviewApp();
  for (const body of [
    '{"key":"o/r#1","draft":"0123456789abcdef","event":"APPROVE"}',
    '{"key":"o/r#1@aaa111","event":"APPROVE"}',
    '{"key":"o/r#1@aaa111","draft":"0123456789abcdef","event":"MERGE"}',
    '{"key":"o/r#1@aaa111","draft":"0123456789abcdef","event":"COMMENT","notes":[{"index":"0","text":"x"}]}',
    "{}",
  ]) {
    const res = await r.send(body);
    assert.equal(res.status, 400, body);
    assert.equal(typeof res.body.error, "string");
  }
  assert.deepEqual(r.asked, []);
});

test("a refused post says why; a post GitHub rejected says what GitHub said", async () => {
  const refused = reviewApp(async () => {
    throw new Refusal("the PR has new commits since this draft was written; rerun the review");
  });
  assert.deepEqual(await refused.send(JSON.stringify(REVIEW)), {
    status: 409,
    body: { error: "the PR has new commits since this draft was written; rerun the review" },
  });

  const rejected = reviewApp(async () => {
    throw new Error(
      "HTTP 422 from https://git.example.com/api/v3/repos/o/r/pulls/1/reviews: Unprocessable Entity",
    );
  });
  const res = await rejected.send(JSON.stringify(REVIEW));
  assert.equal(res.status, 502);
  assert.match(res.body.error, /HTTP 422/);
  assert.ok(rejected.logged.includes("review-post-failed"));
});

test("a long review fits: this route takes a larger body than the others", async () => {
  const r = reviewApp();
  const long = {
    ...REVIEW,
    notes: Array.from({ length: 5 }, (_, index) => ({ index, text: "x".repeat(9000) })),
  };
  assert.equal((await r.send(JSON.stringify(long))).status, 200);
  assert.equal((await r.send(JSON.stringify({ ...REVIEW, pad: "x".repeat(200_001) }))).status, 400);
  assert.equal(
    (
      await r.app.handle(
        req("POST", "/api/live", { body: `{"on":true,"pad":"${"x".repeat(10_001)}"}` }),
      )
    ).status,
    400,
  );
});

test("a review can be posted while a refresh or a Claude call is running", async () => {
  const r = reviewApp();
  await r.app.handle(
    req("POST", "/api/enrich", { body: '{"enricher":"slow-enricher","key":"a"}' }),
  );
  await settle();
  assert.notEqual(r.app.status().job, null);
  assert.equal((await r.send(JSON.stringify(REVIEW))).status, 200);
});

test("what GitHub answered is shown to me but not written to the log: only its status is", async () => {
  const rejected = reviewApp(async () => {
    throw new HttpError(
      422,
      "https://git.example.com/api/v3/repos/o/r/pulls/1/reviews",
      '{"message":"the words of my review, echoed back"}',
    );
  });
  const res = await rejected.send(JSON.stringify(REVIEW));
  assert.equal(res.status, 502);
  assert.match(res.body.error, /echoed back/);
  assert.deepEqual(rejected.fields["review-post-failed"], {
    key: "o/r#1",
    error: "GitHub answered 422",
  });
});

test("once the review is on the PR, a page that cannot be redrawn does not make the post look failed", async () => {
  const r = reviewApp();
  mkdirSync(r.ctx.paths.site, { recursive: true }); // a folder where the page file goes: it cannot be written
  const res = await r.send(JSON.stringify(REVIEW));
  assert.equal(res.status, 200);
  assert.equal(res.body.comments, 2);
});

test("a review on its way to GitHub counts as work in hand, so a restart waits for it", async () => {
  let letGo = () => {};
  const r = reviewApp(
    () => new Promise((resolve) => (letGo = () => resolve({ comments: 0, inBody: 0 }))),
  );
  assert.equal(r.app.busy(), false);
  const sending = r.send(JSON.stringify(REVIEW));
  await settle();
  assert.equal(r.app.busy(), true);
  assert.equal(r.app.status().job, null); // it is not a job: a refresh can still start
  letGo();
  await sending;
  assert.equal(r.app.busy(), false);

  await r.app.handle(
    req("POST", "/api/enrich", { body: '{"enricher":"slow-enricher","key":"a"}' }),
  );
  await settle();
  assert.equal(r.app.busy(), true); // a running job is work in hand too
});
