// What the page server checks before it answers anything, as plain functions. Nothing
// here knows about a framework: the middleware in `middleware.ts` only wires these up.

import { timingSafeEqual } from "node:crypto";

const OWN_HOST = /^(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/i;

/**
 * True when the Host header names this machine: `127.0.0.1` or `localhost`, with any
 * port. A page on another site that has pointed its own name at this machine still sends
 * its own name here, and is refused.
 */
export function isOwnHost(host: string | null | undefined): boolean {
  return typeof host === "string" && OWN_HOST.test(host);
}

const LOOPBACK = /^(?:::ffff:)?127(?:\.\d{1,3}){3}$|^::1$/;

/**
 * True when a connection's remote address is this machine's own. The server is meant to
 * listen on `127.0.0.1` only, but where it listens is decided when it is started, by
 * whoever starts it. This is the check that holds even if it was started wrongly.
 */
export function isLoopbackAddress(address: string | null | undefined): boolean {
  return typeof address === "string" && LOOPBACK.test(address);
}

/** The largest request the server reads: a long review is the biggest thing a page sends. */
export const MAX_REQUEST_BYTES = 250_000;

/**
 * True when a request says it carries more than the server will read. A request that
 * does not say how much it carries is not held to this: what it sends is still checked,
 * field by field, against its schema.
 */
export function isTooLarge(contentLength: string | null | undefined): boolean {
  const bytes = Number(contentLength ?? 0);
  return !Number.isFinite(bytes) || bytes > MAX_REQUEST_BYTES;
}

const NONCE = /^[A-Za-z0-9+/=_-]+$/;

/**
 * The page's content security policy. Scripts run only when they come from this server
 * or carry this response's nonce, the page talks to nothing but this server, and it may
 * not be shown inside a frame.
 */
export function pagePolicy(nonce: string): string {
  if (!NONCE.test(nonce)) {
    throw new Error("the nonce must be base64 text");
  }
  return [
    "default-src 'none'",
    `script-src 'self' 'nonce-${nonce}'`,
    "style-src 'self' 'unsafe-inline'",
    "connect-src 'self'",
    "img-src data:",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/** True when a token was sent and it is the page's. Never true for an empty token. */
export function tokenMatches(sent: string | null | undefined, token: string): boolean {
  if (typeof sent !== "string" || sent === "" || token === "") {
    return false;
  }
  const a = Buffer.from(sent);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}
