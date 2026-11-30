import assert from "node:assert/strict";
import { test } from "node:test";

import { whenIdle } from "../idle.ts";

test("whenIdle waits for the running job before going on", () => {
  let busy = true;
  let went = 0;
  const waits: (() => void)[] = [];
  whenIdle(
    () => busy,
    () => went++,
    (fn) => waits.push(fn),
  );
  assert.equal(went, 0);
  waits.shift()!();
  assert.equal(went, 0); // still busy
  busy = false;
  waits.shift()!();
  assert.equal(went, 1);
  assert.equal(waits.length, 0);

  whenIdle(
    () => false,
    () => went++,
    (fn) => waits.push(fn),
  );
  assert.equal(went, 2); // nothing running: straight away
});
