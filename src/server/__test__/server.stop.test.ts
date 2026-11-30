import assert from "node:assert/strict";
import { test } from "node:test";

import { contextWith, fakeTimers, settle, sourceWith } from "../../../test/helpers.ts";
import type { Enricher } from "../../core/pipeline/types.ts";
import type { Context } from "../../core/platform/types.ts";
import { createApp } from "../server.ts";
import { req, fixApp } from "./server.harness.ts";

// ---- Stopping a Claude call a sparkle button started ----

/** An app whose enricher runs a program that only ends when it is stopped, as a long Claude run would. */
function askingApp() {
  const signals: (AbortSignal | undefined)[] = [];
  const stoppable: Context["exec"] = (_cmd, _args, opts) =>
    new Promise((resolve) => {
      signals.push(opts?.signal);
      const stopped = () => resolve({ code: 130, stdout: "", stderr: "" });
      if (opts?.signal?.aborted) {
        stopped();
      } else {
        opts?.signal?.addEventListener("abort", stopped);
      }
    });
  const c = contextWith({ sources: ["fake"] }, { exec: stoppable });
  const asker: Enricher<unknown> = {
    id: "asker",
    items: () => [{ key: "a", hash: "asker-a", input: 1 }],
    run: async (_items, inner) => {
      const res = await inner.exec("claude", ["-p"]);
      if (res.code !== 0) {
        throw new Error("claude was stopped");
      }
      return { a: "out-a" };
    },
  };
  const asking = createApp(
    c,
    [{ ...sourceWith(c, asker), enrichers: [asker] }],
    "tok",
    fakeTimers(),
  );
  const post = async (path: string, body = "") => {
    const res = await asking.handle(req("POST", path, { body }));
    return { status: res.status, body: JSON.parse(res.body) };
  };
  return { app: asking, signals, post };
}

test("a Claude call a sparkle button started can be stopped: its program is told to stop, and that is not a failure", async () => {
  const a = askingApp();
  assert.equal((await a.post("/api/enrich", '{"enricher":"asker","key":"a"}')).status, 202);
  await settle();
  assert.equal(a.signals[0]!.aborted, false);

  assert.equal((await a.post("/api/enrich/stop")).status, 200);
  assert.equal(a.signals[0]!.aborted, true);
  await settle();
  const status = a.app.status();
  assert.deepEqual(
    [status.job, status.lastJob?.name, status.lastJob?.ok],
    [null, "enrich:asker:a", true],
  );
  const lines = JSON.parse((await a.app.handle(req("GET", "/api/activity"))).body).lines.map(
    (l: { text: string }) => l.text,
  );
  assert.ok(lines.includes("Stopped asking for asker on a"));

  // Nothing was kept for the item, so the next press asks again, and can be stopped again.
  assert.equal((await a.post("/api/enrich", '{"enricher":"asker","key":"a"}')).status, 202);
  await settle();
  assert.deepEqual(
    a.signals.map((s) => s!.aborted),
    [true, false],
  );
  assert.equal((await a.post("/api/enrich/stop")).status, 200);
  await settle();
});

test("stopping needs the page's token, and there must be a Claude call from a sparkle button to stop", async () => {
  const a = askingApp();
  assert.equal((await a.post("/api/enrich/stop")).status, 409); // nothing is running
  await a.post("/api/enrich", '{"enricher":"asker","key":"a"}');
  await settle();
  const noToken = await a.app.handle(
    req("POST", "/api/enrich/stop", { headers: { "x-divination-token": "wrong" } }),
  );
  assert.equal(noToken.status, 403);
  assert.equal(a.signals[0]!.aborted, false);
  await a.post("/api/enrich/stop");
  await settle();

  // A fix in hand is never cut short, and neither is a refresh.
  const f = fixApp();
  await f.post("/api/fix", '{"key":"o/r#8"}');
  await settle();
  assert.equal((await f.post("/api/enrich/stop")).status, 409);
  await f.letGo();
});
