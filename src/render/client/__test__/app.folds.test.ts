import assert from "node:assert/strict";
import { test } from "node:test";

import { page } from "./app.harness.ts";

test("a section I fold shut stays shut on later loads, until I open it again", async () => {
  const p = page(null);
  await p.finishParsing();
  assert.equal(p.section.open, true);

  p.section.open = false;
  await p.toggled(p.section);
  assert.equal(p.store.get("divination-folds"), '["my-prs:fix"]');

  const next = page(null, { folds: p.store.get("divination-folds")! });
  await next.finishParsing();
  assert.equal(next.section.open, false);

  next.section.open = true;
  await next.toggled(next.section);
  assert.equal(next.store.get("divination-folds"), "[]");
});

test("the page drawing its sections open is not me opening them: what I shut stays remembered", async () => {
  const p = page(null, { folds: '["my-prs:fix"]' });
  // While it reads the page, the browser reports each section drawn open as a toggle.
  await p.toggled(p.section);
  assert.equal(p.store.get("divination-folds"), '["my-prs:fix"]');
  await p.finishParsing();
  assert.equal(p.section.open, false);
  // Shutting it then reports one more toggle, which changes nothing.
  await p.toggled(p.section);
  assert.equal(p.store.get("divination-folds"), '["my-prs:fix"]');
});

test("shutting one section leaves the others I shut alone, even ones not on the page today", async () => {
  const p = page(null, { folds: '["my-prs:draft"]' });
  await p.finishParsing();
  assert.equal(p.section.open, true);
  p.section.open = false;
  await p.toggled(p.section);
  assert.equal(p.store.get("divination-folds"), '["my-prs:draft","my-prs:fix"]');
});

test("a fold that is not a section is not remembered this way, and blocked or junk storage breaks nothing", async () => {
  const p = page(null);
  await p.finishParsing();
  p.fold.open = true;
  await p.toggled(p.fold); // the old or done accordion
  assert.equal(p.store.get("divination-folds"), undefined);

  const junk = page(null, { folds: "{not json" });
  await junk.finishParsing();
  assert.equal(junk.section.open, true);
  junk.section.open = false;
  await junk.toggled(junk.section);
  assert.equal(junk.store.get("divination-folds"), '["my-prs:fix"]');

  const blocked = page(null, { storageBroken: true });
  await blocked.finishParsing();
  blocked.section.open = false;
  await blocked.toggled(blocked.section);
  assert.equal(blocked.liveToggle.textContent, "Pause");
});
