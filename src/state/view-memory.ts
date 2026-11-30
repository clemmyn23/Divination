// Keeping my place across a reload: each panel's scroll position, and which of the
// accordions (stale, done) were open. A reload happens only when the server restarts;
// new data redraws the page in place and needs none of this.

const VIEW_KEY = "divination-view";

const panelOf = (element: Element) => element.closest(".panel")?.id;

/** Remember where I am. Called just before the page reloads itself. */
export function rememberView(): void {
  try {
    const scroll: Record<string, number> = {};
    for (const body of document.querySelectorAll(".panel-body")) {
      const id = panelOf(body);
      if (id && body.scrollTop > 0) {
        scroll[id] = body.scrollTop;
      }
    }
    const open: string[] = [];
    for (const fold of document.querySelectorAll<HTMLDetailsElement>("details.stale")) {
      const id = panelOf(fold);
      if (id && fold.open) {
        open.push(`${id}:${fold.className}`);
      }
    }
    sessionStorage.setItem(VIEW_KEY, JSON.stringify({ scroll, open }));
  } catch {
    // Storage can be blocked; the page then reloads from the top.
  }
}

/** Put me back where I was. Called once the page has been drawn. */
export function restoreView(): void {
  try {
    const saved = JSON.parse(sessionStorage.getItem(VIEW_KEY) ?? "null") as {
      scroll?: Record<string, unknown>;
      open?: unknown[];
    } | null;
    if (!saved) {
      return;
    }
    sessionStorage.removeItem(VIEW_KEY); // for the reload that just happened, not the next visit
    // Accordions first: opening one changes how far its panel can scroll.
    for (const fold of document.querySelectorAll<HTMLDetailsElement>("details.stale")) {
      if ((saved.open ?? []).includes(`${panelOf(fold)}:${fold.className}`)) {
        fold.open = true;
      }
    }
    for (const body of document.querySelectorAll(".panel-body")) {
      const top = (saved.scroll ?? {})[panelOf(body) ?? ""];
      if (typeof top === "number") {
        body.scrollTop = top;
      }
    }
  } catch {
    // Nothing usable was remembered.
  }
}
