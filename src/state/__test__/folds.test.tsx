import { afterEach, expect, test, vi } from "vitest";
import { render } from "vitest-browser-react";

import { forgetFolds, shutFolds, useFold } from "../folds.ts";

function Section({ id }: { id: string }) {
  const { open, onToggle } = useFold(id);
  return (
    <details data-fold={id} open={open} onToggle={onToggle}>
      <summary>{id}</summary>
      <p>inside {id}</p>
    </details>
  );
}

const section = (id: string) => document.querySelector<HTMLDetailsElement>(`[data-fold="${id}"]`)!;
const isOpen = (id: string) => section(id)?.open;
/** Fold or unfold a section the way I do: by its heading. */
const toggle = (id: string) => section(id).querySelector("summary")!.click();
const saved = () => JSON.parse(localStorage.getItem("divination-folds") ?? "null") as unknown;
const save = (ids: unknown) => localStorage.setItem("divination-folds", JSON.stringify(ids));

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  forgetFolds();
});

test("a section is drawn open, and one I shut stays shut on later loads until I open it again", async () => {
  const first = await render(<Section id="prs:waiting" />);
  await expect.poll(() => isOpen("prs:waiting")).toBe(true);
  toggle("prs:waiting");
  await expect.poll(() => isOpen("prs:waiting")).toBe(false);
  await expect.poll(saved).toEqual(["prs:waiting"]);

  // A later load: nothing is held in memory, only what was saved.
  await first.unmount();
  forgetFolds();
  await render(<Section id="prs:waiting" />);
  await expect.poll(() => isOpen("prs:waiting")).toBe(false);

  toggle("prs:waiting");
  await expect.poll(() => isOpen("prs:waiting")).toBe(true);
  await expect.poll(saved).toEqual([]);
});

test("the page drawing its sections open is not me opening them: what I shut stays remembered", async () => {
  save(["slack:Team"]);
  await render(
    <>
      <Section id="slack:Team" />
      <Section id="slack:Starred" />
    </>,
  );
  await expect.poll(() => [isOpen("slack:Team"), isOpen("slack:Starred")]).toEqual([false, true]);
  // The browser reports every section it drew open as a toggle. Wait for those to arrive.
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(saved()).toEqual(["slack:Team"]);
  expect([isOpen("slack:Team"), isOpen("slack:Starred")]).toEqual([false, true]);
});

test("shutting one section leaves the others I shut alone, even ones not on the page today", async () => {
  save(["prs:waiting"]);
  await render(<Section id="slack:General" />);
  await expect.poll(() => isOpen("slack:General")).toBe(true);
  toggle("slack:General");
  await expect.poll(saved).toEqual(["prs:waiting", "slack:General"]);
});

test("blocked or junk storage breaks nothing: every section is open and still folds", async () => {
  save({ not: "a list" });
  expect(shutFolds()).toEqual([]);
  save(["a", 7, null]);
  expect(shutFolds()).toEqual(["a"]);

  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  expect(shutFolds()).toEqual([]);
  await render(<Section id="prs:covered" />);
  await expect.poll(() => isOpen("prs:covered")).toBe(true);
  toggle("prs:covered");
  await expect.poll(() => isOpen("prs:covered")).toBe(false);
});
