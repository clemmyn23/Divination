// Middleware that runs for everything the app serves: pages, server routes and server
// functions alike.

import { createCsrfMiddleware, createStart } from "@tanstack/react-start";

import { ownHostOnly, pageHeaders } from "./server/middleware.ts";

export const startInstance = createStart(() => ({
  requestMiddleware: [
    ownHostOnly,
    pageHeaders,
    // A server function is only called by this app's own pages. Start adds this check by
    // itself only when there is no start.ts, so it is named here.
    createCsrfMiddleware({ filter: (ctx) => ctx.handlerType === "serverFn" }),
  ],
}));
