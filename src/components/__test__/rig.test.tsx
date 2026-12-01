import { expect, test } from "vitest";
import { render } from "vitest-browser-react";

// Proves the rig, not a feature: components are drawn in a real browser, where a dialog
// can open as a modal. A test DOM that fakes the browser cannot do the second.
test("a component is drawn in a real browser, and a dialog opens as a modal", async () => {
  const screen = await render(
    <dialog>
      <button type="button">hello</button>
    </dialog>,
  );
  const dialog = document.querySelector("dialog")!;
  expect(dialog.open).toBe(false);
  dialog.showModal();
  await expect.element(screen.getByRole("button", { name: "hello" })).toBeVisible();
  expect(dialog.matches(":modal")).toBe(true);
});
