import assert from "node:assert/strict";
import { test } from "node:test";

import { FakeElement, page } from "./app.harness.ts";

// Copy

test("copy buttons still copy and say so", async () => {
  const p = page(null);
  await p.finishParsing();
  const button = new FakeElement("copy-1", "Copy comment");
  button.dataset.copy = "Rename `x`.";
  const seen: string[] = [];
  Object.defineProperty(button, "textContent", {
    set(value: string) {
      seen.push(value);
    },
    get() {
      return seen.at(-1) ?? "Copy comment";
    },
  });
  await p.click(button);
  assert.deepEqual(seen, ["Copied", "Copy comment"]);
});
