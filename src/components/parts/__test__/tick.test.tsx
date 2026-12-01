import { expect, test } from "vitest";

import { useModel } from "../../../state/server.tsx";
import { model, renderPage, status } from "../../__test__/harness.tsx";
import { Fold } from "../Fold.tsx";
import { PanelProvider } from "../PanelContext.tsx";
import { Tick } from "../Tick.tsx";

/** A tick whose state follows the page: done when today's line says so. */
function Line() {
  return <Tick doneKey="pr:o/r#1@aaa111" done={useModel().today === "done"} />;
}

const tick = () => document.querySelector<HTMLButtonElement>("button.tick")!;

test("a line that is open offers to be marked done, and one that is done offers to be taken back", async () => {
  const page = await renderPage(<Tick doneKey="k:1" done={false} />);
  await expect
    .poll(() => tick()?.outerHTML)
    .toBe(
      '<button type="button" class="tick" data-done="k:1" data-state="open" title="Mark as done" aria-label="Mark as done">✓</button>',
    );
  await page.screen.unmount();
  await renderPage(<Tick doneKey="k:1" done />);
  await expect
    .poll(() => [tick()?.dataset.state, tick()?.title])
    .toEqual(["done", "Mark as not done"]);
});

test("pressing a tick tells the server, and the button waits until the page shows the change", async () => {
  const page = await renderPage(<Line />, { view: model({ today: "open" }) });
  await expect.poll(() => tick()?.disabled).toBe(false);
  tick().click();
  await page.advance(0);
  expect(page.api.calls).toEqual([{ name: "setDone", args: ["pr:o/r#1@aaa111", true] }]);
  expect(tick().disabled).toBe(true);

  // The server redraws; the page asks for the page again and the line is now done.
  page.api.set({ status: status({ changedAt: 2 }), view: model({ today: "done" }) });
  await page.advance(3000);
  await expect.poll(() => [tick().dataset.state, tick().disabled]).toEqual(["done", false]);

  tick().click();
  await page.advance(0);
  expect(page.api.calls[1]).toEqual({ name: "setDone", args: ["pr:o/r#1@aaa111", false] });
});

test("a tick the server will not take comes back", async () => {
  const page = await renderPage(<Tick doneKey="k:1" done={false} />);
  await expect.poll(() => tick()?.disabled).toBe(false);
  page.api.set({ answer: { ok: false, code: 409, error: "busy" } });
  tick().click();
  await page.advance(0);
  await expect.poll(() => tick().disabled).toBe(false);
});

test("with the server down a tick is switched off", async () => {
  await renderPage(<Tick doneKey="k:1" done={false} />, { status: "down" });
  await expect.poll(() => tick()?.disabled).toBe(true);
});

test("a fold is a section its heading shuts, remembered by its panel and its name", async () => {
  await renderPage(
    <PanelProvider id="prs">
      <Fold name="waiting" heading="Waiting on authors · 1">
        <ul className="items" />
      </Fold>
    </PanelProvider>,
  );
  const fold = () => document.querySelector<HTMLDetailsElement>("details.fold")!;
  await expect.poll(() => fold()?.open).toBe(true);
  expect(fold().dataset.fold).toBe("waiting");
  expect(fold().querySelector("summary")!.innerHTML).toBe(
    '<h3 class="group">Waiting on authors · 1</h3>',
  );
  fold().querySelector("summary")!.click();
  await expect.poll(() => localStorage.getItem("divination-folds")).toBe('["prs:waiting"]');
});
