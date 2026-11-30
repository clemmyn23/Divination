import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { createServer } from "node:http";

import type { Source } from "../core/pipeline/types.ts";
import type { Context } from "../core/platform/types.ts";
import { errorMessage } from "../core/util/text.ts";
import { pageHtml, renderSite } from "../render/site.ts";
import type { fixOne } from "../sources/github/fix/run.ts";
import type { postReview } from "../sources/github/review/post.ts";
import type { ActivityUpdate } from "./activity.ts";
import type { Timers } from "./live.ts";
import { type Answer, createRuntime } from "./runtime.ts";

const MAX_BODY = 10_000;
/** A review's notes are paragraphs, not fields: the one route that posts them takes a larger body. */
const REVIEW_PATH = "/api/review/post";
const MAX_REVIEW_BODY = 200_000;
const maxBody = (path: string) => (path === REVIEW_PATH ? MAX_REVIEW_BODY : MAX_BODY);
const TOKEN_PLACEHOLDER = "__DIVINATION_TOKEN__";

/**
 * The page is self-contained: it may run the one script it carries (named by its hash, so
 * nothing injected into the page could run), use its own inline styles and talk to this
 * server, and nothing else. It may not be shown inside a frame on another page.
 */
function pagePolicy(html: string): string {
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
  const hash = createHash("sha256").update(script).digest("base64");
  return `default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-${hash}'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
}

export interface AppRequest {
  method: string;
  path: string;
  headers: Record<string, string | undefined>;
  body: string;
}

export interface AppResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
  /**
   * For an answer that stays open: called once the headers are sent, with a function that
   * writes to the page. It returns a function to call when the page goes away.
   */
  stream?: (write: (chunk: string) => void) => () => void;
}

/** One update in the form a page's EventSource reads. Only a whole line carries an id to resume from. */
function sseEvent(update: ActivityUpdate): string {
  if (update.type === "line") {
    return `event: line\nid: ${update.line.id}\ndata: ${JSON.stringify(update.line)}\n\n`;
  }
  return `event: more\ndata: ${JSON.stringify({ id: update.id, text: update.text })}\n\n`;
}

const json = (status: number, value: unknown): AppResponse => ({
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  body: JSON.stringify(value),
});
const refuse = (status: number, error: string) => json(status, { error });

const ROUTES: Record<string, "GET" | "POST"> = {
  "/": "GET",
  "/api/status": "GET",
  "/api/activity": "GET",
  "/api/activity/stream": "GET",
  "/api/live": "POST",
  "/api/tick": "POST",
  "/api/feed": "POST",
  "/api/reads": "POST",
  "/api/enrich": "POST",
  "/api/enrich/stop": "POST",
  "/api/done": "POST",
  "/api/fix": "POST",
  "/api/fix/stop": "POST",
  [REVIEW_PATH]: "POST",
};

/**
 * The local page server, as a function from request to response.
 *
 * It serves the page and passes everything else to a runtime, which holds the state and
 * does the work (see `runtime.ts`). What is left here is what belongs to HTTP: it answers
 * only requests addressed to its own loopback address, only acts on a POST that carries
 * the token it put in the page, and reads a request's body.
 */
export function createApp(
  base: Context,
  sources: Source<any>[],
  token: string,
  timers?: Timers,
  deps: { fix?: typeof fixOne; post?: typeof postReview } = {},
) {
  const runtime = createRuntime(base, sources, timers, deps);
  const { ctx, activity, live, status } = runtime;
  const port = ctx.config.server.port;
  const ownHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);

  /** What the runtime said, as a response: 202 when a job was started, 200 otherwise. */
  const answer = (said: Answer): AppResponse =>
    said.ok ? json(said.started ? 202 : 200, said.status) : refuse(said.code, said.error);

  async function handle(req: AppRequest): Promise<AppResponse> {
    if (!ownHosts.has(req.headers.host ?? "")) {
      return refuse(403, "wrong host");
    }

    const method = ROUTES[req.path];
    if (method === undefined) {
      return refuse(404, "not found");
    }
    if (req.method !== method) {
      return refuse(405, "method not allowed");
    }

    if (req.method === "POST") {
      if (token === "" || req.headers["x-divination-token"] !== token) {
        return refuse(403, "missing or wrong token");
      }
    }

    let body: unknown = {};
    if (req.method === "POST" && req.body !== "") {
      if (req.body.length > maxBody(req.path)) {
        return refuse(400, "body too large");
      }
      try {
        body = JSON.parse(req.body);
      } catch {
        return refuse(400, "body must be JSON");
      }
      if (typeof body !== "object" || body === null) {
        return refuse(400, "body must be a JSON object");
      }
    }
    const fields = body as Record<string, unknown>;

    switch (req.path) {
      case "/": {
        if (!existsSync(ctx.paths.site)) {
          renderSite(ctx, sources);
        }
        // Drawn afresh for each visit, so its date and what it calls stale are true now,
        // not when a refresh last ran. The page file is left alone: rewriting it here
        // would make every other open tab reload.
        const html = pageHtml(ctx, sources);
        return {
          status: 200,
          headers: {
            "content-type": "text/html; charset=utf-8",
            "cache-control": "no-store",
            "content-security-policy": pagePolicy(html),
            "x-content-type-options": "nosniff",
            "x-frame-options": "DENY",
          },
          body: html.replaceAll(TOKEN_PLACEHOLDER, token),
        };
      }

      case "/api/status":
        return json(200, status());

      case "/api/activity":
        return json(200, { lines: activity.lines() });

      // The log as it is written: what has happened so far (or, for a page reconnecting,
      // what it missed), then every update until the page closes the connection.
      case "/api/activity/stream": {
        const seen = Number(req.headers["last-event-id"] ?? Number.NaN);
        return {
          status: 200,
          headers: {
            "content-type": "text/event-stream; charset=utf-8",
            "cache-control": "no-store",
          },
          body: "",
          stream(write) {
            const send = (update: ActivityUpdate) => write(sseEvent(update));
            for (const line of Number.isFinite(seen)
              ? activity.linesAfter(seen)
              : activity.lines()) {
              send({ type: "line", line });
            }
            return activity.subscribe(send);
          },
        };
      }

      case "/api/live":
        return answer(runtime.setLive(fields.on));
      case "/api/tick":
        return answer(runtime.refresh());
      case "/api/feed":
        return answer(runtime.readNow(fields.source));
      case "/api/reads":
        return answer(runtime.setReads(fields.source, fields.on));
      case "/api/done":
        return answer(runtime.setDone(fields.key, fields.done));
      case "/api/enrich":
        return answer(runtime.enrich(fields.enricher, fields.key, fields.again));
      case "/api/enrich/stop":
        return answer(runtime.stopEnrich());
      case "/api/fix":
        return answer(runtime.fix(fields.key));
      case "/api/fix/stop":
        return answer(runtime.stopFix());

      case REVIEW_PATH: {
        const said = await runtime.postReview(fields);
        return said.ok ? json(200, said.posted) : refuse(said.code, said.error);
      }
    }
    return refuse(404, "not found");
  }

  return { handle, live, status, busy: runtime.busy, runtime };
}

/** Put the app on `127.0.0.1` only. Resolves once it is listening. */
export function listen(
  app: { handle(req: AppRequest): Promise<AppResponse> },
  port: number,
): Promise<() => void> {
  const server = createServer((req, res) => {
    let body = "";
    let tooLarge = false;
    req.setEncoding("utf8");
    req.on("data", (chunk: string) => {
      if (body.length + chunk.length > maxBody((req.url ?? "/").split("?")[0])) {
        tooLarge = true;
      } else {
        body += chunk;
      }
    });
    req.on("end", async () => {
      let out: AppResponse;
      try {
        out = await app.handle({
          method: req.method ?? "GET",
          path: (req.url ?? "/").split("?")[0],
          headers: req.headers as Record<string, string | undefined>,
          body: tooLarge ? "x".repeat(MAX_REVIEW_BODY + 1) : body,
        });
      } catch (e) {
        out = refuse(500, errorMessage(e));
      }
      res.writeHead(out.status, out.headers);
      if (out.stream === undefined) {
        res.end(out.body);
        return;
      }
      res.flushHeaders(); // the page should know it is connected before there is anything to say
      const stop = out.stream((chunk) => res.write(chunk));
      res.on("close", stop);
    });
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve(() => server.close()));
  });
}
