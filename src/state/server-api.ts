// The server functions, as the Api the page's components use. Kept apart from `api.tsx`
// because this file pulls in the server functions, and with them their server-side code.

import {
  enrich,
  fix,
  getStatus,
  getView,
  postReview,
  readNow,
  refresh,
  setDone,
  setLive,
  setReads,
  stopEnrich,
  stopFix,
} from "../server/dashboard.functions.ts";
import type { Api, Refusal } from "./api.tsx";

/**
 * Make a call. A call the server answered with an error (what was sent did not fit its
 * schema, say) becomes a refusal the page can word. A call that got no answer at all is
 * left to reject: that is the server not running, which the page handles differently.
 */
async function call<T>(send: () => Promise<T>): Promise<T | Refusal> {
  try {
    return await send();
  } catch (e) {
    if (e instanceof TypeError) {
      throw e; // fetch could not reach the server
    }
    return { ok: false, code: 400, error: e instanceof Error ? e.message : String(e) };
  }
}

export const serverApi: Api = {
  getStatus: () => getStatus(),
  getView: () => getView(),
  setLive: (on) => call(() => setLive({ data: { on } })),
  refresh: () => call(() => refresh()),
  readNow: (source) => call(() => readNow({ data: { source } })),
  setReads: (source, on) => call(() => setReads({ data: { source, on } })),
  enrich: (enricher, key, again) =>
    call(() => enrich({ data: { enricher, key, ...(again ? { again } : {}) } })),
  stopEnrich: () => call(() => stopEnrich()),
  setDone: (key, done) => call(() => setDone({ data: { key, done } })),
  fix: (key) => call(() => fix({ data: { key } })),
  stopFix: () => call(() => stopFix()),
  postReview: (request) => call(() => postReview({ data: request })),
};
