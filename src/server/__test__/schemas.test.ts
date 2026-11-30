import assert from "node:assert/strict";
import { test } from "node:test";

import {
  doneInput,
  enrichInput,
  fixInput,
  liveInput,
  readsInput,
  reviewInput,
  sourceInput,
} from "../schemas.ts";

const ok = (schema: { safeParse(v: unknown): { success: boolean } }, value: unknown) =>
  schema.safeParse(value).success;

test("a fix names one PR or all of them, and nothing else", () => {
  for (const key of ["all", "acme/monolith#12", "a.b/c-d_e#999999999"]) {
    assert.equal(ok(fixInput, { key }), true, key);
  }
  for (const key of [
    "",
    "acme/monolith",
    "acme/monolith#",
    "x#1",
    "a/b/c#1",
    "all ",
    "a/b#1; rm -rf",
    "a/b#1234567890",
    7,
  ]) {
    assert.equal(ok(fixInput, { key }), false, String(key));
  }
});

test("a switch is true or false, never a word for it", () => {
  assert.equal(ok(liveInput, { on: true }), true);
  for (const on of ["true", 1, null, undefined]) {
    assert.equal(ok(liveInput, { on }), false, String(on));
  }
  assert.equal(ok(readsInput, { source: "calendar", on: false }), true);
  assert.equal(ok(readsInput, { source: "calendar", on: "no" }), false);
  assert.equal(ok(doneInput, { key: "pr:o/r#1@abc", done: true }), true);
  assert.equal(ok(doneInput, { key: "pr:o/r#1@abc", done: "yes" }), false);
});

test("a name is a short, non-empty string", () => {
  assert.equal(ok(sourceInput, { source: "slack" }), true);
  for (const source of ["", "x".repeat(301), 7, null]) {
    assert.equal(ok(sourceInput, { source }), false, String(source).slice(0, 20));
  }
  assert.equal(ok(enrichInput, { enricher: "pr-review", key: "o/r#1@abc" }), true);
  assert.equal(ok(enrichInput, { enricher: "pr-review", key: "o/r#1@abc", again: true }), true);
  assert.equal(ok(enrichInput, { enricher: "", key: "k" }), false);
  assert.equal(ok(enrichInput, { enricher: "e", key: "k", again: "yes" }), false);
  // A done key may be longer than a name, up to the limit the store itself keeps.
  assert.equal(ok(doneInput, { key: "k".repeat(400), done: true }), true);
  assert.equal(ok(doneInput, { key: "k".repeat(401), done: true }), false);
});

const REVIEW = { key: "o/r#1@abc123", draft: "0123456789abcdef", event: "COMMENT" };

test("a review names its draft, its kind and its notes by index", () => {
  assert.deepEqual(reviewInput.parse(REVIEW), { ...REVIEW, message: "", notes: [] });
  assert.equal(ok(reviewInput, { ...REVIEW, event: "MERGE" }), false);
  assert.equal(ok(reviewInput, { ...REVIEW, draft: "nope" }), false);
  assert.equal(ok(reviewInput, { ...REVIEW, notes: [{ index: -1, text: "t" }] }), false);
  assert.equal(ok(reviewInput, { ...REVIEW, notes: [{ index: 1.5, text: "t" }] }), false);
  assert.equal(ok(reviewInput, { ...REVIEW, message: "x".repeat(10_001) }), false);
  const many = Array.from({ length: 101 }, (_, index) => ({ index, text: "t" }));
  assert.equal(ok(reviewInput, { ...REVIEW, notes: many }), false);
});

test("a review carries no file or line: anything else a note is sent with is dropped", () => {
  const parsed = reviewInput.parse({
    ...REVIEW,
    summary: "Fine.",
    notes: [{ index: 0, text: "t", file: "x.ts", line: 3 }],
    file: "y.ts",
  });
  assert.deepEqual(Object.keys(parsed).toSorted(), [
    "draft",
    "event",
    "key",
    "message",
    "notes",
    "summary",
  ]);
  assert.deepEqual(parsed.notes, [{ index: 0, text: "t" }]);
});
