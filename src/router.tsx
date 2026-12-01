import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import { createIsomorphicFn, getGlobalStartContext } from "@tanstack/react-start";

import { routeTree } from "./routeTree.gen.ts";

/**
 * The nonce this page's scripts must carry. On the server it is the one the request was
 * given by `pageHeaders`; in the browser it is read back from the page, so that a script
 * added later carries it too.
 */
const pageNonce = createIsomorphicFn()
  .server((): string | undefined => {
    try {
      return getGlobalStartContext()?.nonce;
    } catch {
      return undefined; // built outside a request: there is no response to carry a nonce
    }
  })
  .client(
    (): string | undefined =>
      document.querySelector('meta[property="csp-nonce"]')?.getAttribute("content") ?? undefined,
  );

/** A router, and the query client its routes load data through. One per request on the server. */
export function getRouter() {
  const queryClient = new QueryClient({
    defaultOptions: {
      // The server is on this machine: being "offline" says nothing about reaching it.
      queries: { networkMode: "always", retry: false },
      mutations: { networkMode: "always", retry: false },
    },
  });
  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultNotFoundComponent: () => <p>Not found</p>,
    ssr: { nonce: pageNonce() },
  });
  setupRouterSsrQueryIntegration({ router, queryClient });
  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
