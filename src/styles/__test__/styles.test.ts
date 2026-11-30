import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const dir = fileURLToPath(new URL("../", import.meta.url));
const app = readFileSync(`${dir}app.css`, "utf8");
/** The files app.css imports, in the order it imports them. */
const files = [...app.matchAll(/^@import "\.\/([a-z-]+\.css)";$/gm)].map((m) => m[1]);
const css = files.map((name) => readFileSync(`${dir}${name}`, "utf8")).join("\n");

test("app.css is nothing but imports of the files beside it, each exactly once", () => {
  assert.ok(files.length > 10);
  assert.equal(new Set(files).size, files.length);
  const rest = app
    .replaceAll(/\/\*[\s\S]*?\*\//g, "")
    .replaceAll(/^@import "\.\/[a-z-]+\.css";$/gm, "")
    .trim();
  assert.equal(rest, "");
  // The colours are defined last, where they have always been read.
  assert.equal(files.at(-1), "tokens.css");
});

test("the page fits the window and panels scroll inside themselves", () => {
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

test("no external resources: the styles fetch nothing from anywhere", () => {
  assert.deepEqual(
    [...css.matchAll(/url\(([^)]*)\)/g)].map((m) => m[1]),
    [],
  );
  assert.ok(!/@import\s+(?:url\()?["']?https?:/.test(css + app));
  assert.ok(!css.includes("@font-face"));
});
