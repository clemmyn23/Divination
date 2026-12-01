import { afterEach, expect, test, vi } from "vitest";
import { render } from "vitest-browser-react";

import { rememberView, restoreView } from "../view-memory.ts";

function Page() {
  return (
    <>
      {["prs", "slack"].map((id) => (
        <section key={id} id={id} className="panel">
          <div className="panel-body" style={{ height: 50, overflow: "auto" }}>
            <div style={{ height: 500 }}>tall</div>
            <details className="stale">
              <summary>stale {id}</summary>
            </details>
            <details className="stale done">
              <summary>done {id}</summary>
            </details>
          </div>
        </section>
      ))}
    </>
  );
}

const body = (id: string) => document.querySelector(`#${id} .panel-body`)!;
/** Draw the page and wait until it is there. */
async function draw() {
  const screen = await render(<Page />);
  await expect.poll(() => document.querySelectorAll(".panel-body").length).toBe(2);
  return screen;
}
const accordion = (id: string, cls: string) =>
  document.querySelector<HTMLDetailsElement>(`#${id} details[class="${cls}"]`)!;

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
});

test("a reload keeps my place: each panel's scroll position and which accordions were open", async () => {
  const first = await draw();
  body("slack").scrollTop = 120;
  accordion("prs", "stale done").open = true;
  rememberView();
  await first.unmount();

  await draw();
  expect([body("slack").scrollTop, accordion("prs", "stale done").open]).toEqual([0, false]);
  restoreView();
  expect(body("slack").scrollTop).toBe(120);
  expect(body("prs").scrollTop).toBe(0);
  expect(accordion("prs", "stale done").open).toBe(true);
  expect(accordion("prs", "stale").open).toBe(false);
  expect(accordion("slack", "stale done").open).toBe(false);
});

test("what was remembered is for the reload that follows, not for the visit after", async () => {
  await draw();
  body("prs").scrollTop = 80;
  rememberView();
  body("prs").scrollTop = 0;
  restoreView();
  expect(body("prs").scrollTop).toBe(80);
  body("prs").scrollTop = 0;
  restoreView();
  expect(body("prs").scrollTop).toBe(0);
});

test("with nothing remembered, or storage blocked or holding junk, the page still loads", async () => {
  await draw();
  expect(() => restoreView()).not.toThrow();
  sessionStorage.setItem("divination-view", "{not json");
  expect(() => restoreView()).not.toThrow();
  sessionStorage.setItem("divination-view", JSON.stringify({ scroll: "x", open: 7 }));
  expect(() => restoreView()).not.toThrow();
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  expect(() => {
    rememberView();
    restoreView();
  }).not.toThrow();
});
