import assert from "node:assert/strict";
import { test } from "node:test";

import { fakeSource, item, ok, view } from "../../../../test/helpers.ts";
import { pageModel } from "../model.ts";

test("the refresh options list each source Claude reads, with what the timer does with it", () => {
  const read = fakeSource({ id: "fake", title: "Fake <b>", feed: async () => ({}) });
  const hourly = fakeSource({ id: "other", title: "Other", feed: async () => ({}) });
  const minutely = fakeSource({ id: "quick", title: "Quick", feed: async () => ({}) });
  const fetched = fakeSource({ id: "fetched", title: "Fetched", feed: async () => ({}) }); // not on the inbox transport
  const silent = fakeSource({ id: "silent", title: "Silent" }); // on it, with no way to ask
  const config = {
    ...view.config,
    fake: { transport: "inbox" },
    other: { transport: "inbox" },
    quick: { transport: "inbox" },
    silent: { transport: "inbox" },
    claudeReads: { ...view.config.claudeReads, everyMinutes: { fake: 30, fetched: 5, quick: 1 } },
  };
  const { feeds } = pageModel({
    view: { ...view, config },
    entries: [read, hourly, minutely, fetched, silent].map((source) => ({
      source,
      envelope: ok({}),
    })),
  });
  assert.deepEqual(feeds, [
    { id: "fake", title: "Fake <b>", timer: "Timer: every 30 minutes" },
    { id: "other", title: "Other", timer: "Timer: off" },
    { id: "quick", title: "Quick", timer: "Timer: every minute" },
  ]);
});

test("with no source for Claude to read, there are no refresh options", () => {
  const { feeds } = pageModel({ view, entries: [{ source: fakeSource(), envelope: ok({}) }] });
  assert.deepEqual(feeds, []);
});

test("the date line is today's date in my time zone", () => {
  // NOW is 24 November 23:00 UTC, which is the 25th in Sydney.
  assert.equal(pageModel({ view, entries: [] }).today, "Wednesday 25 November");
});

test("the model is plain JSON: it survives a round trip unchanged", () => {
  const source = fakeSource({
    attention: () => [{ ...item("1"), parts: [{ who: "ann" }, "words"], doneKey: "k" }],
    model: () => [{ id: "p", title: "P", tint: "mint", kind: "x", body: { rows: [1, "two"] } }],
  });
  const model = pageModel({ view, entries: [{ source, envelope: ok({}) }] });
  assert.deepEqual(JSON.parse(JSON.stringify(model)), model);
});
