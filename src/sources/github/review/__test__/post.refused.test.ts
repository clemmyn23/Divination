import assert from "node:assert/strict";
import { test } from "node:test";

import { HOST } from "../../../../../test/fixtures/github/api.ts";
import { Refusal } from "../post.ts";
import { setup } from "./post.harness.ts";

test("with no draft for that PR at that commit, nothing is asked of GitHub", async () => {
  const { post, posted, asked } = setup({ draft: null });
  await assert.rejects(
    post({ message: "lgtm" }),
    (e: unknown) => e instanceof Refusal && /no drafted review/.test(e.message),
  );
  assert.deepEqual(asked, []);
  assert.equal(posted.length, 0);
});

test("a stored draft in the wrong shape is no draft", async () => {
  const { post, posted } = setup({ draft: { verdict: "comment" } });
  await assert.rejects(post({ message: "lgtm" }), Refusal);
  assert.equal(posted.length, 0);
});

test("a draft that was rerun since its dialog was drawn is refused: its notes are not the ones I ticked", async () => {
  const { post, posted, asked } = setup();
  await assert.rejects(
    post({ draft: "0123456789abcdef", notes: [{ index: 0, text: "x" }] }),
    (e: unknown) => e instanceof Refusal && /rerun/.test(e.message),
  );
  assert.deepEqual(asked, []);
  assert.equal(posted.length, 0);
});

test("once the review is on the PR, a log that cannot be written does not make the post look failed", async () => {
  const { post, posted } = setup({ logBroken: true });
  assert.deepEqual(await post({ message: "lgtm" }), {
    comments: 0,
    inBody: 0,
    url: `https://${HOST}/o/r/pull/1#pullrequestreview-9`,
  });
  assert.equal(posted.length, 1);
});

test("a note the draft does not have is refused before GitHub is asked anything", async () => {
  const { post, posted, asked } = setup();
  await assert.rejects(
    post({ notes: [{ index: 3, text: "x" }] }),
    (e: unknown) => e instanceof Refusal && /no note 4/.test(e.message),
  );
  assert.deepEqual(asked, []);
  assert.equal(posted.length, 0);
});

test("a PR with new commits since the draft is refused: the draft was written for another commit", async () => {
  const { post, posted } = setup({ pull: { head: { sha: "bbb222" } } });
  await assert.rejects(
    post({ message: "lgtm" }),
    (e: unknown) => e instanceof Refusal && /new commits/.test(e.message),
  );
  assert.equal(posted.length, 0);
});

test("a PR that is no longer open is refused", async () => {
  const { post, posted } = setup({ pull: { state: "closed" } });
  await assert.rejects(
    post({ message: "lgtm" }),
    (e: unknown) => e instanceof Refusal && /no longer open/.test(e.message),
  );
  assert.equal(posted.length, 0);
});

test("a key that is not a draft's key is refused", async () => {
  const { post, asked } = setup();
  for (const key of ["o/r#1", "all", "../x#1@aaa", "o/r#1@aaa111 "]) {
    await assert.rejects(post({ key, message: "lgtm" }), Refusal);
  }
  assert.deepEqual(asked, []);
});
