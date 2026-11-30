import { afterEach, expect, test, vi } from "vitest";
import { render } from "vitest-browser-react";

import { LABELS, THEME_SCRIPT, applyTheme, forgetTheme, savedTheme, useTheme } from "../theme.ts";

function Toggle() {
  const { theme, next } = useTheme();
  return (
    <button type="button" onClick={next}>
      {LABELS[theme]}
    </button>
  );
}

const forced = () => document.documentElement.dataset.theme;

/** Run the head script the way the document does: as a script element. */
function run(): void {
  const script = document.createElement("script");
  script.textContent = THEME_SCRIPT;
  document.head.append(script);
  script.remove();
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  forgetTheme();
  applyTheme("auto");
});

test("with nothing saved the page follows the system and says so", async () => {
  expect(savedTheme()).toBe("auto");
  const screen = await render(<Toggle />);
  await expect.element(screen.getByRole("button")).toHaveTextContent("◐ Auto");
  expect(forced()).toBeUndefined();
});

test("a saved theme is the one in force, and the button is labelled with it", async () => {
  localStorage.setItem("divination-theme", "dark");
  const screen = await render(<Toggle />);
  await expect.element(screen.getByRole("button")).toHaveTextContent("☾ Dark");
});

test("pressing the toggle cycles auto, light, dark and remembers the choice", async () => {
  const screen = await render(<Toggle />);
  const button = screen.getByRole("button");
  await button.click();
  await expect.element(button).toHaveTextContent("☀ Light");
  expect([forced(), localStorage.getItem("divination-theme")]).toEqual(["light", "light"]);
  await button.click();
  await expect.element(button).toHaveTextContent("☾ Dark");
  expect([forced(), localStorage.getItem("divination-theme")]).toEqual(["dark", "dark"]);
  await button.click();
  await expect.element(button).toHaveTextContent("◐ Auto");
  expect([forced(), localStorage.getItem("divination-theme")]).toEqual([undefined, "auto"]);
});

test("a junk saved value falls back to auto", () => {
  localStorage.setItem("divination-theme", "neon");
  expect(savedTheme()).toBe("auto");
});

test("the toggle still works when the browser blocks storage", async () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  expect(savedTheme()).toBe("auto");
  const screen = await render(<Toggle />);
  await screen.getByRole("button").click();
  await expect.element(screen.getByRole("button")).toHaveTextContent("☀ Light");
  expect(forced()).toBe("light");
});

test("the script in the head applies a saved theme before anything is drawn, as the hook would", () => {
  run();
  expect(forced()).toBeUndefined();
  localStorage.setItem("divination-theme", "dark");
  run();
  expect(forced()).toBe("dark");
  applyTheme("auto");
  localStorage.setItem("divination-theme", "neon");
  run();
  expect(forced()).toBeUndefined();
});

test("the script in the head survives blocked storage", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  expect(run).not.toThrow();
  expect(forced()).toBeUndefined();
});
