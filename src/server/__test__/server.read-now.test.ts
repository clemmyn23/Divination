import assert from "node:assert/strict";
import { test } from "node:test";

import { settle } from "../../../test/helpers.ts";
import { req, feeding } from "./server.harness.ts";

// One source read now, and choosing what Refresh now reads

test("a source's Read now has Claude read that source at once, whatever Refresh now is set to", async () => {
  const f = feeding({}, async () => ({ n: 1 })); // claudeReads.onRefresh is off
  assert.equal(
    (await f.app.handle(req("POST", "/api/feed", { body: '{"source":"fake"}' }))).status,
    202,
  );
  await settle();
  assert.equal(f.asked(), 1);
  const status = JSON.parse((await f.app.handle(req("GET", "/api/status"))).body);
  assert.deepEqual([status.lastJob.name, status.lastJob.ok], ["feed:fake", true]);
});

test("Read now is refused for a source Claude cannot read, for nonsense, and without the token", async () => {
  const f = feeding({ fake: { transport: "api" } }, async () => ({ n: 1 }));
  assert.equal(
    (await f.app.handle(req("POST", "/api/feed", { body: '{"source":"fake"}' }))).status,
    400,
  );
  assert.equal(
    (await f.app.handle(req("POST", "/api/feed", { body: '{"source":"nope"}' }))).status,
    400,
  );
  assert.equal(
    (await f.app.handle(req("POST", "/api/feed", { body: '{"source":7}' }))).status,
    400,
  );
  assert.equal(
    (
      await f.app.handle(
        req("POST", "/api/feed", {
          body: '{"source":"fake"}',
          headers: { "x-divination-token": "wrong" },
        }),
      )
    ).status,
    403,
  );
  assert.equal(f.asked(), 0);
});

test("Read now waits its turn: it is refused while another job runs", async () => {
  let release = () => {};
  const f = feeding({}, () => new Promise((resolve) => (release = () => resolve({ n: 1 }))));
  assert.equal(
    (await f.app.handle(req("POST", "/api/feed", { body: '{"source":"fake"}' }))).status,
    202,
  );
  await settle();
  assert.equal(
    (await f.app.handle(req("POST", "/api/feed", { body: '{"source":"fake"}' }))).status,
    409,
  );
  release();
  await settle();
});

test("the status lists the sources Claude can read, with what Refresh now and the timer do for each", async () => {
  const f = feeding({ claudeReads: { onRefresh: true, everyMinutes: { fake: 30 } } }, async () => ({
    n: 1,
  }));
  const status = JSON.parse((await f.app.handle(req("GET", "/api/status"))).body);
  assert.deepEqual(status.feeds, [
    { id: "fake", title: "Fake", onRefresh: true, everyMinutes: 30 },
  ]);
  // A source that is fetched, not read by Claude, is not one of them.
  const fetched = feeding({ fake: { transport: "api" } }, async () => ({ n: 1 }));
  assert.deepEqual(
    JSON.parse((await fetched.app.handle(req("GET", "/api/status"))).body).feeds,
    [],
  );
});

test("I can switch a source off for Refresh now from the page, and back on", async () => {
  const f = feeding({ claudeReads: { onRefresh: true, throttleMinutes: 0 } }, async () => ({
    n: 1,
  }));
  const off = await f.app.handle(
    req("POST", "/api/reads", { body: '{"source":"fake","on":false}' }),
  );
  assert.equal(off.status, 200);
  assert.equal(JSON.parse(off.body).feeds[0].onRefresh, false);
  await f.app.handle(req("POST", "/api/tick"));
  await settle();
  assert.equal(f.asked(), 0);

  await f.app.handle(req("POST", "/api/reads", { body: '{"source":"fake","on":true}' }));
  await f.app.handle(req("POST", "/api/tick"));
  await settle();
  assert.equal(f.asked(), 1);

  assert.equal(
    (await f.app.handle(req("POST", "/api/reads", { body: '{"source":"fake","on":"yes"}' })))
      .status,
    400,
  );
  assert.equal(
    (await f.app.handle(req("POST", "/api/reads", { body: '{"source":"nope","on":true}' }))).status,
    400,
  );
  assert.equal((await f.app.handle(req("GET", "/api/reads"))).status, 405);
});
