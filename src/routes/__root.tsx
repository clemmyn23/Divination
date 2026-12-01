import type { QueryClient } from "@tanstack/react-query";
import {
  HeadContent,
  Outlet,
  ScriptOnce,
  Scripts,
  createRootRouteWithContext,
} from "@tanstack/react-router";
import type { ReactNode } from "react";

import { getPageToken } from "../server/dashboard.functions.ts";
import { ApiProvider } from "../state/api.tsx";
import { serverApi } from "../state/server-api.ts";
import { ServerProvider } from "../state/server.tsx";
import { THEME_SCRIPT } from "../state/theme.ts";

import appCss from "../styles/app.css?url";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  // Only a page this server drew carries its token, and nothing acts without it.
  loader: async () => ({ token: await getPageToken() }),
  staleTime: Number.POSITIVE_INFINITY,
  head: ({ loaderData }) => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "divination-token", content: loaderData?.token ?? "" },
      { title: "Divination" },
    ],
    links: [{ rel: "stylesheet", href: appCss }],
  }),
  component: RootComponent,
});

function RootComponent() {
  return (
    <RootDocument>
      <ApiProvider api={serverApi}>
        <ServerProvider>
          <Outlet />
        </ServerProvider>
      </ApiProvider>
    </RootDocument>
  );
}

/** The HTML document every page is drawn into. */
function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
        {/* Before anything is drawn, so a saved theme never flashes the other one first. */}
        <ScriptOnce>{THEME_SCRIPT}</ScriptOnce>
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
