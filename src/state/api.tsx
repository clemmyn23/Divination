// What a page can ask of the server, as an interface. Components reach the server only
// through this, so a test can hand them a fake and the real one stays out of the browser
// tests altogether (it lives in `server-api.ts`, beside the server functions it wraps).

import { type ReactNode, createContext, use } from "react";

import type { PageModel } from "../core/pipeline/model.ts";
import type { PageView, Answer as Taken, PostAnswer as Posted, Status } from "../server/runtime.ts";
import type { ReviewInput } from "../server/schemas.ts";

export type { PageModel, PageView, Status };

/** The server would not do it. 403: this page's token is not the server's, so the page is out of date. */
export interface Refusal {
  ok: false;
  code: 400 | 403 | 409 | 502;
  error: string;
}

/** What an action came to: the status as it now is, or why not. */
export type Answer = Extract<Taken, { ok: true }> | Refusal;

/** What posting a review came to. */
export type PostAnswer = Extract<Posted, { ok: true }> | Refusal;

export type PostRequest = ReviewInput;

/**
 * Every call resolves with what the server said. A call that got no answer at all
 * rejects: the server is not running.
 */
export interface Api {
  getStatus(): Promise<Status>;
  getView(): Promise<PageView>;
  setLive(on: boolean): Promise<Answer>;
  refresh(): Promise<Answer>;
  readNow(source: string): Promise<Answer>;
  setReads(source: string, on: boolean): Promise<Answer>;
  enrich(enricher: string, key: string, again: boolean): Promise<Answer>;
  stopEnrich(): Promise<Answer>;
  setDone(key: string, done: boolean): Promise<Answer>;
  fix(key: string): Promise<Answer>;
  stopFix(): Promise<Answer>;
  postReview(request: PostRequest): Promise<PostAnswer>;
}

const ApiContext = createContext<Api | null>(null);

export function ApiProvider({ api, children }: { api: Api; children: ReactNode }) {
  return <ApiContext value={api}>{children}</ApiContext>;
}

export function useApi(): Api {
  const api = use(ApiContext);
  if (api === null) {
    throw new Error("useApi needs an ApiProvider above it");
  }
  return api;
}
