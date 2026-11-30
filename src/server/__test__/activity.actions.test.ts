import assert from "node:assert/strict";
import { test } from "node:test";

import { activity } from "./activity.harness.ts";

test("a fix reads as a story: which PR, each step, how it ended", () => {
  const { a } = activity();
  a.record("fix-start", { key: "o/r#8", what: "ci" });
  a.record("fix-step", { key: "o/r#8", step: "reading the log of Style check" });
  a.record("fix-end", { key: "o/r#8", outcome: "pushed", text: "Moved the helper." });
  a.record("fix-start", { key: "o/r#9", what: "conflicts" });
  a.record("fix-end", { key: "o/r#9", outcome: "gave-up", text: "Needs a database change." });
  a.record("fix-end", { key: "o/r#10", outcome: "failed", text: "the branch moved" });
  a.record("fix-end", { key: "o/r#11", outcome: "refused", text: "CI is still running" });
  a.record("fix-all", { pushed: 1, gaveUp: 1, failed: 1, refused: 1, skipped: 2 });
  assert.deepEqual(
    a.lines().map((l) => [l.level, l.text]),
    [
      ["info", "Fixing o/r#8 (CI failing)"],
      ["info", "o/r#8: reading the log of Style check"],
      ["info", "o/r#8: fix pushed: Moved the helper."],
      ["info", "Fixing o/r#9 (merge conflicts)"],
      ["info", "o/r#9: could not fix: Needs a database change."],
      ["error", "o/r#10: fix failed: the branch moved"],
      ["info", "o/r#11: not fixed: CI is still running"],
      ["info", "Fix all finished: 1 pushed, 1 gave up, 1 failed, 1 not fixed, 2 skipped"],
    ],
  );
});

test("a posted review says which PR, what kind and how many notes; a failed one says why", () => {
  const { a } = activity();
  a.record("review-post", { key: "o/r#1", event: "approve", comments: 3, inBody: 1 });
  a.record("review-post", { key: "o/r#2", event: "request_changes", comments: 1, inBody: 0 });
  a.record("review-post", { key: "o/r#3", event: "comment", comments: 0, inBody: 0 });
  a.record("review-post-failed", { key: "o/r#4", error: "HTTP 422 from GitHub" });
  assert.deepEqual(
    a.lines().map((l) => [l.level, l.text]),
    [
      ["info", "Posted a review on o/r#1: approve, 3 comments on lines, 1 in the overall comment"],
      ["info", "Posted a review on o/r#2: request changes, 1 comment on a line"],
      ["info", "Posted a review on o/r#3: comment"],
      ["error", "Could not post the review on o/r#4: HTTP 422 from GitHub"],
    ],
  );
});

test("a Claude call I stopped is logged as stopped, not as an error", () => {
  const { a } = activity();
  a.record("llm", { ok: false, stopped: true, ms: 12_000, model: "opus" });
  a.record("enrich-stopped", { enricher: "pr-review", key: "o/r#1@abc" });
  assert.deepEqual(
    a.lines().map((l) => [l.level, l.text]),
    [
      ["info", "Claude (opus) was stopped after 12 s"],
      ["info", "Stopped asking for pr-review on o/r#1@abc"],
    ],
  );
});
