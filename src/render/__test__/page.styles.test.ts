import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { view } from "../../../test/helpers.ts";
import { renderPage } from "../page.ts";

test("the page fits the window and panels scroll inside themselves", () => {
  const themeDir = fileURLToPath(new URL("../theme/", import.meta.url));
  const css = readdirSync(themeDir)
    .map((f) => readFileSync(join(themeDir, f), "utf8"))
    .join("\n");
  for (const needle of [
    "height: 100dvh",
    "overflow: hidden",
    "overflow-y: auto",
    '[data-size="short"]',
    "grid-auto-flow: column dense",
  ]) {
    assert.ok(css.includes(needle), needle);
  }
});

test("theme defines tokens, dark mode and the phone breakpoint", () => {
  const themeDir = fileURLToPath(new URL("../theme/", import.meta.url));
  const css = readdirSync(themeDir)
    .map((f) => readFileSync(join(themeDir, f), "utf8"))
    .join("\n");
  for (const needle of [
    "--paper",
    "--accent",
    "light-dark(",
    "max-width: 640px",
    ".tint-butter",
    ".tint-blush",
    ".tint-mint",
    ".tint-lilac",
    ".tint-sky",
    '[data-stale="true"]',
    "button[data-enrich]",
    "button[data-fix]::before",
    ".fix-note",
    "ui-rounded",
  ]) {
    assert.ok(css.includes(needle), needle);
  }
});

test("no external resources", () => {
  const refs = [
    ...renderPage({ view, entries: [] }).matchAll(/(?:src|<link[^>]+href)="([^"]+)"/g),
  ].map((m) => m[1]);
  // The favicon is carried inside the page as a data address; nothing is fetched.
  assert.deepEqual(
    refs.filter((ref) => !ref.startsWith("data:")),
    [],
  );
});
