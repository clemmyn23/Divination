import { expect, test } from "vitest";

import { renderPage, status } from "../../components/__test__/harness.tsx";
import { Probe } from "./server.harness.tsx";

const RUNNING = { name: "fix:o/r#8", startedAt: 1 };

test("a press the server takes shows at once: the page does not wait for the next poll", async () => {
  const page = await renderPage(<Probe />);
  page.api.set({ status: status({ live: false, nextTickAt: null }) });
  await page.screen.getByRole("button", { name: "pause" }).click();
  await page.advance(0);
  expect(page.api.calls).toEqual([{ name: "setLive", args: [false] }]);
  await expect.element(page.screen.getByTestId("status")).toHaveTextContent("paused");
  expect(page.api.polls()).toBe(1);
});

test("a busy server says so, and the note goes with the next answer", async () => {
  const page = await renderPage(<Probe />);
  page.api.set({ answer: { ok: false, code: 409, error: "busy" } });
  await page.screen.getByRole("button", { name: "pause" }).click();
  await page.advance(0);
  await expect
    .element(page.screen.getByTestId("status"))
    .toHaveTextContent("busy, try again in a moment");
  await page.advance(3000);
  await expect
    .poll(() => page.screen.getByTestId("status").element().textContent)
    .toMatch(/^next update \d\d:\d\d$/);
});

test("a press the server refuses says the server said no, with its reason's number", async () => {
  const page = await renderPage(<Probe />);
  page.api.set({ answer: { ok: false, code: 403, error: "missing or wrong token" } });
  await page.screen.getByRole("button", { name: "pause" }).click();
  await page.advance(0);
  await expect
    .element(page.screen.getByTestId("status"))
    .toHaveTextContent("the server said no (403)");
});

test("a press that gets no answer means the server is not running", async () => {
  const page = await renderPage(<Probe />);
  page.api.set({ status: "down" });
  await page.screen.getByRole("button", { name: "pause" }).click();
  await page.advance(0);
  await expect.element(page.screen.getByTestId("connection")).toHaveTextContent("offline");
});

test("a pressed button waits for the job it started, and comes back when that job is over", async () => {
  const page = await renderPage(<Probe />);
  page.api.set({ status: status({ job: RUNNING }) });
  await page.screen.getByRole("button", { name: "fix" }).click();
  await page.advance(0);
  await expect.element(page.screen.getByTestId("pending")).toHaveTextContent("fix:o/r#8");

  await page.advance(1000); // still running
  await expect.element(page.screen.getByTestId("pending")).toHaveTextContent("fix:o/r#8");

  page.api.set({ status: status({ lastJob: { name: RUNNING.name, ok: true, finishedAt: 9 } }) });
  await page.advance(1000);
  await expect.element(page.screen.getByTestId("pending")).toHaveTextContent("none");
});

test("while one button waits, pressing another does nothing", async () => {
  const page = await renderPage(<Probe />);
  page.api.set({ status: status({ job: RUNNING }) });
  await page.screen.getByRole("button", { name: "fix" }).click();
  await page.advance(0);
  await page.screen.getByRole("button", { name: "other" }).click();
  await page.advance(0);
  expect(page.api.calls.map((call) => call.name)).toEqual(["fix"]);
});

test("a press the server does not take gives the button straight back", async () => {
  const page = await renderPage(<Probe />);
  page.api.set({ answer: { ok: false, code: 409, error: "busy" } });
  await page.screen.getByRole("button", { name: "fix" }).click();
  await page.advance(0);
  await expect.element(page.screen.getByTestId("pending")).toHaveTextContent("none");
});
