import { createFileRoute } from "@tanstack/react-router";

import { type ActivityUpdate, sseEvent } from "../../server/activity.ts";
import { runtime } from "../../server/runtime.server.ts";

/**
 * The activity log as it is written: what has happened so far (or, for a page
 * reconnecting, what it missed), then every update until the page closes the connection.
 */
export const Route = createFileRoute("/api/activity/stream")({
  server: {
    handlers: {
      GET: ({ request }) => {
        const seen = Number(request.headers.get("last-event-id") ?? Number.NaN);
        const { activity } = runtime();
        const encoder = new TextEncoder();
        let stop = () => {};
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            const send = (update: ActivityUpdate) => {
              controller.enqueue(encoder.encode(sseEvent(update)));
            };
            // Something to send at once, so the page knows it is connected before there is anything to say.
            controller.enqueue(encoder.encode(": connected\n\n"));
            for (const line of Number.isFinite(seen)
              ? activity.linesAfter(seen)
              : activity.lines()) {
              send({ type: "line", line });
            }
            stop = activity.subscribe(send);
            request.signal.addEventListener("abort", () => {
              stop();
              try {
                controller.close();
              } catch {
                // Already closed from the other end.
              }
            });
          },
          cancel() {
            stop();
          },
        });
        return new Response(body, {
          headers: {
            "content-type": "text/event-stream; charset=utf-8",
            "cache-control": "no-store",
          },
        });
      },
    },
  },
});
