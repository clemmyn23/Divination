import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";

import { NOW, captureLog, contextWith, fakeSource } from "../../../../test/helpers.ts";
import { collectSource } from "../../../core/pipeline/collect.ts";
import { buildView } from "../../../core/pipeline/view.ts";
import { renderCommand } from "../render.ts";

const source = fakeSource({
  collect: async () => ({ n: 1 }),
  panels: (data: { n: number }) => [
    { id: "p", title: "P", tint: "mint", html: `<p>n is ${data.n}</p>` },
  ],
});

test("render writes the page from the saved envelopes and prints its path", async () => {
  const ctx = contextWith({ sources: ["fake"] });
  await collectSource(source, ctx);

  const out = captureLog();
  try {
    assert.equal(await renderCommand(() => ctx, [source]).run([]), 0);
  } finally {
    out.restore();
  }
  assert.deepEqual(out.lines, [ctx.paths.site]);
  assert.ok(readFileSync(ctx.paths.site, "utf8").includes("<p>n is 1</p>"));
  assert.deepEqual(readdirSync(dirname(ctx.paths.site)), ["index.html"]); // no temp file left
});

test("render works before anything was collected", async () => {
  const ctx = contextWith({ sources: ["fake"] });
  const out = captureLog();
  try {
    assert.equal(await renderCommand(() => ctx, [source]).run([]), 0);
  } finally {
    out.restore();
  }
  assert.ok(existsSync(ctx.paths.site));
  assert.ok(readFileSync(ctx.paths.site, "utf8").includes("No data yet"));
});

test("render --fixtures draws the sample page beside the real one without touching it", async () => {
  const ctx = contextWith({ sources: ["fake"] });
  const out = captureLog();
  try {
    assert.equal(await renderCommand(() => ctx, [source]).run(["--fixtures"]), 0);
  } finally {
    out.restore();
  }
  const fixturePath = join(dirname(ctx.paths.site), "fixture.html");
  assert.deepEqual(out.lines, [fixturePath]);
  assert.equal(existsSync(ctx.paths.site), false);

  const html = readFileSync(fixturePath, "utf8");
  const ids = [...html.matchAll(/<section id="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids, ["today", "prs", "slack", "alerts"]);
  assert.match(html, /id="needs-you" data-count="[1-9]/);
  assert.ok(html.includes('data-stale="true"')); // one sample source is deliberately old
});

test("the view carries the clock and config, with nothing enriched yet", () => {
  const ctx = contextWith({ staleAfterMinutes: 5 });
  const view = buildView(ctx, [source]);
  assert.equal(view.now, NOW);
  assert.equal(view.config.staleAfterMinutes, 5);
  assert.deepEqual(view.enrich, {});
});
