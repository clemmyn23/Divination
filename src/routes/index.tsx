import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { Dashboard, type Dialogs } from "../components/shell/Dashboard.tsx";
import { faviconHref } from "../shared/favicon.ts";
import { viewQuery } from "../state/queries.ts";
import { serverApi } from "../state/server-api.ts";

/**
 * Which dialog is open is in the address bar, so a reload brings it back and Back closes
 * it. A value that makes no sense is dropped, not refused: the page still opens.
 */
const search = z.object({
  dialog: z.enum(["log", "options"]).optional().catch(undefined),
  /** The review key of the open review. */
  review: z.string().max(300).optional().catch(undefined),
});

export const Route = createFileRoute("/")({
  validateSearch: search,
  // The page as data, loaded before anything is drawn and handed to the browser with the page.
  loader: async ({ context }) => {
    const view = await context.queryClient.ensureQueryData(viewQuery(serverApi));
    return { needsYou: view.attention.length };
  },
  head: ({ loaderData }) => ({
    links: [{ rel: "icon", type: "image/svg+xml", href: faviconHref(loaderData?.needsYou ?? 0) }],
  }),
  component: DashboardRoute,
});

function DashboardRoute() {
  const { dialog, review } = Route.useSearch();
  const navigate = Route.useNavigate();
  const dialogs: Dialogs = {
    log: dialog === "log",
    options: dialog === "options",
    review,
    open: (next) => void navigate({ search: next }),
    close: () => void navigate({ search: {}, replace: true }),
  };
  return <Dashboard dialogs={dialogs} />;
}
