import assert from "node:assert/strict";
import { test } from "node:test";

import { contextWith, fakeSource } from "../../../test/helpers.ts";
import { readJson, writeJson } from "../../core/platform/store.ts";
import { createFeeder } from "../feed.ts";
import { MINUTE, fed } from "./feed.harness.ts";

// ---- On the timer ----

/** As `setup`, but on the real clock, so that an inbox file's own time lines up with `now`. */
function timed(local: object = {}) {
  let now = Date.now();
  const logged: [string, Record<string, unknown>][] = [];
  const ctx = contextWith(
    {
      fake: { transport: "inbox" },
      other: { transport: "inbox" },
      claudeReads: { everyMinutes: { fake: 30 } },
      ...local,
    },
    { now: () => now, log: (event, fields) => logged.push([event, { ...(fields as object) }]) },
  );
  return {
    ctx,
    logged,
    events: () => logged.map(([event]) => event),
    wait: (ms: number) => (now += ms),
  };
}

const TIMER = { on: "timer" } as const;

test("on the timer Claude reads only a source that was given an interval, whatever Refresh now is set to", async () => {
  const { ctx } = timed();
  const mine = fed();
  const other = fed({ id: "other", title: "Other" });
  const feed = createFeeder();
  assert.deepEqual(await feed(ctx, [mine.source, other.source], TIMER), []);
  assert.deepEqual([mine.calls.length, other.calls.length], [1, 0]);
  assert.deepEqual(readJson(ctx.paths.inbox("fake"), null), { n: 1 });
  // Refresh now is still off: the interval is the timer's alone.
  await feed(ctx, [mine.source, other.source]);
  assert.deepEqual([mine.calls.length, other.calls.length], [1, 0]);
});

test("an interval of 0, or none at all, keeps a source off the timer", async () => {
  const none = timed({ claudeReads: { onRefresh: true } });
  const a = fed();
  await createFeeder()(none.ctx, [a.source], TIMER);
  assert.equal(a.calls.length, 0);

  const zero = timed({ claudeReads: { everyMinutes: { fake: 0 } } });
  const b = fed();
  await createFeeder()(zero.ctx, [b.source], TIMER);
  assert.equal(b.calls.length, 0);
});

test("a timed read waits out its interval, and a tick that is not due says nothing", async () => {
  const { ctx, events, wait } = timed();
  const { source, calls } = fed();
  const feed = createFeeder();

  await feed(ctx, [source], TIMER);
  const quiet = events().length;
  wait(15 * MINUTE);
  assert.deepEqual(await feed(ctx, [source], TIMER), []);
  assert.equal(calls.length, 1);
  assert.equal(events().length, quiet); // no line in the log for every tick that passes

  wait(15 * MINUTE);
  await feed(ctx, [source], TIMER);
  assert.equal(calls.length, 2);
});

test("the interval is rounded to the timer's ticks, so a tick that lands a little early still reads", async () => {
  const { ctx, wait } = timed(); // every 30 minutes, on a 15 minute tick
  const { source, calls } = fed();
  const feed = createFeeder();
  await feed(ctx, [source], TIMER);
  wait(29 * MINUTE + 50_000); // the read itself took a while, so the second tick comes up short
  await feed(ctx, [source], TIMER);
  assert.equal(calls.length, 2);
});

test("a sweep run by hand or by Refresh now counts: the timer waits its interval from the inbox file's time", async () => {
  const { ctx, wait } = timed();
  const { source, calls } = fed();
  writeJson(ctx.paths.inbox("fake"), { n: 7 }); // dropped just now, by something else

  const afterRestart = createFeeder(); // nothing remembered
  await afterRestart(ctx, [source], TIMER);
  assert.equal(calls.length, 0);
  wait(31 * MINUTE);
  await afterRestart(ctx, [source], TIMER);
  assert.equal(calls.length, 1);

  // And a read started by Refresh now holds the timer off in the same way.
  const pressed = timed({ claudeReads: { onRefresh: true, everyMinutes: { fake: 30 } } });
  const again = fed();
  const feed = createFeeder();
  await feed(pressed.ctx, [again.source]);
  pressed.wait(10 * MINUTE);
  await feed(pressed.ctx, [again.source], TIMER);
  assert.equal(again.calls.length, 1);
});

test("a timed read that fails is reported, and is not tried again until its interval has passed", async () => {
  const { ctx, wait } = timed();
  let asked = 0;
  const source = fakeSource({
    feed: async () => {
      asked++;
      throw new Error("claude failed: no connector");
    },
  });
  const feed = createFeeder();
  assert.deepEqual(await feed(ctx, [source], TIMER), ["Fake: claude failed: no connector"]);
  wait(15 * MINUTE);
  assert.deepEqual(await feed(ctx, [source], TIMER), []);
  assert.equal(asked, 1);
  wait(15 * MINUTE);
  await feed(ctx, [source], TIMER);
  assert.equal(asked, 2);
});
