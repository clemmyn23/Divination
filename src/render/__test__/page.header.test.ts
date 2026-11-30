import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { fakeSource, item, ok, view } from "../../../test/helpers.ts";
import { renderPage } from "../page.ts";

test("controls and the token placeholder are in the header", () => {
  const html = renderPage({ view, entries: [] });
  assert.match(
    html,
    /<header>\s*<div id="controls">[\s\S]*id="live-toggle"[\s\S]*id="refresh-now"[\s\S]*id="live-status"/,
  );
  assert.ok(html.includes('<meta name="divination-token" content="__DIVINATION_TOKEN__">'));
});

test("styles and the script are inlined once each", () => {
  const html = renderPage({ view, entries: [] });
  assert.equal((html.match(/<style>/g) ?? []).length, 1);
  assert.equal((html.match(/<script>/g) ?? []).length, 1);
  assert.ok(html.includes("data-copy"));
  assert.ok(html.startsWith("<!doctype html>"));
});

test("mascot is in the header with the count", () => {
  const src = fakeSource({ attention: () => [item("1"), item("2"), item("3"), item("4")] });
  const html = renderPage({ view, entries: [{ source: src, envelope: ok({}) }] });
  assert.match(html, /<header[\s\S]*class="mascot mascot-alarmed"[\s\S]*<\/header>/);
  assert.match(html, /<div id="needs-you" data-count="4">\s*<svg class="mascot/);
});

test("a theme toggle sits with the other controls", () => {
  const html = renderPage({ view, entries: [] });
  const controls = html.slice(
    html.indexOf('<div id="controls">'),
    html.indexOf('<div class="masthead">'),
  );
  assert.match(controls, /<button id="theme-toggle" type="button"[^>]*>/);
});

test("the script runs in the head, so a saved theme applies before anything is drawn", () => {
  const html = renderPage({ view, entries: [] });
  assert.ok(html.indexOf("<script>") < html.indexOf("</head>"));
  assert.ok(html.indexOf("<style>") < html.indexOf("<script>"));
});

test("either theme can be forced, and auto follows the system", () => {
  const themeDir = fileURLToPath(new URL("../theme/", import.meta.url));
  const css = readFileSync(join(themeDir, "tokens.css"), "utf8");
  for (const needle of [
    "color-scheme: light dark",
    ':root[data-theme="light"]',
    ':root[data-theme="dark"]',
    "light-dark(",
  ]) {
    assert.ok(css.includes(needle), needle);
  }
});

test("the page carries its own favicon, with a badge when something needs you", () => {
  const calm = renderPage({ view, entries: [{ source: fakeSource(), envelope: ok({}) }] });
  assert.match(calm, /<link rel="icon" type="image\/svg\+xml" href="data:image\/svg\+xml,[^"]+">/);
  assert.ok(
    !decodeURIComponent(calm.match(/<link rel="icon"[^>]*href="([^"]+)"/)![1]).includes(
      'class="badge"',
    ),
  );

  const busy = renderPage({
    view,
    entries: [{ source: fakeSource({ attention: () => [item("1")] }), envelope: ok({}) }],
  });
  assert.ok(
    decodeURIComponent(busy.match(/<link rel="icon"[^>]*href="([^"]+)"/)![1]).includes(
      'class="badge"',
    ),
  );
});

test("the status is a button with a hover breakdown beside it and a log dialog behind it", () => {
  const html = renderPage({ view, entries: [] });
  assert.ok(
    html.includes(
      '<button id="live-status" type="button" aria-haspopup="dialog" aria-controls="activity-log"></button>',
    ),
  );
  assert.ok(html.includes('<div id="activity-pop" role="status"></div>'));
  assert.match(
    html,
    /<dialog id="activity-log" aria-labelledby="activity-title">[\s\S]*<h2 id="activity-title">Activity <span id="activity-live"><\/span><\/h2>[\s\S]*<pre id="activity-lines"><\/pre>[\s\S]*<button id="activity-close" type="button">Close<\/button>[\s\S]*<\/dialog>/,
  );
  assert.ok(html.indexOf('id="activity-pop"') < html.indexOf("</header>")); // the breakdown sits with the controls
});
