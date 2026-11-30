import assert from "node:assert/strict";
import { test } from "node:test";

import { page } from "./app.harness.ts";

// Theme

test("a saved theme is applied before the page is drawn, and the button is labelled once it exists", async () => {
  const p = page("dark");
  assert.equal(p.themeBeforeParse, "dark");
  await p.finishParsing();
  assert.equal(p.toggle.textContent, "☾ Dark");
});

test("with nothing saved the page follows the system and says so", async () => {
  const p = page(null);
  assert.equal(p.themeBeforeParse, undefined);
  await p.finishParsing();
  assert.equal(p.toggle.textContent, "◐ Auto");
});

test("pressing the toggle cycles auto, light, dark and remembers the choice", async () => {
  const p = page(null);
  await p.finishParsing();

  await p.click(p.toggle);
  assert.deepEqual(
    [p.root.dataset.theme, p.toggle.textContent, p.store.get("divination-theme")],
    ["light", "☀ Light", "light"],
  );

  await p.click(p.toggle);
  assert.deepEqual(
    [p.root.dataset.theme, p.toggle.textContent, p.store.get("divination-theme")],
    ["dark", "☾ Dark", "dark"],
  );

  await p.click(p.toggle);
  assert.deepEqual(
    [p.root.dataset.theme, p.toggle.textContent, p.store.get("divination-theme")],
    [undefined, "◐ Auto", "auto"],
  );
  assert.equal(p.posts().length, 0); // the theme is the browser's business, not the server's
});

test("a junk saved value falls back to auto", () => {
  assert.equal(page("neon").themeBeforeParse, undefined);
});

test("the toggle still works when the browser blocks storage", async () => {
  const p = page(null, { storageBroken: true });
  await p.finishParsing();
  await p.click(p.toggle);
  assert.equal(p.root.dataset.theme, "light");
});
