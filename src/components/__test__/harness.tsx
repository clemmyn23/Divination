// What the component tests share: a stand-in for the server, an empty page to draw, and
// a way to draw a component inside everything it expects to find above it.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, Suspense } from "react";
import { afterEach, vi } from "vitest";
import { render } from "vitest-browser-react";

import {
  type Answer,
  type Api,
  ApiProvider,
  type PageView,
  type PostAnswer,
  type Status,
} from "../../state/api.tsx";
import { viewQuery } from "../../state/queries.ts";
import { ServerProvider } from "../../state/server.tsx";

/** A status: live, nothing running, nothing finished. */
export function status(over: Partial<Status> = {}): Status {
  return {
    live: true,
    nextTickAt: Date.parse("2026-11-25T03:15:00Z"),
    changedAt: 1,
    startedAt: 1,
    sources: [],
    feeds: [],
    job: null,
    lastJob: null,
    fix: null,
    ...over,
  };
}

/** An empty page, drawn from the data and by the server that `status()` describes. */
export function model(over: Partial<PageView> = {}): PageView {
  return {
    today: "Wednesday 25 November",
    attention: [],
    staleAttention: [],
    sections: [],
    feeds: [],
    drawnFrom: { changedAt: 1, startedAt: 1 },
    ...over,
  };
}

type Server = { status: Status | "down"; view: PageView; answer?: Answer; posted?: PostAnswer };

export interface FakeApi extends Api {
  /** Every call made, in order, apart from the polls. */
  calls: { name: keyof Api; args: unknown[] }[];
  /** How many times the status has been asked for. */
  polls(): number;
  /** Change what the server says from now on. "down" makes every call go unanswered. */
  set(next: Partial<Server>): void;
}

/** A server that answers from what it was told, and remembers what it was asked. */
export function fakeApi(start: Partial<Server> = {}): FakeApi {
  const server: Server = { status: status(), view: model(), ...start };
  const calls: FakeApi["calls"] = [];
  let polls = 0;
  const up = (): Status => {
    if (server.status === "down") {
      throw new TypeError("Failed to fetch");
    }
    return server.status;
  };
  const action =
    (name: keyof Api) =>
    async (...args: unknown[]): Promise<Answer> => {
      calls.push({ name, args });
      const now = up();
      return server.answer ?? { ok: true, status: now };
    };
  return {
    calls,
    polls: () => polls,
    set(next) {
      Object.assign(server, next);
    },
    async getStatus() {
      polls++;
      return up();
    },
    async getView() {
      up();
      return server.view;
    },
    setLive: action("setLive"),
    refresh: action("refresh"),
    readNow: action("readNow"),
    setReads: action("setReads"),
    enrich: action("enrich"),
    stopEnrich: action("stopEnrich"),
    setDone: action("setDone"),
    fix: action("fix"),
    stopFix: action("stopFix"),
    async postReview(request) {
      calls.push({ name: "postReview", args: [request] });
      up();
      return server.posted ?? { ok: true, posted: { comments: 0, inBody: 0 } };
    },
  };
}

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  sessionStorage.clear();
});

/**
 * Draw `ui` as the page would hold it: under a query client, a fake server and the
 * server's state, with the page model already loaded (as the route's loader leaves it)
 * and the clock held still. Resolves once the first poll has been answered.
 */
export async function renderPage(
  ui: ReactNode,
  /** `drawn` is the page as the route loaded it, when that is not what the server now says. */
  { drawn, ...start }: Partial<Server> & { drawn?: PageView } = {},
) {
  vi.useFakeTimers();
  const api = fakeApi(start);
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, networkMode: "always" },
      mutations: { retry: false, networkMode: "always" },
    },
  });
  client.setQueryData(viewQuery(api).queryKey, drawn ?? start.view ?? model());
  let reloads = 0;
  const wrap = (node: ReactNode) => (
    <QueryClientProvider client={client}>
      <ApiProvider api={api}>
        <Suspense fallback={null}>
          <ServerProvider
            reload={() => {
              reloads++;
            }}
          >
            {node}
          </ServerProvider>
        </Suspense>
      </ApiProvider>
    </QueryClientProvider>
  );
  const screen = await render(wrap(ui));
  // Move the held clock on, then let React finish what that set off. React schedules its
  // work on a message channel, which the held clock does not touch, so a turn of one is
  // waited out here; without it a test would look before the page had redrawn.
  const advance = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms);
    for (let turn = 0; turn < 3; turn++) {
      await new Promise<void>((resolve) => {
        const channel = new MessageChannel();
        channel.port1.addEventListener("message", () => resolve(), { once: true });
        channel.port1.start();
        channel.port2.postMessage(null);
      });
      await vi.advanceTimersByTimeAsync(0);
    }
  };
  await advance(0);
  /** Draw something else in the same place, under the same server. */
  const rerender = (node: ReactNode) => screen.rerender(wrap(node));
  return { screen, rerender, api, client, reloads: () => reloads, advance };
}
