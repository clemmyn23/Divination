import { expect, test } from "vitest";

import type { PostAnswer } from "../../../../state/api.tsx";
import { useModel } from "../../../../state/server.tsx";
import { model, status } from "../../../__test__/harness.tsx";
import { $, $$, DRAFT, drawPanel, queueItem } from "../../panels.harness.tsx";
import { ReviewDialog } from "../ReviewDialog.tsx";

const ITEM = queueItem(1, { reviewKey: "o/r#1@abc123" });
const KEY = ITEM.reviewKey;

const Dialog = ({ open = true, draft = DRAFT }: { open?: boolean; draft?: typeof DRAFT }) => (
  <>
    <ReviewDialog
      key={draft.fingerprint}
      item={ITEM}
      draft={draft}
      open={open}
      onClose={() => {}}
    />
    <Today />
  </>
);
/** Shows whether the page behind the dialog has been redrawn. */
function Today() {
  return <p id="today">{useModel().today}</p>;
}

const dialog = () => $<HTMLDialogElement>("dialog.review-dialog");
const picks = () => $$<HTMLInputElement>("input[data-pick]");
const boxes = () => $$<HTMLTextAreaElement>("textarea[data-text]");
const kinds = () => $$<HTMLInputElement>('input[type="radio"]');
const message = () => $<HTMLTextAreaElement>("textarea[data-message]");
const post = () => $<HTMLButtonElement>("button[data-review-post]");
const said = () => $(".review-status").textContent;
const kept = () =>
  JSON.parse(sessionStorage.getItem("divination-review") ?? "{}") as Record<string, any>;

/** Type into a box the way a person does, so React hears of it. */
function type(box: HTMLTextAreaElement, text: string) {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, text);
  box.dispatchEvent(new Event("input", { bubbles: true }));
}

async function opened(start: Parameters<typeof drawPanel>[1] = {}, props = {}) {
  const page = await drawPanel(<Dialog {...props} />, start);
  await expect.poll(() => dialog()?.open).toBe(true);
  await expect.poll(() => post().textContent).toBe("Post · Comment");
  return page;
}

test("the dialog is a modal that lists the summary and every note, each with a checkbox and its text to edit", async () => {
  await opened();
  expect(dialog().matches(":modal")).toBe(true);
  expect([
    dialog().dataset.review,
    dialog().dataset.draft,
    dialog().getAttribute("aria-label"),
  ]).toEqual([KEY, DRAFT.fingerprint, "Review of Change 1"]);
  expect($("dialog h2 a").getAttribute("href")).toBe("https://git.example.com/o/r/pull/1");
  expect($("dialog > p.meta").innerHTML).toBe(
    'o/r#1 · <strong class="who">ann</strong> · <span class="tag">Draft says: request changes</span> · 2 notes',
  );
  expect(picks().map((box) => [box.dataset.pick, box.checked])).toEqual([
    ["summary", false],
    ["0", false],
    ["1", false],
  ]);
  expect(boxes().map((box) => [box.value, box.rows, box.getAttribute("aria-label")])).toEqual([
    ["Adds an avatar menu.", 3, "Summary"],
    ["The handler is never removed.", 4, "Note on src/a.ts:3"],
    ["Rename `x`.", 4, "Note on src/b.ts:9-12"],
  ]);
  expect($$(".review-notes .where").map((el) => el.textContent)).toEqual([
    "Summary",
    "src/a.ts:3",
    "src/b.ts:9-12",
  ]);
});

test("a note's severity is a lozenge of its own with a Copy button beside it; the summary says where it goes", async () => {
  await opened();
  const [summary, blocker, nit] = $$(".review-notes .finding");
  expect([summary.dataset.severity, blocker.dataset.severity, nit.dataset.severity]).toEqual([
    undefined,
    "blocker",
    "nit",
  ]);
  expect(summary.querySelector(".note-head .hint")!.textContent).toBe(
    "goes in the overall comment",
  );
  expect(summary.querySelector("[data-copy-text]")).toBeNull();
  expect(
    [...blocker.querySelector(".note-head")!.children].map((el) => `${el.tagName}.${el.className}`),
  ).toEqual(["LABEL.pick", "SPAN.severity", "BUTTON."]);
  expect(blocker.querySelector(".severity")!.textContent).toBe("blocker");
  expect("copyText" in blocker.querySelector<HTMLElement>("button")!.dataset).toBe(true);
});

test("Comment is the kind selected whatever the draft says, and Post starts switched off", async () => {
  await opened();
  expect(kinds().map((radio) => [radio.value, radio.checked, radio.name])).toEqual([
    ["COMMENT", true, `event:${KEY}`],
    ["APPROVE", false, `event:${KEY}`],
    ["REQUEST_CHANGES", false, `event:${KEY}`],
  ]);
  expect($(".review-kind").getAttribute("role")).toBe("radiogroup");
  expect([post().disabled, message().value, message().placeholder]).toEqual([
    true,
    "",
    "Your message. It goes first.",
  ]);
  expect(said()).toBe("");
  expect($("button[data-review-close]").textContent).toBe("Close");
});

test("the browser is told not to refill the dialog's boxes itself: only the page's own record does", async () => {
  await opened();
  const inputs = [...dialog().querySelectorAll("input, textarea")];
  expect(inputs.length).toBe(3 + 3 + 3 + 1); // three ticks, three texts, three kinds, my message
  expect(inputs.every((input) => input.getAttribute("autocomplete") === "off")).toBe(true);
});

test("the Post button says what it will send as I tick, pick a kind and type", async () => {
  await opened();
  picks()[1].click();
  await expect
    .poll(() => [post().textContent, post().disabled])
    .toEqual(["Post 1 comment · Comment", false]);
  picks()[2].click();
  kinds()[2].click();
  await expect.poll(() => post().textContent).toBe("Post 2 comments · Request changes");
  picks()[1].click();
  picks()[2].click();
  await expect
    .poll(() => [post().textContent, post().disabled])
    .toEqual(["Post · Request changes", true]);
  type(message(), "Please look again.");
  await expect.poll(() => post().disabled).toBe(false);
  kinds()[1].click();
  type(message(), "");
  await expect.poll(() => [post().textContent, post().disabled]).toEqual(["Post · Approve", false]); // an approval may be bare
});

test("Post sends what is ticked, as it reads now, once; and says what came of it", async () => {
  const page = await opened();
  picks()[0].click();
  picks()[2].click();
  type(boxes()[2], "Rename `x` to `count`.");
  type(message(), "Thanks!");
  await expect.poll(() => post().textContent).toBe("Post 1 comment · Comment");
  page.api.set({ posted: { ok: true, posted: { comments: 1, inBody: 1 } } });
  post().click();
  post().click(); // a second press, before the first is answered
  await page.advance(0);
  await expect.poll(said).toBe("Posted: 1 comment on a line, 1 in the overall comment.");
  expect(page.api.calls).toEqual([
    {
      name: "postReview",
      args: [
        {
          key: KEY,
          draft: DRAFT.fingerprint,
          event: "COMMENT",
          message: "Thanks!",
          summary: "Adds an avatar menu.",
          notes: [{ index: 1, text: "Rename `x` to `count`." }],
        },
      ],
    },
  ]);
  // Posted: this dialog does not offer the same review again, and its ticks are no longer kept.
  expect(post().disabled).toBe(true);
  expect(kept()[KEY]).toBeUndefined();
});

test("a review's ticks stop being kept as it is sent, not when it is answered", async () => {
  const page = await opened();
  picks()[1].click();
  await expect.poll(() => kept()[KEY]?.picks[1].on).toBe(true);
  let answer: (said: PostAnswer) => void = () => {};
  page.api.postReview = () =>
    new Promise<PostAnswer>((resolve) => {
      answer = resolve;
    });
  post().click();
  await expect.poll(said).toBe("Posting…");
  expect(kept()[KEY]).toBeUndefined();
  expect(post().disabled).toBe(true);
  answer({ ok: true, posted: { comments: 1, inBody: 0 } });
  await expect.poll(said).toBe("Posted: 1 comment on a line.");
});

const refusals: [string, PostAnswer | "down", string][] = [
  [
    "a page whose token is out of date",
    { ok: false, code: 403, error: "missing or wrong token" },
    "Not posted: this page is out of date. Close the review and open it again; your ticks are kept.",
  ],
  [
    "a draft that has been rerun since",
    { ok: false, code: 409, error: "the draft has changed; open the review again" },
    "Not posted: the draft has changed; open the review again",
  ],
  [
    "GitHub's refusal",
    { ok: false, code: 502, error: "GitHub answered 422" },
    "Not posted: GitHub answered 422",
  ],
  [
    "no answer at all",
    "down",
    "The server did not answer, so the review may or may not have been posted. Check the PR before pressing Post again.",
  ],
];

for (const [what, answer, words] of refusals) {
  test(`${what} says so in the dialog, keeps my ticks, and leaves Post ready for another try`, async () => {
    const page = await opened();
    picks()[1].click();
    await expect.poll(() => post().disabled).toBe(false);
    if (answer === "down") {
      page.api.postReview = () => Promise.reject(new TypeError("Failed to fetch"));
    } else {
      page.api.set({ posted: answer });
    }
    post().click();
    await page.advance(0);
    await expect.poll(said).toBe(words);
    expect(kept()[KEY].picks[1].on).toBe(true);
    expect(picks()[1].checked).toBe(true);
    if (answer !== "down") {
      await expect.poll(() => post().disabled).toBe(false);
    }
  });
}

test("with the server down a review opens and can be read and ticked, and Post is off", async () => {
  await drawPanel(<Dialog />, { status: "down" });
  await expect.poll(() => dialog()?.open).toBe(true);
  picks()[1].click();
  await expect.poll(() => post().textContent).toBe("Post 1 comment · Comment");
  expect(post().disabled).toBe(true);
});

test("what I tick and type is kept in this tab, and put back when the page loads again", async () => {
  const first = await opened();
  picks()[1].click();
  kinds()[1].click();
  type(boxes()[1], "Edited note.");
  type(message(), "My words.");
  await expect.poll(() => kept()[KEY]?.message).toBe("My words.");
  expect(kept()[KEY]).toEqual({
    draft: DRAFT.fingerprint,
    picks: [
      { pick: "summary", on: false, text: "Adds an avatar menu." },
      { pick: "0", on: true, text: "Edited note." },
      { pick: "1", on: false, text: "Rename `x`." },
    ],
    event: "APPROVE",
    message: "My words.",
  });
  await first.screen.unmount();

  // A reload: the dialog is drawn afresh, and takes back what was kept.
  await drawPanel(<Dialog />);
  await expect.poll(() => picks()[1]?.checked).toBe(true);
  expect([boxes()[1].value, message().value, kinds()[1].checked]).toEqual([
    "Edited note.",
    "My words.",
    true,
  ]);
  await expect.poll(() => post().textContent).toBe("Post 1 comment · Approve");
});

test("a rerun draft opens clean: what was kept for the old draft is not put on the new one", async () => {
  const first = await opened();
  picks()[1].click();
  await expect.poll(() => kept()[KEY]?.picks[1].on).toBe(true);
  await first.screen.unmount();

  const rerun = { ...DRAFT, fingerprint: "fedcba9876543210", summary: "A different summary." };
  await drawPanel(<Dialog draft={rerun} />);
  await expect.poll(() => boxes()[0]?.value).toBe("A different summary.");
  expect(picks().map((box) => box.checked)).toEqual([false, false, false]);
});

test("a review that was posted says when, under its dialog, and is drawn clean on the next load", async () => {
  const page = await opened({}, { draft: { ...DRAFT, posted: "Posted 10:42" } });
  expect(said()).toBe("Posted 10:42");
  picks()[1].click();
  await expect.poll(() => post().disabled).toBe(false);
  post().click();
  await page.advance(0);
  await expect.poll(said).toBe("Posted.");
  await page.screen.unmount();

  await drawPanel(<Dialog draft={{ ...DRAFT, posted: "Posted 10:45" }} />);
  await expect.poll(() => said()).toBe("Posted 10:45");
  expect(picks().map((box) => box.checked)).toEqual([false, false, false]); // not offered again with its ticks
});

test("an open review is not pulled out from under me: the page behind it waits, and catches up when it closes", async () => {
  const page = await drawPanel(<Dialog />, { view: model({ today: "before" }) });
  await expect.poll(() => dialog()?.open).toBe(true);
  page.api.set({ status: status({ changedAt: 2, startedAt: 2 }), view: model({ today: "after" }) });
  await page.advance(3000);
  expect($("#today").textContent).toBe("before");
  expect(page.reloads()).toBe(0);

  await page.rerender(<Dialog open={false} />);
  await page.advance(0);
  await expect.poll(() => page.reloads()).toBe(1);
});

test("a closed review holds nothing back", async () => {
  const page = await drawPanel(<Dialog open={false} />, { view: model({ today: "before" }) });
  await expect.poll(() => $("#today")?.textContent).toBe("before");
  page.api.set({ status: status({ changedAt: 2 }), view: model({ today: "after" }) });
  await page.advance(3000);
  await expect.poll(() => $("#today").textContent).toBe("after");
});

test("a note's Copy button copies the note as it reads now, edits and all", async () => {
  const copied: string[] = [];
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: async (text: string) => void copied.push(text) },
  });
  await opened();
  type(boxes()[1], "Edited before copying.");
  await expect.poll(() => boxes()[1].value).toBe("Edited before copying.");
  $$<HTMLButtonElement>("button[data-copy-text]")[0].click();
  await expect.poll(() => copied).toEqual(["Edited before copying."]);
});

test("a note's text cannot close its box or carry markup into the page", async () => {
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
  await drawPanel(<Dialog draft={nasty} />);
  await expect.poll(() => boxes().length).toBe(2);
  expect(boxes().map((box) => box.value)).toEqual([
    'a & b "q"',
    "</textarea><script>alert(1)</script>",
  ]);
  expect(dialog().querySelector("script, b")).toBeNull();
  expect($$(".review-notes .where")[1].textContent).toBe('x"><b>.ts:1');
});
