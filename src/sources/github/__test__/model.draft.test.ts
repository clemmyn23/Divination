import assert from "node:assert/strict";
import { test } from "node:test";

import { NOW, view } from "../../../../test/helpers.ts";
import { githubModel } from "../model.ts";
import type { QueueBody } from "../model.ts";
import { postedKey } from "../review/post.ts";
import { DATA, DRAFT } from "./model.harness.ts";

/** The first PR of the queue, with this draft in the cache for its head commit. */
const first = (draft: unknown = DRAFT, done: Record<string, number> = {}, key = "o/r#1@aaa111") =>
  (
    githubModel(DATA, { ...view, done, enrich: { "pr-review": { [key]: draft } } })[0]
      .body as unknown as QueueBody
  ).groups[0].items[0];

test("a PR that needs me and has a drafted review carries the draft; the others do not", () => {
  const body = githubModel(DATA, {
    ...view,
    enrich: { "pr-review": { "o/r#1@aaa111": DRAFT, "o/r#3@sha3": DRAFT } },
  })[0].body as unknown as QueueBody;
  const drafts = body.groups.flatMap((g) => g.items).map((i) => i.draft !== undefined);
  assert.deepEqual(drafts, [true, false, false, false]); // #3 is waiting on its author
  assert.equal(first(undefined, {}, "o/r#9@zzz").draft, undefined);
});

test("the draft holds its verdict in plain words, its summary and every note", () => {
  const { fingerprint, ...draft } = first().draft!;
  assert.deepEqual(draft, {
    verdict: "request changes",
    summary: "Adds an avatar menu.",
    findings: [
      {
        file: "src/a.ts",
        line: "3",
        severity: "blocker",
        comment: "The handler is never removed.",
      },
      { file: "src/b.ts", line: "9-12", severity: "nit", comment: "Rename `x`." },
    ],
    posted: "",
  });
  assert.match(fingerprint, /^[0-9a-f]{16}$/);
});

test("a line given as a number is carried as text", () => {
  const draft = { ...DRAFT, findings: [{ file: "a.ts", line: 3, severity: "nit", comment: "x" }] };
  assert.equal(first(draft).draft!.findings[0].line, "3");
});

test("a review for an older head commit is not shown", () => {
  const stale = { verdict: "comment", summary: "Old.", findings: [] };
  assert.equal(first(stale, {}, "o/r#1@old000").draft, undefined);
});

test("a draft that is not a review is left out, and the PR offers a first draft", () => {
  for (const junk of [{ verdict: 1 }, "text", null, { verdict: "comment", summary: "s" }]) {
    assert.equal(first(junk).draft, undefined, JSON.stringify(junk));
  }
});

test("the draft carries a fingerprint, so a rerun's draft is a different one", () => {
  const print = (draft?: unknown) => first(draft).draft!.fingerprint;
  assert.equal(print(), print());
  assert.notEqual(print(), print({ ...DRAFT, summary: "Changed." }));
});

test("a posted review says when it was posted", () => {
  assert.match(
    first(DRAFT, { [postedKey("o/r#1@aaa111")]: NOW }).draft!.posted,
    /^Posted \d\d:\d\d$/,
  );
  assert.equal(first().draft!.posted, "");
  // A post at another commit is not this draft's.
  assert.equal(first(DRAFT, { [postedKey("o/r#1@old000")]: NOW }).draft!.posted, "");
});

test("a review posted on an earlier day says which day, so it does not read as today's", () => {
  const posted = first(DRAFT, { [postedKey("o/r#1@aaa111")]: NOW - 86_400_000 }).draft!.posted;
  assert.match(posted, /^Posted (Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} [A-Z][a-z]{2} \d\d:\d\d$/);
});

test("a note's text is carried as it is: drawing it safely is the page's job", () => {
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
  const draft = first(nasty).draft!;
  assert.equal(draft.summary, 'a & b "q"');
  assert.deepEqual(draft.findings[0], nasty.findings[0]);
});
