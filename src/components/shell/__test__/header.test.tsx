import { expect, test } from "vitest";

import { model, renderPage, status } from "../../__test__/harness.tsx";
import { Dashboard } from "../Dashboard.tsx";
import { $, dialogs, item } from "./shell.harness.tsx";

const disabled = (...ids: string[]) => ids.map((id) => $<HTMLButtonElement>(`#${id}`).disabled);

test("the top bar holds the controls, the title with today's date, and the count beside the mascot", async () => {
  await renderPage(<Dashboard dialogs={dialogs()} />, {
    view: model({ today: "Wednesday 25 November", attention: [item("1"), item("2")] }),
  });
  await expect.poll(() => $("#live-status")?.textContent).toMatch(/^next update/);
  expect([...$("#controls").children].map((el) => el.id)).toEqual([
    "live-toggle",
    "refresh-now",
    "refresh-options-open",
    "live-status",
    "activity-pop",
    "theme-toggle",
  ]);
  expect($("header .masthead").innerHTML).toBe(
    '<h1>Divination</h1><p class="today">Wednesday 25 November</p>',
  );
  expect($("#needs-you").dataset.count).toBe("2");
  expect($("#needs-you .needs-label").innerHTML).toBe("<strong>2</strong> things need you");
  expect($("header").lastElementChild!.id).toBe("needs-you");
});

test("the mascot's mood follows the count: asleep at none, awake to three, alarmed beyond", async () => {
  const mood = async (count: number) => {
    const attention = Array.from({ length: count }, (_, i) => item(String(i)));
    const page = await renderPage(<Dashboard dialogs={dialogs()} />, {
      view: model({ attention }),
    });
    await expect.poll(() => $("svg.mascot")).not.toBeNull();
    const found = [
      $("svg.mascot").getAttribute("class"),
      $("svg.mascot").getAttribute("aria-label"),
    ];
    const label = $("#needs-you .needs-label").textContent;
    await page.screen.unmount();
    return [...found, label];
  };
  expect(await mood(0)).toEqual(["mascot mascot-sleepy", "0 things need you", "All clear"]);
  expect(await mood(1)).toEqual(["mascot mascot-awake", "1 thing needs you", "1 thing needs you"]);
  expect(await mood(3)).toEqual(["mascot mascot-awake", "3 things need you", "3 things need you"]);
  expect(await mood(4)).toEqual([
    "mascot mascot-alarmed",
    "4 things need you",
    "4 things need you",
  ]);
});

test("while live the button offers Pause, and pressing it tells the server and the page follows", async () => {
  const page = await renderPage(<Dashboard dialogs={dialogs()} />);
  await expect
    .poll(() => [$("#live-toggle")?.textContent, disabled("live-toggle")[0]])
    .toEqual(["Pause", false]);
  page.api.set({ status: status({ live: false, nextTickAt: null }) });
  $("#live-toggle").click();
  await page.advance(0);
  expect(page.api.calls).toEqual([{ name: "setLive", args: [false] }]);
  await expect
    .poll(() => [$("#live-toggle").textContent, $("#live-status").textContent])
    .toEqual(["Start", "paused"]);

  page.api.set({ status: status() });
  $("#live-toggle").click();
  await page.advance(0);
  expect(page.api.calls[1]).toEqual({ name: "setLive", args: [true] });
  await expect.poll(() => $("#live-toggle").textContent).toBe("Pause");
});

test("Refresh now asks for an update, and is off while anything runs", async () => {
  const page = await renderPage(<Dashboard dialogs={dialogs()} />);
  await expect.poll(() => disabled("refresh-now")[0]).toBe(false);
  page.api.set({ status: status({ job: { name: "tick", startedAt: 1 } }) });
  $("#refresh-now").click();
  await page.advance(0);
  expect(page.api.calls).toEqual([{ name: "refresh", args: [] }]);
  await expect
    .poll(() => [disabled("refresh-now")[0], $("#live-status").textContent])
    .toEqual([true, "updating…"]);
});

test("with the server down every server button is off and the page says why; they come back when it does", async () => {
  const page = await renderPage(<Dashboard dialogs={dialogs()} />, { status: "down" });
  await expect.poll(() => $("#live-status")?.textContent).toBe("server not running");
  expect(disabled("live-toggle", "refresh-now")).toEqual([true, true]);
  // What needs no server still works.
  expect(disabled("theme-toggle", "refresh-options-open", "live-status")).toEqual([
    false,
    false,
    false,
  ]);
  $("#live-toggle").click();
  $("#refresh-now").click();
  await page.advance(0);
  expect(page.api.calls).toEqual([]);

  page.api.set({ status: status() });
  await page.advance(3000);
  await expect.poll(() => disabled("live-toggle", "refresh-now")).toEqual([false, false]);
});

test("the status is a button that opens the log, with a breakdown of each source beside it", async () => {
  const d = dialogs();
  await renderPage(<Dashboard dialogs={d} />, {
    status: status({
      sources: [{ id: "s", title: "Slack", state: "failed", at: 0, error: "HTTP 500" }],
    }),
  });
  await expect.poll(() => $("#activity-pop")?.textContent).toBe("✗ Slack  failed: HTTP 500");
  expect([
    $("#live-status").getAttribute("aria-haspopup"),
    $("#activity-pop").getAttribute("role"),
  ]).toEqual(["dialog", "status"]);
  $("#live-status").click();
  $("#refresh-options-open").click();
  expect(d.opened).toEqual([{ dialog: "log" }, { dialog: "options" }]);
});

test("the theme toggle sits with the other controls and says which theme is in force", async () => {
  await renderPage(<Dashboard dialogs={dialogs()} />);
  await expect.poll(() => $("#theme-toggle")?.textContent).toBe("◐ Auto");
  $("#theme-toggle").click();
  await expect.poll(() => $("#theme-toggle").textContent).toBe("☀ Light");
  expect(document.documentElement.dataset.theme).toBe("light");
  $("#theme-toggle").click();
  $("#theme-toggle").click();
  await expect.poll(() => document.documentElement.dataset.theme).toBeUndefined();
});
