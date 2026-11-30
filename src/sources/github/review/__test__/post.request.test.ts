import assert from "node:assert/strict";
import { test } from "node:test";

import { parsePost } from "../post.ts";
import { KEY } from "./post.harness.ts";

// ---- Reading the request ----

const PRINT = "0123456789abcdef";

const GOOD = {
  key: KEY,
  draft: PRINT,
  event: "APPROVE",
  message: "lgtm",
  summary: "Fine.",
  notes: [{ index: 0, text: "x" }],
};

test("a well-formed request is read as it is", () => {
  assert.deepEqual(parsePost(GOOD), GOOD);
  assert.deepEqual(parsePost({ key: KEY, draft: PRINT, event: "COMMENT" }), {
    key: KEY,
    draft: PRINT,
    event: "COMMENT",
    message: "",
    notes: [],
  });
});

test("a malformed request is described, not read", () => {
  const bad: [object, RegExp][] = [
    [{ ...GOOD, key: 7 }, /"key"/],
    [{ ...GOOD, key: "o/r#1" }, /"key"/],
    [{ ...GOOD, draft: undefined }, /"draft"/],
    [{ ...GOOD, draft: "print" }, /"draft"/],
    [{ ...GOOD, draft: 7 }, /"draft"/],
    [{ ...GOOD, event: "MERGE" }, /"event"/],
    [{ ...GOOD, event: "approve" }, /"event"/],
    [{ ...GOOD, message: 7 }, /"message"/],
    [{ ...GOOD, message: "x".repeat(10_001) }, /"message"/],
    [{ ...GOOD, summary: 7 }, /"summary"/],
    [{ ...GOOD, notes: "all" }, /"notes"/],
    [{ ...GOOD, notes: [{ index: 0.5, text: "x" }] }, /"notes"/],
    [{ ...GOOD, notes: [{ index: -1, text: "x" }] }, /"notes"/],
    [{ ...GOOD, notes: [{ index: "0", text: "x" }] }, /"notes"/],
    [{ ...GOOD, notes: [{ index: 0, text: "  " }] }, /"notes"/],
    [{ ...GOOD, notes: [{ index: 0, text: 7 }] }, /"notes"/],
    [{ ...GOOD, notes: [null] }, /"notes"/],
    [
      {
        ...GOOD,
        notes: [
          { index: 0, text: "x" },
          { index: 0, text: "y" },
        ],
      },
      /"notes"/,
    ],
    [
      { ...GOOD, notes: Array.from({ length: 101 }, (_, index) => ({ index, text: "x" })) },
      /"notes"/,
    ],
  ];
  for (const [fields, what] of bad) {
    const read = parsePost(fields as Record<string, unknown>);
    assert.equal(typeof read, "string", JSON.stringify(fields).slice(0, 80));
    assert.match(read as string, what);
  }
});
