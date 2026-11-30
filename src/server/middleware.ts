// What every request passes through before the app sees it. The decisions are in
// `guard.ts`; this file only wires them into Start.

import { createMiddleware } from "@tanstack/react-start";

import { isOwnHost, pagePolicy } from "./guard.ts";

/** Sixteen random bytes as base64: a nonce for one response's scripts. */
function freshNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCodePoint(...bytes));
}

/**
 * Answer only requests addressed to this machine by its own name. A page on another site
 * that has pointed its own name here still sends that name, and gets nothing.
 */
export const ownHostOnly = createMiddleware().server(({ request, next }) => {
  if (!isOwnHost(request.headers.get("host")))
    return new Response(JSON.stringify({ error: "wrong host" }), {
      status: 403,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
    });
  return next();
});

/**
 * Give this request a nonce for its scripts, and lock the page it gets down: scripts only
 * from this server or with that nonce, no frames, no caching, nothing sniffed.
 */
export const pageHeaders = createMiddleware().server(async ({ next }) => {
  const nonce = freshNonce();
  const result = await next({ context: { nonce } });
  const { headers } = result.response;
  if (headers.get("content-type")?.includes("text/html")) {
    headers.set("content-security-policy", pagePolicy(nonce));
    headers.set("x-frame-options", "DENY");
  }
  headers.set("x-content-type-options", "nosniff");
  headers.set("cache-control", "no-store");
  return result;
});
