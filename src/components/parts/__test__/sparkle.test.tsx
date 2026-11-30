import { expect, test } from "vitest";

import { renderPage, status } from "../../__test__/harness.tsx";
import { CopyButton } from "../CopyButton.tsx";
import { SparkleButton } from "../SparkleButton.tsx";

const buttons = () => [...document.querySelectorAll<HTMLButtonElement>("button")];
const texts = () => buttons().map((b) => [b.textContent, b.disabled]);
const JOB = { name: "enrich:pr-review:o/r#1@aaa111", startedAt: 5 };

const Two = () => (
  <>
    <SparkleButton enricher="pr-review" itemKey="o/r#1@aaa111" label="Draft review" />
    <SparkleButton enricher="slack-summary" itemKey="all" label="Summarise threads" />
  </>
);

test("a sparkle button says what it asks for and carries what the styles select on", async () => {
  await renderPage(
    <>
      <SparkleButton enricher="pr-review" itemKey="o/r#1@aaa111" label="Draft review" />
      <SparkleButton enricher="pr-review" itemKey="o/r#1@aaa111" label="Rerun review" again />
    </>,
  );
  await expect
    .poll(() => buttons().map((b) => b.outerHTML))
    .toEqual([
      '<button type="button" data-enrich="pr-review" data-key="o/r#1@aaa111">Draft review</button>',
      '<button type="button" data-enrich="pr-review" data-key="o/r#1@aaa111" data-again="">Rerun review</button>',
    ]);
});

test("pressing it asks Claude once, says so, and switches the other sparkle buttons off", async () => {
  const page = await renderPage(<Two />);
  await expect.poll(texts).toEqual([
    ["Draft review", false],
    ["Summarise threads", false],
  ]);
  buttons()[0].click();
  await expect.poll(texts).toEqual([
    ["Asking Claude…", true],
    ["Summarise threads", true],
  ]);
  await page.advance(0);
  expect(page.api.calls).toEqual([{ name: "enrich", args: ["pr-review", "o/r#1@aaa111", false] }]);
});

test("a rerun button asks again for an item that already has an answer", async () => {
  const page = await renderPage(
    <SparkleButton enricher="pr-review" itemKey="o/r#1@aaa111" label="Rerun review" again />,
  );
  await expect.poll(() => buttons()[0]?.disabled).toBe(false);
  buttons()[0].click();
  await page.advance(0);
  expect(page.api.calls[0].args).toEqual(["pr-review", "o/r#1@aaa111", true]);
});

test("while Claude works for a button, that button stops the call and every other one waits", async () => {
  const page = await renderPage(<Two />, { status: status({ job: JOB }) });
  await expect.poll(texts).toEqual([
    ["Stop", false],
    ["Summarise threads", true],
  ]);
  expect("stop" in buttons()[0].dataset).toBe(true);

  buttons()[0].click();
  await expect.poll(texts).toEqual([
    ["Stopping…", true],
    ["Summarise threads", true],
  ]);
  await page.advance(0);
  expect(page.api.calls).toEqual([{ name: "stopEnrich", args: [] }]);

  // The call ends: the button is itself again.
  page.api.set({ status: status({ lastJob: { name: JOB.name, ok: true, finishedAt: 9 } }) });
  await page.advance(1000);
  await expect.poll(texts).toEqual([
    ["Draft review", false],
    ["Summarise threads", false],
  ]);
  expect("stop" in buttons()[0].dataset).toBe(false);
});

test("a stop the server will not take gives the Stop button back", async () => {
  const page = await renderPage(<Two />, { status: status({ job: JOB }) });
  await expect.poll(() => buttons()[0]?.textContent).toBe("Stop");
  page.api.set({ answer: { ok: false, code: 409, error: "nothing to stop" } });
  buttons()[0].click();
  await page.advance(0);
  await expect.poll(texts).toEqual([
    ["Stop", false],
    ["Summarise threads", true],
  ]);
});

test("a later run for the same item starts with a working Stop button", async () => {
  const page = await renderPage(<Two />, { status: status({ job: JOB }) });
  await expect.poll(() => buttons()[0]?.textContent).toBe("Stop");
  buttons()[0].click();
  await page.advance(0);
  page.api.set({ status: status({ job: { ...JOB, startedAt: 77 } }) });
  await page.advance(1000);
  await expect.poll(() => texts()[0]).toEqual(["Stop", false]);
});

test("while anything else runs, and with the server down, a sparkle button is off", async () => {
  const busy = await renderPage(<Two />, {
    status: status({ job: { name: "tick", startedAt: 1 } }),
  });
  await expect.poll(() => texts().map(([, off]) => off)).toEqual([true, true]);
  await busy.screen.unmount();
  const down = await renderPage(<Two />, { status: "down" });
  await expect.poll(() => texts().map(([, off]) => off)).toEqual([true, true]);
  buttons()[0].click();
  await down.advance(0);
  expect(down.api.calls).toEqual([]);
});

test("a press the server does not take gives the button straight back", async () => {
  const page = await renderPage(<Two />);
  await expect.poll(() => buttons()[0]?.disabled).toBe(false);
  page.api.set({ answer: { ok: false, code: 409, error: "busy" } });
  buttons()[0].click();
  await page.advance(0);
  await expect.poll(texts).toEqual([
    ["Draft review", false],
    ["Summarise threads", false],
  ]);
});

test("a copy button copies its text, says so for a moment, and says when it could not", async () => {
  const copied: string[] = [];
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: async (text: string) => void copied.push(text) },
  });
  const page = await renderPage(
    <>
      <CopyButton text="Rename `x`." label="Copy comment" />
      <CopyButton text={() => "as it reads now"} label="Copy" inDialog />
    </>,
  );
  await expect.poll(() => buttons().length).toBe(2);
  expect("copyText" in buttons()[1].dataset).toBe(true);
  buttons()[0].click();
  await expect.poll(() => buttons()[0].textContent).toBe("Copied");
  buttons()[1].click();
  await expect.poll(() => copied).toEqual(["Rename `x`.", "as it reads now"]);
  await page.advance(1500);
  await expect.poll(() => buttons()[0].textContent).toBe("Copy comment");

  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: () => Promise.reject(new Error("denied")) },
  });
  buttons()[0].click();
  await expect.poll(() => buttons()[0].textContent).toBe("Copy failed");
});

// ---- A button that asks before it asks Claude ----

const QUESTION =
  "This PR changes 3,001 lines. A review of more than 3,000 takes Claude longer and costs more.";
const Big = () => (
  <SparkleButton
    enricher="pr-review"
    itemKey="o/r#1@aaa111"
    label="Draft review"
    confirm={QUESTION}
  />
);
const question = () => document.querySelector<HTMLDialogElement>("dialog.confirm");
const answer = (text: string) =>
  [...question()!.querySelectorAll("button")].find((b) => b.textContent === text)!;

test("a button with nothing to ask about has no question", async () => {
  await renderPage(<Two />);
  await expect.poll(() => buttons().length).toBe(2);
  expect(document.querySelector("dialog")).toBeNull();
});

test("a button with a question asks it first, and Cancel sends nothing", async () => {
  const page = await renderPage(<Big />);
  await expect.poll(() => question()?.open).toBe(false);
  buttons()[0].click();
  await expect.poll(() => question()?.open).toBe(true);
  expect(question()!.querySelector("h2")!.textContent).toBe("Draft review?");
  expect(question()!.querySelector("p.meta")!.textContent).toBe(QUESTION);
  await page.advance(0);
  expect(page.api.calls).toEqual([]);

  answer("Cancel").click();
  await expect.poll(() => question()?.open).toBe(false);
  await page.advance(0);
  expect(page.api.calls).toEqual([]);
  expect(buttons()[0].textContent).toBe("Draft review");
});

test("saying yes to the question asks Claude once", async () => {
  const page = await renderPage(<Big />);
  buttons()[0].click();
  await expect.poll(() => question()?.open).toBe(true);
  answer("Draft review").click();
  await expect.poll(() => question()?.open).toBe(false);
  await expect.poll(() => buttons()[0].textContent).toBe("Asking Claude…");
  await page.advance(0);
  expect(page.api.calls).toEqual([{ name: "enrich", args: ["pr-review", "o/r#1@aaa111", false] }]);
});

test("closing the question with Escape sends nothing", async () => {
  const page = await renderPage(<Big />);
  buttons()[0].click();
  await expect.poll(() => question()?.open).toBe(true);
  question()!.close(); // what Escape does
  await expect.poll(() => question()?.open).toBe(false);
  await page.advance(0);
  expect(page.api.calls).toEqual([]);
});
