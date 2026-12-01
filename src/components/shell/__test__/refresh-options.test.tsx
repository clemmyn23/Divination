import { expect, test } from "vitest";

import { model, renderPage, status } from "../../__test__/harness.tsx";
import { Dashboard } from "../Dashboard.tsx";
import { $, dialogs } from "./shell.harness.tsx";

const FEEDS = [
  { id: "calendar", title: "Calendar <b>", timer: "Timer: every 30 minutes" },
  { id: "slack", title: "Slack", timer: "Timer: off" },
];
const feeds = (calendar: boolean, slack: boolean) => [
  { id: "calendar", title: "Calendar <b>", onRefresh: calendar, everyMinutes: 30 },
  { id: "slack", title: "Slack", onRefresh: slack, everyMinutes: 0 },
];
const box = (id: string) => $<HTMLInputElement>(`input[data-reads="${id}"]`);
const readNow = (id: string) => $<HTMLButtonElement>(`button[data-feed="${id}"]`);
const dialog = () => $<HTMLDialogElement>("dialog#refresh-options");

test("the refresh options list each source Claude reads, with a switch, what the timer does, and a Read now button", async () => {
  await renderPage(<Dashboard dialogs={dialogs({ options: true })} />, {
    view: model({ feeds: FEEDS }),
    status: status({ feeds: feeds(true, false) }),
  });
  await expect.poll(() => dialog()?.open).toBe(true);
  expect(dialog().matches(":modal")).toBe(true);
  expect(dialog().getAttribute("aria-labelledby")).toBe("refresh-options-title");
  expect($("#refresh-options-title").textContent).toBe("Refresh options");
  const rows = [...dialog().querySelectorAll("li.feed")];
  expect(rows.map((row) => row.querySelector("strong")!.textContent)).toEqual([
    "Calendar <b>",
    "Slack",
  ]);
  expect(rows.map((row) => row.querySelector("span.meta")!.textContent)).toEqual([
    "Timer: every 30 minutes",
    "Timer: off",
  ]);
  expect(rows[0].querySelector(".hint")!.textContent).toBe("on Refresh now");
  expect(box("calendar").getAttribute("autocomplete")).toBe("off");
  // Each switch is what the server holds.
  await expect.poll(() => [box("calendar").checked, box("slack").checked]).toEqual([true, false]);
  expect(readNow("slack").textContent).toBe("Read now");
});

test("with no source for Claude to read, the refresh options say so", async () => {
  await renderPage(<Dashboard dialogs={dialogs({ options: true })} />);
  await expect
    .poll(() => dialog()?.querySelector(".quiet")?.textContent)
    .toBe("No source is read by Claude: every one is fetched directly.");
  expect(dialog().querySelector("input, button[data-feed]")).toBeNull();
});

test("flipping a switch tells the server, and the switch shows what the server then holds", async () => {
  const page = await renderPage(<Dashboard dialogs={dialogs({ options: true })} />, {
    view: model({ feeds: FEEDS }),
    status: status({ feeds: feeds(false, false) }),
  });
  await expect.poll(() => box("slack")?.disabled).toBe(false);
  page.api.set({ status: status({ feeds: feeds(false, true) }) });
  box("slack").click();
  await page.advance(0);
  expect(page.api.calls).toEqual([{ name: "setReads", args: ["slack", true] }]);
  await expect.poll(() => box("slack").checked).toBe(true);
});

test("a switch the server will not take goes back to where it was", async () => {
  const page = await renderPage(<Dashboard dialogs={dialogs({ options: true })} />, {
    view: model({ feeds: FEEDS }),
    status: status({ feeds: feeds(false, false) }),
  });
  await expect.poll(() => box("slack")?.disabled).toBe(false);
  page.api.set({ answer: { ok: false, code: 400, error: "no" } });
  box("slack").click();
  await page.advance(0);
  await expect.poll(() => box("slack").checked).toBe(false);
});

test("Read now has Claude read that one source, and waits its turn while anything runs", async () => {
  const page = await renderPage(<Dashboard dialogs={dialogs({ options: true })} />, {
    view: model({ feeds: FEEDS }),
    status: status({ feeds: feeds(false, false) }),
  });
  await expect.poll(() => readNow("calendar")?.disabled).toBe(false);
  page.api.set({
    status: status({ feeds: feeds(false, false), job: { name: "feed:calendar", startedAt: 1 } }),
  });
  readNow("calendar").click();
  await page.advance(0);
  expect(page.api.calls).toEqual([{ name: "readNow", args: ["calendar"] }]);
  await expect
    .poll(() => [readNow("calendar").disabled, readNow("slack").disabled])
    .toEqual([true, true]);
});

test("with the server down the switches and Read now are off, and the dialog still opens and closes", async () => {
  const d = dialogs({ options: true });
  await renderPage(<Dashboard dialogs={d} />, { view: model({ feeds: FEEDS }), status: "down" });
  await expect.poll(() => dialog()?.open).toBe(true);
  expect([box("calendar").disabled, readNow("calendar").disabled]).toEqual([true, true]);
  $("#refresh-options-close").click();
  expect(d.closed).toBe(1);
});

test("closing the dialog with Escape is reported too, once", async () => {
  const d = dialogs({ options: true });
  await renderPage(<Dashboard dialogs={d} />);
  await expect.poll(() => dialog()?.open).toBe(true);
  dialog().close(); // what Escape does
  await expect.poll(() => d.closed).toBe(1);
});
