import assert from "node:assert/strict";
import { test } from "node:test";

import { NOW, fakeSource, ok, view } from "../../../test/helpers.ts";
import { renderPage } from "../page.ts";
import { panel } from "./page.harness.ts";

test("the needs-you list is its own short panel, not part of the header", () => {
  const src = fakeSource({
    attention: () => [
      {
        key: "1",
        title: "Reply to Ana",
        reason: "waiting on your reply",
        url: "https://x.example/1",
      },
    ],
    panels: () => [panel()],
  });
  const html = renderPage({ view, entries: [{ source: src, envelope: ok({}) }] });
  const header = html.match(/<header>[\s\S]*?<\/header>/)![0];
  assert.ok(!header.includes("Reply to Ana"));
  assert.ok(header.includes("<strong>1</strong>"));
  const aside = html.match(
    /<aside id="attention" class="panel tint-accent" data-size="short">[\s\S]*?<\/aside>/,
  )![0];
  assert.ok(
    aside.includes(
      '<a href="https://x.example/1" target="_blank" rel="noopener noreferrer">Reply to Ana</a>',
    ),
  );
  assert.ok(html.indexOf('<aside id="attention"') < html.indexOf("<section"));
});

test("needs-you items older than the limit are folded away and not counted", () => {
  const DAY = 86_400_000;
  const src = fakeSource({
    attention: () => [
      { key: "1", title: "Fresh one", reason: "r", at: NOW - 2 * DAY },
      { key: "2", title: "Old one", reason: "r", at: NOW - 46 * DAY },
      { key: "3", title: "Ancient one", reason: "r", at: NOW - 300 * DAY },
      { key: "4", title: "Undated one", reason: "r" },
    ],
  });
  const html = renderPage({ view, entries: [{ source: src, envelope: ok({}) }] });

  // Only what is shown counts: in the header, on the mascot and on the panel.
  assert.ok(html.includes('id="needs-you" data-count="2"'));
  assert.ok(html.includes('class="mascot mascot-awake"'));
  const aside = html.match(/<aside id="attention"[\s\S]*?<\/aside>/)![0];
  assert.ok(aside.includes('<p class="updated">2</p>'));

  const [shown, folded] = aside.split('<details class="stale">');
  assert.ok(shown.includes("Fresh one") && shown.includes("Undated one"));
  assert.ok(!shown.includes("Old one") && !shown.includes("Ancient one"));
  assert.ok(folded.includes("<summary>Expand for stale tasks · 2</summary>"));
  assert.ok(folded.includes("Old one") && folded.includes("Ancient one"));
});

test("when everything waiting is stale the panel stays calm but still offers the accordion", () => {
  const src = fakeSource({
    attention: () => [{ key: "1", title: "Old one", reason: "r", at: NOW - 90 * 86_400_000 }],
  });
  const html = renderPage({ view, entries: [{ source: src, envelope: ok({}) }] });
  assert.ok(html.includes('id="needs-you" data-count="0"'));
  const aside = html.match(/<aside id="attention"[\s\S]*?<\/aside>/)![0];
  assert.ok(aside.includes("Nothing needs you"));
  assert.ok(aside.includes("<summary>Expand for stale tasks · 1</summary>"));
});

test("with nothing to do the needs-you panel says so", () => {
  const html = renderPage({ view, entries: [] });
  const aside = html.match(/<aside id="attention"[\s\S]*?<\/aside>/)![0];
  assert.ok(aside.includes("Nothing needs you"));
  assert.ok(!aside.includes("<ol"));
});

test("a needs-you item that is marked done is neither listed nor counted; the rest carry a tick", () => {
  const source = fakeSource({
    attention: () => [
      { key: "1", title: "First", reason: "because", doneKey: "k:1" },
      { key: "2", title: "Second", reason: "because", doneKey: "k:2" },
      { key: "3", title: "Third", reason: "because" }, // cannot be ticked
    ],
  });
  const html = renderPage({
    view: { ...view, done: { "k:1": NOW } },
    entries: [{ source, envelope: ok({}) }],
  });
  assert.ok(html.includes('id="needs-you" data-count="2"'));
  assert.ok(!html.includes("First"));
  assert.ok(
    html.includes(
      '<li>Second <span class="reason">because</span><button type="button" class="tick" data-done="k:2" data-state="open"',
    ),
  );
  assert.ok(html.includes('<li>Third <span class="reason">because</span></li>'));
});

test("a needs-you item can say why in parts: a name in bold, plain words and lozenges, in the order given, all escaped", () => {
  const source = fakeSource({
    attention: () => [
      {
        key: "1",
        title: "A change",
        reason: "plain words that are not drawn when there are parts",
        parts: [
          { who: "ann<b>" },
          { tag: "raised by <crew>", kind: "crew" },
          { tag: "rotation" },
          "large change & more",
        ],
      },
    ],
  });
  const html = renderPage({ view, entries: [{ source, envelope: ok({}) }] });
  assert.ok(
    html.includes(
      '<li>A change <span class="reason"><strong class="who">ann&lt;b&gt;</strong> <span class="tag crew">raised by &lt;crew&gt;</span> <span class="tag">rotation</span> large change &amp; more</span></li>',
    ),
  );
});
