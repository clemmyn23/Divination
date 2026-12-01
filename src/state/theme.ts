// The theme is the browser's business only: the server never hears of it.

import { useSyncExternalStore } from "react";

export type Theme = "auto" | "light" | "dark";

export const THEMES: Theme[] = ["auto", "light", "dark"];
export const LABELS: Record<Theme, string> = { auto: "◐ Auto", light: "☀ Light", dark: "☾ Dark" };
const THEME_KEY = "divination-theme";

/** The theme I chose, or "auto" when I chose none, storage is blocked or it holds junk. */
export function savedTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return THEMES.includes(saved as Theme) ? (saved as Theme) : "auto";
  } catch {
    return "auto";
  }
}

/** "auto" leaves the choice to the system; "light" and "dark" force it. */
export function applyTheme(theme: Theme): void {
  if (theme === "auto") {
    delete document.documentElement.dataset.theme;
  } else {
    document.documentElement.dataset.theme = theme;
  }
}

/**
 * What the document runs in its head, before anything is drawn, so a saved theme never
 * flashes the other one first. It is the two functions above, as text.
 */
export const THEME_SCRIPT = `(() => {
  let theme = "auto";
  try {
    const saved = localStorage.getItem(${JSON.stringify(THEME_KEY)});
    if (saved === "light" || saved === "dark") theme = saved;
  } catch {}
  if (theme !== "auto") document.documentElement.dataset.theme = theme;
})();`;

// The choice lasts until the page reloads even when storage is blocked.
let chosen: Theme | null = null;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const current = (): Theme => chosen ?? savedTheme();

function choose(theme: Theme): void {
  chosen = theme;
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Storage can be blocked; the choice then lasts until the page reloads.
  }
  applyTheme(theme);
  for (const listener of listeners) {
    listener();
  }
}

/** Forget the choice held in memory. For tests, which share one page. */
export function forgetTheme(): void {
  chosen = null;
}

/** The theme in force, and a way to move to the next: auto, light, dark, auto. On the server it is always "auto". */
export function useTheme(): { theme: Theme; next: () => void } {
  const theme = useSyncExternalStore(subscribe, current, () => "auto" as const);
  // From the theme as it is now, not as it was when this was drawn: two quick presses move two steps.
  return { theme, next: () => choose(THEMES[(THEMES.indexOf(current()) + 1) % THEMES.length]) };
}
