import assert from "node:assert/strict";
import { test } from "node:test";

import { cut, errorMessage } from "../text.ts";

test("text within the limit is left alone", () => {
  assert.equal(cut("hello", 5), "hello");
});

test("longer text is cut to the limit, ending in an ellipsis", () => {
  assert.equal(cut("hello there", 5), "hell…");
  assert.equal(cut("hello there", 5).length, 5);
});

test("an error gives its message", () => {
  assert.equal(errorMessage(new Error("it broke")), "it broke");
});

test("something thrown that is not an error is given as text", () => {
  assert.equal(errorMessage("plain"), "plain");
  assert.equal(errorMessage(404), "404");
  assert.equal(errorMessage(undefined), "undefined");
});
