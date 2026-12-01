import { expect, test } from "vitest";
import { render } from "vitest-browser-react";

import type { QueueBody } from "../../../../sources/github/model.ts";
import { $, $$, DRAFT, drawPanel, queueItem, texts } from "../../panels.harness.tsx";
import { CiMark, SizeMark } from "../Marks.tsx";
import { QueuePanel } from "../QueuePanel.tsx";

const queue = (over: Partial<QueueBody> = {}): QueueBody => ({
  groups: [],
  stale: [],
  done: [],
  ...over,
});
const needsYou = (items = [queueItem(1)]): QueueBody =>
  queue({ groups: [{ id: "needs-you", title: "Needs you", items }] });

test("the CI mark is coloured by its state, and the size has thousands separators", async () => {
  await render(
    <p id="marks">
      <CiMark ci="pass" />
      <CiMark ci="fail" />
      <CiMark ci="pending" />
      <CiMark ci="none" />
      <SizeMark additions={1234} deletions={56} />
    </p>,
  );
  await expect
    .poll(() => $("#marks")?.innerHTML)
    .toBe(
      '<span class="ci-pass">CI ✓</span><span class="ci-fail">CI ✗</span>' +
        '<span class="ci-pending">CI …</span><span class="ci-none">no CI</span>' +
        '<span class="adds">+1,234</span> <span class="dels">−56</span>',
    );
});

test("each group is a section I can fold shut, its heading carrying how many it holds", async () => {
  await drawPanel(
    <QueuePanel
      body={queue({
        groups: [
          { id: "needs-you", title: "Needs you", items: [queueItem(1), queueItem(2)] },
          {
            id: "waiting",
            title: "Waiting on authors",
            items: [queueItem(3, { needsYou: false })],
          },
        ],
      })}
    />,
  );
  await expect.poll(() => texts("h3.group")).toEqual(["Needs you · 2", "Waiting on authors · 1"]);
  expect($$("details.fold").map((d) => d.dataset.fold)).toEqual(["needs-you", "waiting"]);
});

test("each PR is a title and one meta line", async () => {
  await drawPanel(<QueuePanel body={needsYou([queueItem(1, { byCrew: true })])} />);
  await expect
    .poll(() => $("li.item a")?.outerHTML)
    .toBe(
      '<a href="https://git.example.com/o/r/pull/1" target="_blank" rel="noopener noreferrer">Change 1</a>',
    );
  expect($("li.item p.meta").innerHTML).toBe(
    'o/r#1 · <strong class="who">ann</strong> · <span class="adds">+1,200</span> <span class="dels">−34</span> · ' +
      '<span class="ci-pass">CI ✓</span> · <span class="tag">rotation</span> · ' +
      '<span class="tag crew">raised by crew member</span> · touches billing',
  );
});

test("a meta line with nothing more to say ends at its lozenge", async () => {
  await drawPanel(<QueuePanel body={needsYou([queueItem(1, { why: "", ci: "fail" })])} />);
  await expect
    .poll(() => $("li.item p.meta")?.textContent)
    .toBe("o/r#1 · ann · +1,200 −34 · CI ✗ · rotation");
});

test("only a PR that needs me is marked and offers a first draft", async () => {
  await drawPanel(
    <QueuePanel
      body={queue({
        groups: [
          { id: "needs-you", title: "Needs you", items: [queueItem(1)] },
          {
            id: "waiting",
            title: "Waiting on authors",
            items: [queueItem(3, { needsYou: false })],
          },
        ],
      })}
    />,
  );
  await expect
    .poll(() => $$("li.item").map((li) => li.className))
    .toEqual(["item pr needs-you", "item pr"]);
  const drafts = $$("button[data-enrich]");
  expect(drafts.map((b) => [b.dataset.enrich, b.dataset.key, b.textContent])).toEqual([
    ["pr-review", "o/r#1@sha1", "Draft review"],
  ]);
  expect($$("button.tick").length).toBe(2);
});

test("a drafted review is folded, then a button that opens it, then a rerun button, in that order", async () => {
  await drawPanel(<QueuePanel body={needsYou([queueItem(1, { draft: DRAFT })])} />);
  await expect
    .poll(() => $("details.review summary")?.textContent)
    .toBe("Draft: request changes · 2 notes");
  expect([...$("li.item").children].map((el) => `${el.tagName}.${el.className}`)).toEqual([
    "A.",
    "P.meta",
    "DETAILS.review",
    "BUTTON.",
    "DIALOG.review-dialog",
    "BUTTON.",
    "BUTTON.tick",
  ]);
  expect($("details.review > p").textContent).toBe("Adds an avatar menu.");
  expect(texts("details.review .finding .where")).toEqual([
    "src/a.ts:3 · blocker",
    "src/b.ts:9-12 · nit",
  ]);
  expect(texts("details.review .finding pre")).toEqual([
    "The handler is never removed.",
    "Rename `x`.",
  ]);
  expect(texts("details.review .finding button")).toEqual(["Copy comment", "Copy comment"]);
  const rerun = $$("li.item > button[data-enrich]");
  expect(rerun.map((b) => [b.textContent, "again" in b.dataset])).toEqual([["Rerun review", true]]);
  expect($("li.item .fix-note")).toBeNull();
});

test("a draft with one note says so in the singular, and a posted one says when", async () => {
  const one = { ...DRAFT, findings: DRAFT.findings.slice(0, 1), posted: "Posted 10:42" };
  await drawPanel(<QueuePanel body={needsYou([queueItem(1, { draft: one })])} />);
  await expect
    .poll(() => $("details.review summary")?.textContent)
    .toBe("Draft: request changes · 1 note");
  expect($("li.item > p.fix-note").textContent).toBe("Posted 10:42");
});

test("Open review asks for that review's dialog, and the dialog is open when the page says it is", async () => {
  const item = queueItem(1, { draft: DRAFT });
  const closed = await drawPanel(<QueuePanel body={needsYou([item])} />);
  await expect.poll(() => $("button[data-review-open]")).not.toBeNull();
  expect($<HTMLDialogElement>("dialog.review-dialog").open).toBe(false);
  $("button[data-review-open]").click();
  expect(closed.opened).toEqual([{ review: "o/r#1@sha1" }]);
  await closed.screen.unmount();

  await drawPanel(<QueuePanel body={needsYou([item])} />, {}, { review: "o/r#1@sha1" });
  await expect.poll(() => $<HTMLDialogElement>("dialog.review-dialog")?.open).toBe(true);
});

test("old PRs and ticked-off PRs fold into their own accordions at the end, still drawn in full", async () => {
  await drawPanel(
    <QueuePanel
      body={queue({
        groups: [{ id: "needs-you", title: "Needs you", items: [queueItem(1)] }],
        stale: [queueItem(5), queueItem(6, { needsYou: false })],
        done: [queueItem(7, { done: true })],
      })}
    />,
  );
  await expect
    .poll(() => texts("#body > details > summary"))
    .toEqual(["Needs you · 1", "Expand for stale tasks · 2", "Done · 1"]);
  // A stale PR that needs me can still be drafted from inside the accordion.
  expect($("details.stale:not(.done) button[data-enrich]").dataset.key).toBe("o/r#5@sha5");
  expect($("details.stale.done button.tick").dataset.state).toBe("done");
});

test("a queue with only stale PRs shows just the accordion, and an empty queue says so", async () => {
  const stale = await drawPanel(<QueuePanel body={queue({ stale: [queueItem(5)] })} />);
  await expect
    .poll(() => [...($("#body")?.children ?? [])].map((el) => el.className))
    .toEqual(["stale"]);
  await stale.screen.unmount();
  await drawPanel(<QueuePanel body={queue()} />);
  await expect.poll(() => $("#body")?.innerHTML).toBe('<p class="quiet">No reviews waiting.</p>');
});

test("text from GitHub and from the model is drawn as text, and an unsafe address is not a link", async () => {
  const evil = queueItem(1, {
    title: "<img src=x onerror=alert(1)>",
    author: '"><b>',
    url: "javascript:alert(1)",
    draft: {
      ...DRAFT,
      summary: "<script>1</script>",
      findings: [
        { file: "<f>", line: "1", severity: "nit", comment: '"><script>alert(2)</script>' },
      ],
    },
  });
  await drawPanel(<QueuePanel body={needsYou([evil])} />);
  await expect.poll(() => $("li.item")).not.toBeNull();
  expect($("li.item").querySelector("img, script, b, a")).toBeNull();
  expect($("li.item").firstChild!.textContent).toBe("<img src=x onerror=alert(1)>");
  expect($("li.item .who").textContent).toBe('"><b>');
  expect($("details.review > p").textContent).toBe("<script>1</script>");
  expect($("details.review pre").textContent).toBe('"><script>alert(2)</script>');
});

test("a big PR's Draft review and Rerun review both ask before Claude is asked", async () => {
  const ask =
    "This PR changes 3,001 lines. A review of more than 3,000 takes Claude longer and costs more.";
  await drawPanel(
    <QueuePanel
      body={needsYou([
        queueItem(1, { confirmReview: ask }),
        queueItem(2, { confirmReview: ask, draft: DRAFT }),
        queueItem(3),
      ])}
    />,
  );
  await expect.poll(() => $$("li.item").length).toBe(3);
  expect($$("dialog.confirm").map((d) => d.querySelector("h2")?.textContent)).toEqual([
    "Draft review?",
    "Rerun review?",
  ]);
  expect(texts("dialog.confirm p.meta")).toEqual([ask, ask]);
});
