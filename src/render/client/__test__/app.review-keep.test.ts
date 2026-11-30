import assert from "node:assert/strict";
import { test } from "node:test";

import { settle } from "../../../../test/helpers.ts";
import { LIVE, page, REVIEW_KEY } from "./app.harness.ts";

test("while a review is open the page does not reload itself; it does when the review is closed", async () => {
  const p = page(null);
  await p.finishParsing();
  await p.click(p.review.open);
  p.server.status = { ...LIVE, renderedAt: 101 };
  await p.poll();
  await p.poll();
  assert.equal(p.reloads, 0);
  await p.click(p.review.close);
  assert.equal(p.reloads, 1);
});

test("closing a review reloads nothing when the page has not changed", async () => {
  const p = page(null);
  await p.finishParsing();
  await p.click(p.review.open);
  await p.poll();
  await p.click(p.review.close);
  assert.equal(p.reloads, 0);
});

test("after a post the page waits for the review to be closed before it shows the redrawn page", async () => {
  const p = page(null);
  await p.finishParsing();
  const r = p.review;
  await p.click(r.open);
  r.message.value = "lgtm";
  await p.input(r.message);
  await p.click(r.post);
  await p.poll();
  assert.equal(p.reloads, 0);
  assert.equal(r.status.textContent, "Posted: 2 comments on lines, 1 in the overall comment.");
  await p.click(r.close);
  assert.equal(p.reloads, 1);
});

test("ticks, edits, my message and the kind are kept across a reload", async () => {
  const first = page(null);
  await first.finishParsing();
  const a = first.review;
  a.second.box.checked = true;
  a.second.words.value = "Rename `x` to `total`.";
  a.message.value = "lgtm";
  a.choose(a.kinds.changes);
  await first.input(a.message);

  const again = page(null, { reviews: first.session.get("divination-review")! });
  await again.finishParsing();
  const b = again.review;
  assert.deepEqual(
    [b.summary.box.checked, b.first.box.checked, b.second.box.checked],
    [false, false, true],
  );
  assert.equal(b.second.words.value, "Rename `x` to `total`.");
  assert.equal(b.first.words.value, "The handler is never removed.");
  assert.equal(b.message.value, "lgtm");
  assert.deepEqual(
    [b.kinds.comment.checked, b.kinds.approve.checked, b.kinds.changes.checked],
    [false, false, true],
  );
  assert.deepEqual(
    [b.post.textContent, b.post.disabled],
    ["Post 1 comment · Request changes", false],
  );
});

test("what was kept for one draft is not put on another: a rerun starts clean", async () => {
  const first = page(null);
  await first.finishParsing();
  first.review.first.box.checked = true;
  first.review.message.value = "lgtm";
  await first.input(first.review.message);

  const rerun = page(null, {
    reviews: first.session.get("divination-review")!,
    draftPrint: "print-2",
  });
  await rerun.finishParsing();
  assert.equal(rerun.review.first.box.checked, false);
  assert.equal(rerun.review.message.value, "");
});

test("a posted review's ticks are not kept", async () => {
  const p = page(null);
  await p.finishParsing();
  const r = p.review;
  r.first.box.checked = true;
  await p.input(r.first.box);
  assert.ok(p.session.get("divination-review")!.includes(REVIEW_KEY));
  await p.click(r.post);
  assert.ok(!p.session.get("divination-review")!.includes(REVIEW_KEY));
});

test("junk kept for reviews, or storage that is blocked, does not stop the page", async () => {
  for (const reviews of [
    "{not json",
    "null",
    "[]",
    '{"o/r#1@aaa111":7}',
    '{"o/r#1@aaa111":{"draft":"print-1","picks":"all","event":"MERGE","message":7}}',
  ]) {
    const p = page(null, { reviews });
    await p.finishParsing();
    assert.equal(p.review.kinds.comment.checked, true, reviews);
    assert.equal(p.review.message.value, "", reviews);
    assert.equal(p.liveStatus.textContent.startsWith("next update"), true, reviews);
  }
  const blocked = page(null, { storageBroken: true });
  await blocked.finishParsing();
  blocked.review.first.box.checked = true;
  await blocked.input(blocked.review.first.box);
  assert.equal(blocked.review.post.disabled, false);
});

test("Copy in the dialog copies the note as I have edited it", async () => {
  const p = page(null);
  await p.finishParsing();
  p.review.second.words.value = "Rename `x` to `total`.";
  await p.click(p.review.second.copy);
  assert.deepEqual(p.copied, ["Rename `x` to `total`."]);
});

test("a review closed while it is being posted is not reloaded into a page that offers to post it again", async () => {
  const p = page(null);
  await p.finishParsing();
  const r = p.review;
  await p.click(r.open);
  r.first.box.checked = true;
  await p.input(r.first.box);
  p.server.status = { ...LIVE, renderedAt: 101 }; // the page changed behind the open review
  await p.poll();

  let answer = () => {};
  p.server.review.hold = new Promise((resolve) => (answer = resolve));
  const pressing = p.click(r.post);
  await settle();
  assert.ok(!p.session.get("divination-review")!.includes(REVIEW_KEY)); // dropped as it is sent, not when it is answered
  r.dialog.close(); // Escape, while GitHub is still answering
  assert.equal(p.reloads, 0);

  answer();
  await pressing;
  assert.equal(p.reloads, 1); // now the page may catch up, and it comes back with nothing ticked
  assert.equal(p.posts().length, 1);
});

test("a refused review's ticks are kept again, for the next try", async () => {
  const p = page(null);
  p.server.review = { status: 409, body: { error: "the PR has new commits" }, hold: null };
  await p.finishParsing();
  p.review.first.box.checked = true;
  await p.input(p.review.first.box);
  await p.click(p.review.post);
  assert.ok(p.session.get("divination-review")!.includes(REVIEW_KEY));
});

test("when the server does not answer, the page does not claim the review was not posted", async () => {
  const p = page(null);
  await p.finishParsing();
  const r = p.review;
  r.message.value = "lgtm";
  await p.input(r.message);
  p.server.status = null; // it stopped after the page last heard from it
  await p.click(r.post);
  assert.match(r.status.textContent, /may or may not have been posted/);
  assert.match(r.status.textContent, /Check the PR/);
});
