import assert from "node:assert/strict";
import { test } from "node:test";

import { page } from "./app.harness.ts";

test("a reload keeps my place: each panel's scroll position and which folds were open", async () => {
  const p = page(null);
  await p.finishParsing();
  p.body.scrollTop = 240;
  p.fold.open = true;
  await p.click(p.tick); // reloads
  assert.deepEqual(JSON.parse(p.session.get("divination-view")!), {
    scroll: { prs: 240 },
    open: ["prs:stale done"],
  });

  const next = page(null, { session: p.session.get("divination-view")! });
  await next.finishParsing();
  assert.equal(next.body.scrollTop, 240);
  assert.equal(next.fold.open, true);
});

test("with nothing remembered, or storage blocked or holding junk, the page still loads", async () => {
  const fresh = page(null);
  await fresh.finishParsing();
  assert.deepEqual([fresh.body.scrollTop, fresh.fold.open], [0, false]);

  const junk = page(null, { session: "{not json" });
  await junk.finishParsing();
  assert.equal(junk.liveToggle.textContent, "Pause");

  const blocked = page(null, { storageBroken: true });
  await blocked.finishParsing();
  await blocked.click(blocked.tick);
  assert.equal(blocked.reloads, 1);
});
