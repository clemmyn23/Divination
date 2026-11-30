import { safeUrl } from "../shared/url.ts";

export { safeUrl };

const ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Escape text for use in HTML, in element content or in a quoted attribute. */
export function esc(s: unknown): string {
  if (s === undefined || s === null) {
    return "";
  }
  // oxlint-disable-next-line typescript/no-base-to-string -- any value may be drawn; numbers are the usual ones.
  return String(s).replace(/[&<>"']/g, (c) => ENTITIES[c]);
}

/** Someone's name on a line of small print, in bold so it can be found at a glance. */
export function who(name: string): string {
  return `<strong class="who">${esc(name)}</strong>`;
}

/**
 * A link when the URL is safe, otherwise just the escaped text. Every web link opens in
 * a new tab, so the dashboard stays put, and the page it opens gets no handle back to it.
 */
export function link(text: string, url: unknown): string {
  const safe = safeUrl(url);
  // An app link hands over to the app; a new tab for it would just sit there empty.
  if (safe?.startsWith("slack://")) {
    return `<a href="${esc(safe)}">${esc(text)}</a>`;
  }
  return safe
    ? `<a href="${esc(safe)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>`
    : esc(text);
}
