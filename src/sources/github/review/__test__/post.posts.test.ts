import assert from "node:assert/strict";
import { test } from "node:test";

import { HOST } from "../../../../../test/fixtures/github/api.ts";
import { Refusal } from "../post.ts";
import { setup } from "./post.harness.ts";

test("ticked notes are posted as one review: each on its line, at the draft's commit", async () => {
  const { post, posted } = setup();
  const result = await post({
    notes: [
      { index: 0, text: "The handler is never removed.\n" },
      { index: 1, text: "Rename `y`." },
    ],
  });

  assert.deepEqual(result, {
    comments: 2,
    inBody: 0,
    url: `https://${HOST}/o/r/pull/1#pullrequestreview-9`,
  });
  assert.equal(posted.length, 1);
  assert.equal(posted[0].repo, "o/r");
  assert.equal(posted[0].number, 1);
  assert.deepEqual(posted[0].review, {
    commit_id: "aaa111",
    event: "COMMENT",
    body: "",
    comments: [
      { path: "src/a.ts", line: 3, side: "RIGHT", body: "The handler is never removed." },
      {
        path: "src/a.ts",
        line: 4,
        side: "RIGHT",
        start_line: 2,
        start_side: "RIGHT",
        body: "Rename `y`.",
      }, // my edit, not the draft's text
    ],
  });
});

test("my message comes first, then the ticked summary, then a note that has no line in the diff", async () => {
  const { post, posted } = setup();
  const result = await post({
    event: "REQUEST_CHANGES",
    message: "lgtm, mostly",
    summary: "Adds an avatar menu.",
    notes: [{ index: 2, text: "Not in the diff." }],
  });

  assert.equal(result.comments, 0);
  assert.equal(result.inBody, 1);
  assert.equal(posted[0].review.event, "REQUEST_CHANGES");
  assert.equal(
    posted[0].review.body,
    "lgtm, mostly\n\nAdds an avatar menu.\n\n**`src/b.ts:90`**\n\nNot in the diff.",
  );
  assert.deepEqual(posted[0].review.comments, []);
});

test("a note that was not ticked is not posted, and neither is the summary", async () => {
  const { post, posted } = setup();
  await post({ message: "lgtm", notes: [{ index: 0, text: "x" }] });
  const sent = JSON.stringify(posted[0].review);
  assert.ok(!sent.includes("Rename"));
  assert.ok(!sent.includes("Not in the diff"));
  assert.ok(!sent.includes("avatar menu"));
});

test("an approval may be bare", async () => {
  const { post, posted } = setup();
  assert.deepEqual(await post({ event: "APPROVE" }), {
    comments: 0,
    inBody: 0,
    url: `https://${HOST}/o/r/pull/1#pullrequestreview-9`,
  });
  assert.deepEqual(posted[0].review, {
    commit_id: "aaa111",
    event: "APPROVE",
    body: "",
    comments: [],
  });
});

test("a comment or a change request with nothing to say is refused, and nothing is sent", async () => {
  for (const event of ["COMMENT", "REQUEST_CHANGES"] as const) {
    const { post, posted } = setup();
    await assert.rejects(
      post({ event, message: "  " }),
      (e: unknown) => e instanceof Refusal && /nothing to post/.test(e.message),
    );
    assert.equal(posted.length, 0);
  }
});
