import { afterEach, expect, test, vi } from "vitest";

import { faviconHref } from "../../../shared/favicon.ts";
import { model, renderPage, status } from "../../__test__/harness.tsx";
import { PANELS } from "../../panels/registry.tsx";
import { Dashboard } from "../Dashboard.tsx";
import { $, dialogs, item, section } from "./shell.harness.tsx";

const registry = PANELS as Record<string, unknown>;

afterEach(() => {
  delete registry.boom;
  vi.restoreAllMocks();
});

test("what needs me is the first panel, a short one, before every source's panels", async () => {
  await renderPage(<Dashboard dialogs={dialogs()} />, {
    view: model({
      attention: [
        item("1", { title: "Reply to Ana", url: "https://x.example/1", doneKey: "k:1" }),
        item("2"),
      ],
      sections: [section({ id: "a" }), section({ id: "b", tint: "blush", size: "short" })],
    }),
  });
  await expect
    .poll(() => [...$("main").children].map((el) => el.id))
    .toEqual(["attention", "a", "b"]);
  const aside = $("aside#attention");
  expect([aside.className, aside.dataset.size]).toEqual(["panel tint-accent", "short"]);
  expect(aside.querySelector(".panel-head")!.innerHTML).toBe(
    '<h2>Needs you</h2><p class="updated">2</p>',
  );
  const [first, second] = [...aside.querySelectorAll("ol.attention > li")];
  expect(first.querySelector("a")!.outerHTML).toBe(
    '<a href="https://x.example/1" target="_blank" rel="noopener noreferrer">Reply to Ana</a>',
  );
  expect(first.querySelector(".reason")!.textContent).toBe("because");
  expect(first.querySelector<HTMLElement>("button.tick")!.dataset.done).toBe("k:1");
  // An item with no done key cannot be ticked, and one with no safe link is plain text.
  expect(second.innerHTML).toBe('Item 2 <span class="reason">because</span>');
});

test("with nothing to do the panel says so; stale items wait in an accordion and are not counted", async () => {
  const calm = await renderPage(<Dashboard dialogs={dialogs()} />);
  await expect
    .poll(() => $("#attention .panel-body")?.innerHTML)
    .toBe('<p class="quiet">Nothing needs you. Enjoy the calm.</p>');
  await calm.screen.unmount();

  await renderPage(<Dashboard dialogs={dialogs()} />, {
    view: model({ staleAttention: [item("old"), item("older")] }),
  });
  await expect
    .poll(() => $("#attention details.stale summary")?.textContent)
    .toBe("Expand for stale tasks · 2");
  expect($("#attention .updated").textContent).toBe("0");
  expect($("#attention .quiet").textContent).toBe("Nothing needs you. Enjoy the calm.");
  expect($("#attention details.stale").querySelectorAll("li").length).toBe(2);
  expect($("#needs-you").dataset.count).toBe("0");
});

test("a panel carries its tint, its source, its size and whether its data is stale", async () => {
  await renderPage(<Dashboard dialogs={dialogs()} />, {
    view: model({
      sections: [
        section({ id: "small", tint: "butter", size: "short", title: "S" }),
        section(
          { id: "big", title: "B" },
          { stale: true, updated: "updated 07:10", sourceId: "slack" },
        ),
      ],
    }),
  });
  await expect.poll(() => $("#small")).not.toBeNull();
  const marks = (id: string) => {
    const el = $(`#${id}`);
    return [el.className, el.dataset.source, el.dataset.stale, el.dataset.size];
  };
  expect(marks("small")).toEqual(["panel tint-butter", "fake", "false", "short"]);
  expect(marks("big")).toEqual(["panel tint-mint", "slack", "true", "tall"]);
  expect($("#small .panel-head").innerHTML).toBe('<h2>S</h2><p class="updated">updated 09:55</p>');
  expect($("#big .panel-head").innerHTML).toBe(
    '<h2>B</h2><p class="updated">updated 07:10 <span class="dozing">dozing</span></p>',
  );
});

test("a source with no data says so, and a failed source shows its errors above what it last had", async () => {
  await renderPage(<Dashboard dialogs={dialogs()} />, {
    view: model({
      sections: [
        section(
          { id: "none" },
          { errors: ["never collected"], updated: "never updated", stale: true },
        ),
        section(
          { id: "bad", kind: "blank" },
          { errors: ["host <unreachable>", "could not draw this panel: boom"] },
        ),
      ],
    }),
  });
  await expect
    .poll(() => $("#none .panel-body")?.innerHTML)
    .toBe('<p class="empty">No data yet</p>');
  expect([...$("#none").children].map((el) => el.className)).toEqual([
    "panel-head",
    "source-error",
    "panel-body",
  ]);
  expect([...document.querySelectorAll("#bad .source-error")].map((el) => el.textContent)).toEqual([
    "host <unreachable>",
    "could not draw this panel: boom",
  ]);
  expect($("#bad .panel-body").innerHTML).toBe("");
});

test("a panel nothing draws says so, and the others are drawn", async () => {
  await renderPage(<Dashboard dialogs={dialogs()} />, {
    view: model({ sections: [section({ id: "a", kind: "mystery" }), section({ id: "b" })] }),
  });
  await expect
    .poll(() => $("#a .panel-body")?.textContent)
    .toBe('could not draw this panel: nothing draws "mystery"');
  expect($("#a .panel-body p").className).toBe("source-error");
  expect($("#b .panel-body").textContent).toBe("No data yet");
});

test("a panel whose component throws shows the error line and the page stays up", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {}); // React reports what the boundary caught
  registry.boom = () => {
    throw new Error("no such field");
  };
  await renderPage(<Dashboard dialogs={dialogs()} />, {
    view: model({ sections: [section({ id: "a", kind: "boom" }), section({ id: "b" })] }),
  });
  await expect
    .poll(() => $("#a .panel-body")?.innerHTML)
    .toBe('<p class="source-error">could not draw this panel</p>');
  expect($("#b .panel-body").textContent).toBe("No data yet");
  expect($("header h1").textContent).toBe("Divination");
});

test("the tab icon follows the count", async () => {
  // The page under test may bring an icon of its own: the first one is the tab's.
  const icon = document.createElement("link");
  icon.rel = "icon";
  document.head.prepend(icon);
  const page = await renderPage(<Dashboard dialogs={dialogs()} />);
  await expect.poll(() => icon.getAttribute("href")).toBe(faviconHref(0));
  page.api.set({
    status: status({ changedAt: 2 }),
    view: model({ attention: [item("1"), item("2")] }),
  });
  await page.advance(3000);
  await expect.poll(() => icon.getAttribute("href")).toBe(faviconHref(2));
  expect(faviconHref(2)).not.toBe(faviconHref(0));
  icon.remove();
});
