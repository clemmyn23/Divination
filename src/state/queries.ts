import { queryOptions } from "@tanstack/react-query";

import type { Api } from "./api.tsx";

/** How often the page asks how things stand, and how often while something is running. */
export const POLL_MS = 3000;
export const FAST_POLL_MS = 1000;

/**
 * The server's status: polled, faster while a job runs so progress is seen as it
 * happens. It keeps asking in a background tab too, so the tab's icon stays true.
 */
export const statusQuery = (api: Api) =>
  queryOptions({
    queryKey: ["status"] as const,
    queryFn: () => api.getStatus(),
    refetchInterval: (query) => (query.state.data?.job ? FAST_POLL_MS : POLL_MS),
    refetchIntervalInBackground: true,
    // A status is never served from memory: every poll is a fresh question.
    staleTime: 0,
    gcTime: Number.POSITIVE_INFINITY,
  });

/**
 * The page as data. Loaded once, by the route, and asked for again only when the status
 * says that what the page shows has changed.
 */
export const viewQuery = (api: Api) =>
  queryOptions({
    queryKey: ["view"] as const,
    queryFn: () => api.getView(),
    staleTime: Number.POSITIVE_INFINITY,
  });
