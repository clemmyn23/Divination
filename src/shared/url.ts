// Used on both sides: by the server when it builds a page, and by the page in the
// browser. Nothing in this folder may import from Node.

/** A link that opens a channel or a message in the Slack app. Nothing else with that scheme is let through. */
const SLACK_APP =
  /^slack:\/\/channel\?team=[A-Z0-9]+&id=[A-Z0-9]+(&message=\d+\.\d+)?(&thread_ts=\d+\.\d+)?$/;

/** The URL if it is a plain `https://` address or a Slack app link, otherwise undefined. */
export function safeUrl(u: unknown): string | undefined {
  if (typeof u !== "string") {
    return undefined;
  }
  if (SLACK_APP.test(u)) {
    return u;
  }
  if (!u.startsWith("https://") || u.length <= "https://".length) {
    return undefined;
  }
  return u;
}
