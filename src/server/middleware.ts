// What every request passes through before the app sees it. The decisions are in
// `guard.ts`; this file only wires them into Start.

import { createMiddleware, createServerOnlyFn } from "@tanstack/react-start";
import { getRequestHeader, getRequestIP } from "@tanstack/react-start/server";

import { isLoopbackAddress, isOwnHost, isTooLarge, pagePolicy, tokenMatches } from "./guard.ts";
import { pageToken } from "./runtime.server.ts";

const TOKEN_HEADER = "x-divination-token";

const refused = (error: string, status = 403) =>
  new Response(JSON.stringify({ error }), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

/** Sixteen random bytes as base64: a nonce for one response's scripts. */
function freshNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCodePoint(...bytes));
}

/**
 * Answer only requests that come from this machine and are addressed to it by its own
 * name. A page on another site that has pointed its own name here still sends that name,
 * and gets nothing; so does another machine, if the server was ever started listening on
 * more than `127.0.0.1`.
 */
export const ownHostOnly = createMiddleware().server(({ request, next }) => {
  // A request whose sender is not known is refused with the rest: both the dev server and
  // the built one say where a request came from.
  if (!isLoopbackAddress(getRequestIP())) {
    return refused("not this machine");
  }
  if (!isOwnHost(request.headers.get("host"))) {
    return refused("wrong host");
  }
  if (isTooLarge(request.headers.get("content-length"))) {
    return refused("too much to read", 413);
  }
  return next();
});

/** Put the security headers on a response, or on a copy of it when its own cannot be changed. */
function locked(response: Response, nonce: string): Response {
  const lock = (headers: Headers) => {
    headers.set("content-security-policy", pagePolicy(nonce));
    headers.set("x-frame-options", "DENY");
    headers.set("x-content-type-options", "nosniff");
    headers.set("cache-control", "no-store");
  };
  try {
    lock(response.headers);
    return response;
  } catch {
    // A redirect made with Response.redirect(), or an answer passed through from a fetch.
    const copy = new Response(response.body, response);
    lock(copy.headers);
    return copy;
  }
}

/**
 * Give this request a nonce for its scripts, and lock down whatever it is answered with:
 * scripts only from this server or with that nonce, no frames, no caching, nothing
 * sniffed. Every answer gets the policy, not only pages: an answer of another kind that a
 * browser chose to draw would otherwise be drawn with none.
 */
export const pageHeaders = createMiddleware().server(async ({ next }) => {
  const nonce = freshNonce();
  const result = await next({ context: { nonce } });
  return { ...result, response: locked(result.response, nonce) };
});

/** The token this page was drawn with, read back from its head. There is none on the server. */
const tokenInPage = (): string =>
  typeof document === "undefined"
    ? ""
    : (document.querySelector('meta[name="divination-token"]')?.getAttribute("content") ?? "");

/**
 * For every server function that changes something: in the browser, it sends the page's
 * token with the call. Each of those functions then checks it with `carriesToken`.
 */
export const withToken = createMiddleware({ type: "function" }).client(({ next }) =>
  next({ headers: { [TOKEN_HEADER]: tokenInPage() } }),
);

/**
 * True when the request in hand carries this server's token: only a page this server
 * drew can act. Read from the request itself each time, not from anything a middleware
 * or a caller said about it. Server-only: the build leaves its body out of the browser.
 */
export const carriesToken = createServerOnlyFn((): boolean =>
  tokenMatches(getRequestHeader(TOKEN_HEADER), pageToken()),
);
