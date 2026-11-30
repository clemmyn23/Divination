import assert from "node:assert/strict";
import { test } from "node:test";

import { NOW, fakeSource, item, ok, view } from "../../../../test/helpers.ts";
import { pageModel } from "../model.ts";

const DAY = 86_400_000;
const keys = (items: { key: string }[]) => items.map((it) => it.key);

test("what needs me adds every source, in source order", () => {
  const two = fakeSource({ id: "a", attention: () => [item("1"), item("2")] });
  const one = fakeSource({ id: "b", attention: () => [item("3")] });
  const model = pageModel({
    view,
    entries: [
      { source: two, envelope: ok({}) },
      { source: one, envelope: ok({}) },
    ],
  });
  assert.deepEqual(keys(model.attention), ["1", "2", "3"]);
});

test("a source without data adds nothing to what needs me", () => {
  const source = fakeSource({ attention: () => [item("1")] });
  const never = { ...ok(null), ok: false, error: "never collected", collectedAt: 0 };
  assert.deepEqual(pageModel({ view, entries: [{ source, envelope: never }] }).attention, []);
});

test("items older than the limit are folded away and not counted; undated ones never are", () => {
  const source = fakeSource({
    attention: () => [
      { ...item("fresh"), at: NOW - 2 * DAY },
      { ...item("old"), at: NOW - 46 * DAY },
      { ...item("ancient"), at: NOW - 300 * DAY },
      item("undated"),
    ],
  });
  const model = pageModel({ view, entries: [{ source, envelope: ok({}) }] });
  assert.deepEqual(keys(model.attention), ["fresh", "undated"]);
  assert.deepEqual(keys(model.staleAttention), ["old", "ancient"]);
});

test("when everything waiting is stale nothing is counted, and the stale ones are still there", () => {
  const source = fakeSource({ attention: () => [{ ...item("old"), at: NOW - 90 * DAY }] });
  const model = pageModel({ view, entries: [{ source, envelope: ok({}) }] });
  assert.deepEqual(model.attention, []);
  assert.deepEqual(keys(model.staleAttention), ["old"]);
});

test("with nothing to do both lists are empty", () => {
  const model = pageModel({ view, entries: [] });
  assert.deepEqual([model.attention, model.staleAttention, model.sections], [[], [], []]);
});

test("an item that is marked done is neither listed nor counted; the rest keep their done key", () => {
  const source = fakeSource({
    attention: () => [
      { ...item("1"), doneKey: "k:1" },
      { ...item("2"), doneKey: "k:2" },
      item("3"), // cannot be ticked
    ],
  });
  const model = pageModel({
    view: { ...view, done: { "k:1": NOW } },
    entries: [{ source, envelope: ok({}) }],
  });
  assert.deepEqual(
    model.attention.map((it) => [it.key, it.doneKey]),
    [
      ["2", "k:2"],
      ["3", undefined],
    ],
  );
});

test("an item's parts, link and text are carried as they are: drawing them safely is the page's job", () => {
  const parts = [{ who: "ann<b>" }, { tag: "raised by <crew>", kind: "crew" as const }, "a & b"];
  const source = fakeSource({
    attention: () => [
      { key: "1", title: "<script>alert(1)</script>", reason: "r", parts, url: "javascript:x" },
    ],
  });
  const [it] = pageModel({ view, entries: [{ source, envelope: ok({}) }] }).attention;
  assert.deepEqual(it, {
    key: "1",
    title: "<script>alert(1)</script>",
    reason: "r",
    parts,
    url: "javascript:x",
  });
});
