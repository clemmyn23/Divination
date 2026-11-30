import assert from "node:assert/strict";
import { test } from "node:test";

import { asRecord, isObject } from "../guards.ts";

test("only a plain object is an object: not a list, not null, not text", () => {
  assert.equal(isObject({ a: 1 }), true);
  assert.equal(isObject({}), true);
  assert.equal(isObject([1]), false);
  assert.equal(isObject(null), false);
  assert.equal(isObject("text"), false);
  assert.equal(isObject(undefined), false);
});

test("a value read as a record is itself when it is an object, and empty otherwise", () => {
  const value = { a: 1 };
  assert.equal(asRecord(value), value);
  assert.deepEqual(asRecord(null), {});
  assert.deepEqual(asRecord("text"), {});
  assert.deepEqual(asRecord(undefined), {});
  assert.equal(asRecord("text").anything, undefined);
});
