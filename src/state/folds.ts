// Sections I folded shut stay shut: across reloads, and from one day to the next.

import { type SyntheticEvent, useSyncExternalStore } from "react";

const FOLDS_KEY = "divination-folds";

/** The sections I have shut, each as `panelId:foldName`. None when storage is blocked or holds junk. */
export function shutFolds(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(FOLDS_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

// What was toggled since the page loaded, kept here too so a fold works with storage blocked.
const toggled = new Map<string, boolean>();
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const isShut = (id: string): boolean => toggled.get(id) ?? shutFolds().includes(id);

/**
 * A section was folded or opened. Only this one changes in what is remembered: a section
 * that is not on the page today keeps the state I left it in.
 */
function setShut(id: string, shut: boolean): void {
  if (isShut(id) === shut) {
    return;
  }
  toggled.set(id, shut);
  const others = shutFolds().filter((other) => other !== id);
  try {
    localStorage.setItem(FOLDS_KEY, JSON.stringify(shut ? [...others, id] : others));
  } catch {
    // Storage can be blocked; the section then opens again on the next load.
  }
  for (const listener of listeners) {
    listener();
  }
}

/** Forget what was toggled in memory. For tests, which share one page. */
export function forgetFolds(): void {
  toggled.clear();
}

/**
 * For a `<details>` that is a section of a panel: open unless I shut it. The server draws
 * every section open; the ones I shut are shut as the page takes over, before it is
 * painted. The handler reads the element as it now is, so the browser's own report of a
 * section being drawn open is never taken for me opening it.
 */
export function useFold(id: string): {
  open: boolean;
  onToggle: (event: SyntheticEvent<HTMLDetailsElement>) => void;
} {
  const shut = useSyncExternalStore(
    subscribe,
    () => isShut(id),
    () => false,
  );
  return { open: !shut, onToggle: (event) => setShut(id, !event.currentTarget.open) };
}
