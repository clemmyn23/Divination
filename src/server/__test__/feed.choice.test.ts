import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";

import { fakeSource } from "../../../test/helpers.ts";
import { readJson, writeJson } from "../../core/platform/store.ts";
import { claudeFed, createFeeder, readsOnRefresh, setReadsOnRefresh } from "../feed.ts";
import { setup, fed } from "./feed.harness.ts";

// ---- One source, now, and my own choice of what Refresh now reads ----

test("a forced read asks Claude for that one source now, whatever the settings and however recently it was read", async () => {
  const { ctx } = setup({ claudeReads: { onRefresh: false, throttleMinutes: 2 } });
  const mine = fed();
  const other = fed({ id: "other", title: "Other" });
  const feed = createFeeder();
  assert.deepEqual(
    await feed(ctx, [mine.source, other.source], { on: "force", source: "fake" }),
    [],
  );
  assert.deepEqual(
    await feed(ctx, [mine.source, other.source], { on: "force", source: "fake" }),
    [],
  ); // no throttle
  assert.deepEqual([mine.calls.length, other.calls.length], [2, 0]);
  assert.deepEqual(readJson(ctx.paths.inbox("fake"), null), { n: 2 });
});

test("what Refresh now reads is my choice per source where I have made one, and the setting otherwise", async () => {
  const { ctx } = setup({ claudeReads: { onRefresh: true, throttleMinutes: 0 } });
  const mine = fed();
  const other = fed({ id: "other", title: "Other" });
  const feed = createFeeder();

  assert.deepEqual([readsOnRefresh(ctx, "fake"), readsOnRefresh(ctx, "other")], [true, true]);
  setReadsOnRefresh(ctx, "other", false);
  assert.deepEqual([readsOnRefresh(ctx, "fake"), readsOnRefresh(ctx, "other")], [true, false]);
  await feed(ctx, [mine.source, other.source]);
  assert.deepEqual([mine.calls.length, other.calls.length], [1, 0]);

  // With the setting off, a source I switched on is still read.
  const off = setup({ claudeReads: { onRefresh: false } });
  const picked = fed();
  setReadsOnRefresh(off.ctx, "fake", true);
  await createFeeder()(off.ctx, [picked.source]);
  assert.equal(picked.calls.length, 1);
});

test("my choice is kept beside the live switch, and neither overwrites the other", async () => {
  const { ctx } = setup();
  const state = join(ctx.paths.out, "state.json");
  writeJson(state, { live: false });
  setReadsOnRefresh(ctx, "fake", false);
  assert.deepEqual(readJson(state, null), { live: false, reads: { fake: false } });
});

test("the sources Claude can read are the ones fed through their inbox that know how to ask", () => {
  const { ctx } = setup({ fake: { transport: "api" } });
  const fetched = fed(); // not on the inbox transport
  const silent = fakeSource({ id: "other" }); // on it, but with no way to ask
  const asks = fed({ id: "other", title: "Other" });
  assert.deepEqual(
    claudeFed(ctx, [fetched.source, silent]).map((s) => s.id),
    [],
  );
  assert.deepEqual(
    claudeFed(ctx, [fetched.source, asks.source]).map((s) => s.id),
    ["other"],
  );
});
