// What a page can ask of the server, as server functions. Each one checks what it was
// sent against a schema and passes it to the runtime; nothing else happens here. The ones
// that change something also require the page's token.

import { createServerFn } from "@tanstack/react-start";

import { withToken } from "./middleware.ts";
import { pageToken, runtime } from "./runtime.server.ts";
import {
  doneInput,
  enrichInput,
  fixInput,
  liveInput,
  readsInput,
  reviewInput,
  sourceInput,
} from "./schemas.ts";

/** The answer to a call that did not carry this server's token. */
const NO_TOKEN = { ok: false, code: 403, error: "missing or wrong token" } as const;

/** Do it if the call carried the page's token; say no if it did not. */
const guarded = <T>(context: { trusted: boolean }, act: () => T) =>
  context.trusted ? act() : NO_TOKEN;

// ---- Reading: no token needed, as for the page itself ----

/** The token to put in the page. Only a page this server drew, or its own script, can read it. */
export const getPageToken = createServerFn().handler(() => pageToken());

/** The timer, the jobs and each source's state: what the page polls. */
export const getStatus = createServerFn().handler(() => runtime().status());

/** The page as data. */
export const getView = createServerFn().handler(() => runtime().view());

// ---- Acting: every one of these needs the token ----

/** Start or pause the live timer. */
export const setLive = createServerFn({ method: "POST" })
  .middleware([withToken])
  .validator(liveInput)
  .handler(({ data, context }) => guarded(context, () => runtime().setLive(data.on)));

/** Refresh now. */
export const refresh = createServerFn({ method: "POST" })
  .middleware([withToken])
  .handler(({ context }) => guarded(context, () => runtime().refresh()));

/** A source's Read now button: Claude reads that one source. */
export const readNow = createServerFn({ method: "POST" })
  .middleware([withToken])
  .validator(sourceInput)
  .handler(({ data, context }) => guarded(context, () => runtime().readNow(data.source)));

/** Whether Refresh now has Claude read a source. */
export const setReads = createServerFn({ method: "POST" })
  .middleware([withToken])
  .validator(readsInput)
  .handler(({ data, context }) => guarded(context, () => runtime().setReads(data.source, data.on)));

/** A sparkle button: an LLM call for a draft or a summary. */
export const enrich = createServerFn({ method: "POST" })
  .middleware([withToken])
  .validator(enrichInput)
  .handler(({ data, context }) =>
    guarded(context, () => runtime().enrich(data.enricher, data.key, data.again)),
  );

/** Stop the Claude call a sparkle button started. */
export const stopEnrich = createServerFn({ method: "POST" })
  .middleware([withToken])
  .handler(({ context }) => guarded(context, () => runtime().stopEnrich()));

/** Tick a line off, or take the tick back. */
export const setDone = createServerFn({ method: "POST" })
  .middleware([withToken])
  .validator(doneInput)
  .handler(({ data, context }) => guarded(context, () => runtime().setDone(data.key, data.done)));

/** The Fix button: one of my PRs, or all that can be fixed. Pushes a commit to that PR's branch. */
export const fix = createServerFn({ method: "POST" })
  .middleware([withToken])
  .validator(fixInput)
  .handler(({ data, context }) => guarded(context, () => runtime().fix(data.key)));

/** Stop a Fix all after the PR it is on. */
export const stopFix = createServerFn({ method: "POST" })
  .middleware([withToken])
  .handler(({ context }) => guarded(context, () => runtime().stopFix()));

/** The Post button in a drafted review's dialog: posts that review to its PR, under my name. */
export const postReview = createServerFn({ method: "POST" })
  .middleware([withToken])
  .validator(reviewInput)
  .handler(({ data, context }) => guarded(context, () => runtime().postReview(data)));
