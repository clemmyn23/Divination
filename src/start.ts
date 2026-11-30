// Middleware that runs for everything Start itself answers: pages, server routes and
// server functions. The built server hands out the files in `.output/public` (the page's
// own scripts and styles) before Start is asked, so nothing private may ever be put there.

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
