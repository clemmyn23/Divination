import assert from "node:assert/strict";
import { test } from "node:test";

import { NOW, view } from "../../../../test/helpers.ts";
import { githubPanels } from "../panel.ts";
import { postedKey } from "../review/post.ts";
import { DATA, DRAFT, drafted } from "./panel.harness.ts";

test("a drafted review has a button that opens it in a dialog, between the folded draft and the rerun button", () => {
  const html = drafted();
  const open = '<button type="button" data-review-open="o/r#1@aaa111">Open review</button>';
  assert.ok(
    html.includes(`</details>\n${open}\n<dialog class="review-dialog" data-review="o/r#1@aaa111"`),
  );
  assert.ok(html.indexOf("</dialog>") < html.indexOf("Rerun review"));
  assert.match(
    html,
    /<dialog class="review-dialog" data-review="o\/r#1@aaa111" data-draft="[0-9a-f]{16}"/,
  );
  // A PR with no draft has neither.
  assert.ok(!githubPanels(DATA, view)[0].html.includes("review-dialog"));
  assert.ok(!githubPanels(DATA, view)[0].html.includes("data-review-open"));
});

test("the dialog lists the summary and every note, each with a checkbox and its text to edit", () => {
  const html = drafted();
  assert.equal(
    (html.match(/<input type="checkbox" autocomplete="off" data-pick=/g) ?? []).length,
    3,
  );
  assert.ok(html.includes('<input type="checkbox" autocomplete="off" data-pick="summary">'));
  assert.ok(html.includes('<input type="checkbox" autocomplete="off" data-pick="0">'));
  assert.ok(html.includes('<input type="checkbox" autocomplete="off" data-pick="1">'));
  assert.match(html, /<textarea data-text[^>]*>Adds an avatar menu\.<\/textarea>/);
  assert.match(html, /<textarea data-text[^>]*>The handler is never removed\.<\/textarea>/);
  assert.match(html, /<textarea data-text[^>]*>Rename `x`\.<\/textarea>/);
  assert.ok(html.includes("src/a.ts:3 · blocker"));
  assert.ok(html.includes("src/b.ts:9-12 · nit"));
  assert.equal((html.match(/data-copy-text/g) ?? []).length, 2); // one per note; the summary has none
});

test("in the dialog a note's severity is a lozenge of its own, so a blocker stands out from a nit", () => {
  const html = drafted();
  const dialog = html.slice(html.indexOf("<dialog"), html.indexOf("</dialog>"));
  assert.ok(dialog.includes('<div class="finding" data-severity="blocker">'));
  assert.ok(
    dialog.includes(
      '<span class="where">src/a.ts:3</span></label> <span class="severity">blocker</span>',
    ),
  );
  assert.ok(dialog.includes('<div class="finding" data-severity="nit">'));
  assert.ok(
    dialog.includes(
      '<span class="where">src/b.ts:9-12</span></label> <span class="severity">nit</span>',
    ),
  );
  // The summary has no severity: it says where it goes instead.
  assert.ok(
    dialog.includes(
      '<div class="finding">\n<div class="note-head"><label class="pick"><input type="checkbox" autocomplete="off" data-pick="summary"> <span class="where">Summary</span></label> <span class="hint">goes in the overall comment</span></div>',
    ),
  );
  // Each note's Copy button sits in its heading row, beside what it copies.
  assert.equal(
    (
      dialog.match(
        /<span class="severity">[a-z-]+<\/span>\n<button type="button" data-copy-text>Copy<\/button><\/div>/g,
      ) ?? []
    ).length,
    2,
  );
});

test("nothing is ticked to start, and Comment is the kind selected whatever the draft says", () => {
  const html = drafted();
  assert.ok(html.includes("Draft says: request changes"));
  assert.ok(
    html.includes(
      '<p class="meta">o/r#1 · <strong class="who">ann</strong> · <span class="tag">Draft says: request changes</span>',
    ),
  ); // the author stands out here too
  assert.equal((html.match(/ checked/g) ?? []).length, 1);
  assert.ok(
    html.includes(
      '<input type="radio" autocomplete="off" name="event:o/r#1@aaa111" value="COMMENT" checked>',
    ),
  );
  assert.ok(
    html.includes(
      '<input type="radio" autocomplete="off" name="event:o/r#1@aaa111" value="APPROVE">',
    ),
  );
  assert.ok(
    html.includes(
      '<input type="radio" autocomplete="off" name="event:o/r#1@aaa111" value="REQUEST_CHANGES">',
    ),
  );
});

test("beside the Post button is a box for my own message, and Post starts switched off", () => {
  const html = drafted();
  assert.match(html, /<textarea data-message[^>]*><\/textarea>/);
  assert.ok(html.includes('<button type="button" data-review-post disabled>Post</button>'));
  assert.ok(html.includes('<button type="button" data-review-close>Close</button>'));
  assert.ok(html.includes('<p class="review-status" role="status"></p>'));
});

test("a review posted on an earlier day says which day, so it does not read as today's", () => {
  const html = drafted(DRAFT, { [postedKey("o/r#1@aaa111")]: NOW - 86_400_000 });
  const day = "(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \\d{1,2} [A-Z][a-z]{2}";
  assert.match(html, new RegExp(`<p class="fix-note">Posted ${day} \\d\\d:\\d\\d</p>`));
  assert.match(
    html,
    new RegExp(`<p class="review-status" role="status">Posted ${day} \\d\\d:\\d\\d</p>`),
  );
});

test("a note's text cannot close its box or carry markup into the page", () => {
  const nasty = {
    ...DRAFT,
    summary: 'a & b "q"',
    findings: [
      {
        file: 'x"><b>.ts',
        line: "1",
        severity: "nit",
        comment: "</textarea><script>alert(1)</script>",
      },
    ],
  };
  const html = drafted(nasty);
  assert.ok(!html.includes("</textarea><script>"));
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;/textarea&gt;&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(html.includes("a &amp; b &quot;q&quot;"));
  assert.ok(!html.includes('x"><b>'));
});

test("the dialog carries a fingerprint of its draft, so a rerun's dialog is a different one", () => {
  const print = (html: string) => /data-draft="([0-9a-f]{16})"/.exec(html)![1];
  assert.equal(print(drafted()), print(drafted()));
  assert.notEqual(print(drafted()), print(drafted({ ...DRAFT, summary: "Changed." })));
});

test("a posted review says when it was posted, under the draft and in its dialog", () => {
  const html = drafted(DRAFT, { [postedKey("o/r#1@aaa111")]: NOW });
  assert.match(html, /Rerun review<\/button>\n<p class="fix-note">Posted \d\d:\d\d<\/p>/);
  assert.match(html, /<p class="review-status" role="status">Posted \d\d:\d\d<\/p>/);
  assert.ok(!drafted().includes("Posted"));
  // A post at another commit is not this draft's.
  assert.ok(!drafted(DRAFT, { [postedKey("o/r#1@old000")]: NOW }).includes("Posted"));
});

test("the browser is told not to refill the dialog's boxes itself: only the page's own record does", () => {
  const html = drafted();
  const inputs = html.match(/<(?:input|textarea) [^>]*>/g) ?? [];
  assert.equal(inputs.length, 3 + 3 + 3 + 1); // three ticks, three texts, three kinds, my message
  for (const input of inputs) {
    assert.ok(input.includes('autocomplete="off"'), input);
  }
});
