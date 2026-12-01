import assert from "node:assert/strict";
import { test } from "node:test";

import { NOW, view } from "../../../../test/helpers.ts";
import { isDone } from "../done.ts";
import { isOld } from "../old.ts";

const DAY = 86_400_000;

test("something is old once it has waited longer than the limit; exactly at the limit is not old", () => {
  const limit = view.config.hideOlderThanDays;
  assert.equal(isOld(NOW - (limit + 1) * DAY, view), true);
  assert.equal(isOld(NOW - limit * DAY, view), false);
  assert.equal(isOld(NOW, view), false);
});

test("something with no date is never old, and a limit of 0 switches the folding off", () => {
  assert.equal(isOld(undefined, view), false);
  const never = { ...view, config: { ...view.config, hideOlderThanDays: 0 } };
  assert.equal(isOld(NOW - 900 * DAY, never), false);
});

test("a line is done when its key has been ticked off, and a line with no key never is", () => {
  const ticked = { ...view, done: { "pr:o/r#1@abc": NOW } };
  assert.equal(isDone("pr:o/r#1@abc", ticked), true);
  assert.equal(isDone("pr:o/r#1@def", ticked), false);
  assert.equal(isDone(undefined, ticked), false);
  // A key that happens to be the name of something every object has is not thereby done.
  assert.equal(isDone("toString", ticked), false);
});
