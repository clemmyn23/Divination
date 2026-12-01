import { safeUrl } from "../../shared/url.ts";

/**
 * A link when the URL is safe, otherwise just the text. Every web link opens in a new
 * tab, so the dashboard stays put, and the page it opens gets no handle back to it.
 */
export function Link({ text, url }: { text: string; url: unknown }) {
  const safe = safeUrl(url);
  if (safe === undefined) {
    return <>{text}</>;
  }
  // An app link hands over to the app; a new tab for it would just sit there empty.
  if (safe.startsWith("slack://")) {
    return <a href={safe}>{text}</a>;
  }
  return (
    <a href={safe} target="_blank" rel="noopener noreferrer">
      {text}
    </a>
  );
}
