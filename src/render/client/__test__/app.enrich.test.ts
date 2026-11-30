import assert from "node:assert/strict";
import { test } from "node:test";

import { LIVE, page, type Status } from "./app.harness.ts";

// LLM buttons

test("a sparkle button asks the server for exactly that item and shows it is working", async () => {
  const p = page(null);
  await p.finishParsing();
  await p.click(p.draft);
  assert.deepEqual(p.posts(), [
    {
      url: "/api/enrich",
      method: "POST",
      headers: { "content-type": "application/json", "x-divination-token": "tok" },
      body: { enricher: "pr-review", key: "o/r#1@aaa111" },
    },
  ]);
  assert.equal(p.draft.textContent, "Asking Claude…");
  assert.equal(p.draft.disabled, true);
});

test("a rerun button asks for the same item again", async () => {
  const p = page(null);
  await p.finishParsing();
  p.draft.textContent = "Rerun review";
  p.draft.dataset.again = "";
  await p.click(p.draft);
  assert.deepEqual(p.posts()[0].body, { enricher: "pr-review", key: "o/r#1@aaa111", again: true });
  assert.equal(p.draft.textContent, "Asking Claude…");
});

test("nothing asks for enrichment unless a sparkle button is pressed", async () => {
  const p = page(null);
  await p.finishParsing();
  await p.poll();
  await p.poll();
  await p.click(p.refreshNow);
  await p.click(p.liveToggle);
  await p.click(p.toggle);
  assert.ok(!p.server.requests.some((r) => r.url === "/api/enrich"));
});

test("when the server is busy the button says so and can be pressed again", async () => {
  const p = page(null);
  await p.finishParsing();
  p.server.postStatus = 409;
  await p.click(p.draft);
  assert.equal(p.liveStatus.textContent, "busy, try again in a moment");
  assert.deepEqual([p.draft.textContent, p.draft.disabled], ["Draft review", false]);
});

const ASKING: Status = { ...LIVE, job: { name: "enrich:pr-review:o/r#1@aaa111", startedAt: 1 } };

test("while Claude works for a sparkle button, that button stops it and the other sparkle buttons wait", async () => {
  const p = page(null);
  await p.finishParsing();
  p.server.status = ASKING; // what the server answers the press with
  await p.click(p.draft);
  assert.deepEqual(
    [p.draft.textContent, p.draft.disabled, "stop" in p.draft.dataset],
    ["Stop", false, true],
  );
  assert.deepEqual(
    [p.summarise.textContent, p.summarise.disabled, "stop" in p.summarise.dataset],
    ["Summarise threads", true, false],
  );
  assert.equal(p.liveStatus.textContent, "asking Claude…");

  await p.click(p.draft);
  assert.deepEqual(
    p.posts().map((r) => [r.url, r.body]),
    [
      ["/api/enrich", { enricher: "pr-review", key: "o/r#1@aaa111" }],
      ["/api/enrich/stop", {}],
    ],
  );
  assert.deepEqual([p.draft.textContent, p.draft.disabled], ["Stopping…", true]);
  await p.poll(); // still on its way out
  assert.deepEqual([p.draft.textContent, p.draft.disabled], ["Stopping…", true]);

  // When it is over the button is itself again, and so are the others.
  p.server.status = { ...LIVE, lastJob: { name: ASKING.job!.name, ok: true, finishedAt: 9 } };
  await p.poll();
  assert.deepEqual(
    [p.draft.textContent, p.draft.disabled, "stop" in p.draft.dataset],
    ["Draft review", false, false],
  );
  assert.equal(p.summarise.disabled, false);
});

test("a page that did not start the call can stop it too, and a stop the server refuses can be pressed again", async () => {
  const p = page(null, { status: ASKING });
  await p.finishParsing();
  assert.deepEqual([p.draft.textContent, p.draft.disabled], ["Stop", false]);

  p.server.postStatus = 409;
  await p.click(p.draft);
  assert.deepEqual(
    p.posts().map((r) => r.url),
    ["/api/enrich/stop"],
  );
  assert.deepEqual([p.draft.textContent, p.draft.disabled], ["Stop", false]);

  // The call ran to its end without being stopped: the button is itself again.
  p.server.status = { ...LIVE, lastJob: { name: ASKING.job!.name, ok: true, finishedAt: 9 } };
  await p.poll();
  assert.deepEqual([p.draft.textContent, p.draft.disabled], ["Draft review", false]);
});

test("a call for another item, or a refresh, turns no button into Stop", async () => {
  const other = page(null, {
    status: { ...LIVE, job: { name: "enrich:pr-review:o/r#2@bbb222", startedAt: 1 } },
  });
  await other.finishParsing();
  assert.deepEqual([other.draft.textContent, other.draft.disabled], ["Draft review", true]);
  const refresh = page(null, { status: { ...LIVE, job: { name: "tick", startedAt: 1 } } });
  await refresh.finishParsing();
  assert.deepEqual([refresh.draft.textContent, refresh.draft.disabled], ["Draft review", true]);
});
