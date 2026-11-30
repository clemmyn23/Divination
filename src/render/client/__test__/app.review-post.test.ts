import assert from "node:assert/strict";
import { test } from "node:test";

import { LIVE, page, REVIEW_KEY } from "./app.harness.ts";

// A drafted review, opened up

test("Open review opens that PR's dialog and Close closes it, with or without the server", async () => {
  for (const status of [LIVE, null]) {
    const p = page(null, { status });
    await p.finishParsing();
    await p.click(p.review.open);
    assert.equal(p.review.dialog.open, true);
    await p.click(p.review.close);
    assert.equal(p.review.dialog.open, false);
    assert.equal(p.posts().length, 0);
  }
});

test("Post is off until there is something to send, and its label says what it will send", async () => {
  const p = page(null);
  await p.finishParsing();
  const r = p.review;
  await p.click(r.open);
  assert.deepEqual([r.post.textContent, r.post.disabled], ["Post · Comment", true]);

  r.first.box.checked = true;
  await p.input(r.first.box);
  assert.deepEqual([r.post.textContent, r.post.disabled], ["Post 1 comment · Comment", false]);

  r.second.box.checked = true;
  r.choose(r.kinds.changes);
  await p.input(r.kinds.changes);
  assert.deepEqual(
    [r.post.textContent, r.post.disabled],
    ["Post 2 comments · Request changes", false],
  );

  r.first.box.checked = false;
  r.second.box.checked = false;
  await p.input(r.second.box);
  assert.deepEqual([r.post.textContent, r.post.disabled], ["Post · Request changes", true]); // a change request must say something

  r.message.value = "lgtm";
  await p.input(r.message);
  assert.equal(r.post.disabled, false);

  r.message.value = "  ";
  r.choose(r.kinds.approve);
  await p.input(r.kinds.approve);
  assert.deepEqual([r.post.textContent, r.post.disabled], ["Post · Approve", false]); // an approval may be bare

  r.choose(r.kinds.comment);
  r.summary.box.checked = true;
  await p.input(r.summary.box);
  assert.deepEqual([r.post.textContent, r.post.disabled], ["Post · Comment", false]); // the summary alone is something to say
});

test("Post sends what is ticked, as it was edited, with my message and the kind I chose", async () => {
  const p = page(null);
  await p.finishParsing();
  const r = p.review;
  await p.click(r.open);
  r.second.box.checked = true;
  r.second.words.value = "Rename `x` to `total`.";
  r.summary.box.checked = true;
  r.message.value = "lgtm";
  r.choose(r.kinds.approve);
  await p.input(r.message);
  await p.click(r.post);

  assert.deepEqual(
    p.posts().map((q) => [q.url, q.headers["x-divination-token"], q.body]),
    [
      [
        "/api/review/post",
        "tok",
        {
          key: REVIEW_KEY,
          draft: "print-1",
          event: "APPROVE",
          message: "lgtm",
          summary: "Adds an avatar menu.",
          notes: [{ index: 1, text: "Rename `x` to `total`." }],
        },
      ],
    ],
  );
  assert.equal(r.status.textContent, "Posted: 2 comments on lines, 1 in the overall comment.");
  assert.equal(r.post.disabled, true); // one press, one review

  await p.click(r.post);
  assert.equal(p.posts().length, 1);
});

test("a note that is not ticked is not sent, and neither is a ticked note whose text was cleared", async () => {
  const p = page(null);
  await p.finishParsing();
  const r = p.review;
  r.first.box.checked = true;
  r.first.words.value = "  ";
  r.second.box.checked = true;
  await p.input(r.second.box);
  assert.equal(r.post.textContent, "Post 1 comment · Comment");
  await p.click(r.post);
  assert.deepEqual(p.posts()[0].body, {
    key: REVIEW_KEY,
    draft: "print-1",
    event: "COMMENT",
    message: "",
    notes: [{ index: 1, text: "Rename `x`." }],
  });
});

test("what was posted is said plainly, whatever the mix", async () => {
  const said = async (body: object) => {
    const p = page(null);
    p.server.review.body = body;
    await p.finishParsing();
    p.review.message.value = "lgtm";
    await p.input(p.review.message);
    await p.click(p.review.post);
    return p.review.status.textContent;
  };
  assert.equal(await said({ comments: 0, inBody: 0 }), "Posted.");
  assert.equal(await said({ comments: 1, inBody: 0 }), "Posted: 1 comment on a line.");
  assert.equal(await said({ comments: 0, inBody: 2 }), "Posted: 2 in the overall comment.");
});

test("a post that was refused says why in the dialog, and can be tried again", async () => {
  const p = page(null);
  p.server.review = {
    status: 409,
    body: { error: "the PR has new commits since this draft was written; rerun the review" },
    hold: null,
  };
  await p.finishParsing();
  const r = p.review;
  r.message.value = "lgtm";
  await p.input(r.message);
  await p.click(r.post);
  assert.equal(
    r.status.textContent,
    "Not posted: the PR has new commits since this draft was written; rerun the review",
  );
  assert.equal(r.post.disabled, false);

  p.server.review = { status: 200, body: { comments: 0, inBody: 0 }, hold: null };
  await p.click(r.post);
  assert.equal(r.status.textContent, "Posted.");
});

test("a page whose token is no longer good says to reopen the review, and keeps the ticks", async () => {
  const p = page(null);
  p.server.review = { status: 403, body: { error: "missing or wrong token" }, hold: null };
  await p.finishParsing();
  const r = p.review;
  r.first.box.checked = true;
  await p.input(r.first.box);
  await p.click(r.post);
  assert.match(r.status.textContent, /out of date/);
  assert.ok(p.session.get("divination-review")!.includes('"on":true'));
});

test("with the server down, Post is off", async () => {
  const p = page(null, { status: null });
  await p.finishParsing();
  const r = p.review;
  r.first.box.checked = true;
  await p.input(r.first.box);
  assert.equal(r.post.disabled, true);
  await p.click(r.post);
  assert.equal(p.posts().length, 0);
});

test("nothing posts a review but a press of Post", async () => {
  const p = page(null);
  await p.finishParsing();
  const r = p.review;
  await p.click(r.open);
  r.first.box.checked = true;
  await p.input(r.first.box);
  r.choose(r.kinds.approve);
  await p.input(r.kinds.approve);
  await p.click(r.first.copy);
  await p.click(r.close);
  await p.poll();
  assert.equal(p.posts().length, 0);
});
