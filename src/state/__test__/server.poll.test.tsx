import { expect, test } from "vitest";

import { fakeApi, model, renderPage, status } from "../../components/__test__/harness.tsx";
import { statusQuery } from "../queries.ts";
import { Holder, Probe } from "./server.harness.tsx";

test("the page asks how things stand as it opens, then every three seconds", async () => {
  const page = await renderPage(<Probe />);
  expect(page.api.polls()).toBe(1);
  await expect.element(page.screen.getByTestId("connection")).toHaveTextContent("online");
  await page.advance(2999);
  expect(page.api.polls()).toBe(1);
  await page.advance(1);
  expect(page.api.polls()).toBe(2);
});

test("while something is running it asks every second, so progress is seen as it happens", async () => {
  const page = await renderPage(<Probe />, {
    status: status({ job: { name: "tick", startedAt: 1 } }),
  });
  await expect.element(page.screen.getByTestId("busy")).toHaveTextContent("true");
  await page.advance(3000);
  expect(page.api.polls()).toBe(4);
});

test("it keeps asking in a background tab, so the tab's icon stays true", () => {
  expect(statusQuery(fakeApi()).refetchIntervalInBackground).toBe(true);
});

test("changed data brings a new page without a reload", async () => {
  const page = await renderPage(<Probe />, { view: model({ today: "Sunday 22 November" }) });
  await expect.element(page.screen.getByTestId("today")).toHaveTextContent("Sunday 22 November");
  page.api.set({ status: status({ changedAt: 2 }), view: model({ today: "Monday 23 November" }) });
  await page.advance(3000);
  await expect.element(page.screen.getByTestId("today")).toHaveTextContent("Monday 23 November");
  expect(page.reloads()).toBe(0);
});

test("a page drawn before its data changed asks for the new page at its first poll", async () => {
  const page = await renderPage(<Probe />, {
    drawn: model({ today: "before" }),
    status: status({ changedAt: 2 }),
    view: model({ today: "after", drawnFrom: { changedAt: 2, startedAt: 1 } }),
  });
  await expect.element(page.screen.getByTestId("today")).toHaveTextContent("after");
  expect(page.reloads()).toBe(0);
});

test("a page drawn by a server that has since restarted reloads at its first poll", async () => {
  const page = await renderPage(<Probe />, { status: status({ startedAt: 2 }) });
  await expect.poll(() => page.reloads()).toBe(1);
  await page.advance(3000);
  await expect.poll(() => page.reloads()).toBe(1);
});

test("a page that is newer than the status it hears is not asked for again", async () => {
  const page = await renderPage(<Probe />, {
    drawn: model({ today: "newest", drawnFrom: { changedAt: 3, startedAt: 1 } }),
    status: status({ changedAt: 2 }),
    view: model({ today: "other" }),
  });
  await page.advance(6000);
  await expect.element(page.screen.getByTestId("today")).toHaveTextContent("newest");
});

test("unchanged data is not asked for again", async () => {
  const page = await renderPage(<Probe />, { view: model({ today: "first" }) });
  page.api.set({ view: model({ today: "second" }) });
  await page.advance(9000);
  await expect.element(page.screen.getByTestId("today")).toHaveTextContent("first");
});

test("a restarted server reloads the page, because its token is no longer good", async () => {
  const page = await renderPage(<Probe />);
  await page.advance(3000);
  expect(page.reloads()).toBe(0);
  page.api.set({ status: status({ startedAt: 2 }) });
  await page.advance(3000);
  await expect.poll(() => page.reloads()).toBe(1);
  await page.advance(3000);
  await expect.poll(() => page.reloads()).toBe(1); // once, not on every poll after
});

test("new data and a reload both wait while something holds the page", async () => {
  const page = await renderPage(
    <>
      <Probe />
      <Holder />
    </>,
    { view: model({ today: "before" }) },
  );
  page.api.set({ status: status({ changedAt: 2 }), view: model({ today: "after" }) });
  await page.advance(3000);
  await expect.element(page.screen.getByTestId("today")).toHaveTextContent("before");

  page.api.set({ status: status({ changedAt: 2, startedAt: 2 }) });
  await page.advance(3000);
  expect(page.reloads()).toBe(0);

  await page.screen.getByRole("button", { name: "release" }).click();
  await page.advance(0);
  await expect.poll(() => page.reloads()).toBe(1);
});

test("held data arrives as soon as the page is let go", async () => {
  const page = await renderPage(
    <>
      <Probe />
      <Holder />
    </>,
    { view: model({ today: "before" }) },
  );
  page.api.set({ status: status({ changedAt: 2 }), view: model({ today: "after" }) });
  await page.advance(3000);
  await page.screen.getByRole("button", { name: "release" }).click();
  await page.advance(0);
  await expect.element(page.screen.getByTestId("today")).toHaveTextContent("after");
  expect(page.reloads()).toBe(0);
});

test("with the server down the page says so, and comes back when the server does", async () => {
  const page = await renderPage(<Probe />, { status: "down" });
  await expect.element(page.screen.getByTestId("connection")).toHaveTextContent("offline");
  await expect.element(page.screen.getByTestId("status")).toHaveTextContent("server not running");

  page.api.set({ status: status() });
  await page.advance(3000);
  await expect.element(page.screen.getByTestId("connection")).toHaveTextContent("online");
});

test("a server that stops answering is noticed at the next poll, and what it last said is kept", async () => {
  const page = await renderPage(<Probe />, { status: status({ live: false, nextTickAt: null }) });
  await expect.element(page.screen.getByTestId("status")).toHaveTextContent("paused");
  page.api.set({ status: "down" });
  await page.advance(3000);
  await expect.element(page.screen.getByTestId("status")).toHaveTextContent("server not running");
});
