import assert from "node:assert/strict";
import { test } from "node:test";

import { settle } from "../../../test/helpers.ts";
import { app, runs, req, json } from "./server.harness.ts";

// Activity: what a refresh or a Claude call is doing, and what it did

test("a refresh shows each source's progress in status and leaves a story in the activity log", async () => {
  assert.equal((await json(req("POST", "/api/tick"))).status, 202);
  await settle();
  const { body } = await json(req("GET", "/api/status"));
  assert.equal(body.sources[0].state, "ok");
  assert.equal(typeof body.sources[0].ms, "number");

  const log = await json(req("GET", "/api/activity"));
  assert.equal(log.status, 200);
  const texts = log.body.lines.map((l: { text: string }) => l.text);
  assert.equal(texts[0], "Refresh started (Refresh now)");
  assert.ok(texts.includes("Fake: reading…"));
  assert.ok(texts.some((t: string) => t.startsWith("Fake: ok in ")));
  assert.ok(texts.some((t: string) => t.startsWith("Refresh finished in ")));
  assert.ok(
    log.body.lines.every(
      (l: { at: number; level: string }) =>
        typeof l.at === "number" && ["info", "error"].includes(l.level),
    ),
  );
});

test("a press that asks again reruns an item that was already done, and anything but true or false is refused", async () => {
  await app.handle(req("POST", "/api/enrich", { body: '{"enricher":"fake-enricher","key":"a"}' }));
  await settle();
  const before = runs.length;
  assert.equal(
    (
      await app.handle(
        req("POST", "/api/enrich", { body: '{"enricher":"fake-enricher","key":"a"}' }),
      )
    ).status,
    202,
  );
  await settle();
  assert.equal(runs.length, before); // done already: nothing is sent

  assert.equal(
    (
      await app.handle(
        req("POST", "/api/enrich", { body: '{"enricher":"fake-enricher","key":"a","again":true}' }),
      )
    ).status,
    202,
  );
  await settle();
  assert.equal(runs.length, before + 1);

  assert.equal(
    (
      await app.handle(
        req("POST", "/api/enrich", {
          body: '{"enricher":"fake-enricher","key":"a","again":"yes"}',
        }),
      )
    ).status,
    400,
  );
});

test("asking for enrichment is in the activity log, and the log needs the right host but no token", async () => {
  await json(
    req("POST", "/api/enrich", { body: JSON.stringify({ enricher: "fake-enricher", key: "a" }) }),
  );
  await settle();
  const log = await json(req("GET", "/api/activity"));
  assert.ok(
    log.body.lines.some(
      (l: { text: string }) => l.text === "Asked for fake-enricher on a (1 item)",
    ),
  );
  assert.equal(
    (await app.handle(req("GET", "/api/activity", { headers: { host: "evil.example" } }))).status,
    403,
  );
  assert.equal((await app.handle(req("POST", "/api/activity"))).status, 405);
});
