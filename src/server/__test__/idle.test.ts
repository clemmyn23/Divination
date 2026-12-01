import assert from "node:assert/strict";
import { test } from "node:test";

import { whenIdle, whenSettled } from "../idle.ts";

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

test("whenSettled leaves a moment after the last job, so its answer is on its way first", () => {
  let busy = true;
  let went = 0;
  const waits: (() => void)[] = [];
  whenSettled(
    () => busy,
    () => went++,
    (fn) => waits.push(fn),
  );
  waits.shift()!();
  assert.equal(went, 0); // still busy
  busy = false;
  waits.shift()!();
  assert.equal(went, 0); // idle, but only just: one more look
  waits.shift()!();
  assert.equal(went, 1);
  assert.equal(waits.length, 0);
});

test("whenSettled starts over when something began in that moment", () => {
  let busy = false;
  let went = 0;
  const waits: (() => void)[] = [];
  whenSettled(
    () => busy,
    () => went++,
    (fn) => waits.push(fn),
  );
  assert.equal(went, 0); // even with nothing running, not straight away
  busy = true;
  waits.shift()!();
  assert.equal(went, 0);
  busy = false;
  waits.shift()!();
  assert.equal(went, 0);
  waits.shift()!();
  assert.equal(went, 1);
});
