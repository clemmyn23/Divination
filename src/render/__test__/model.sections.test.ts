import assert from "node:assert/strict";
import { test } from "node:test";

import { NOW, fakeSource, item, ok, view } from "../../../test/helpers.ts";
import type { PanelModel } from "../../core/pipeline/types.ts";
import { pageModel } from "../model.ts";

const panel = (over: Partial<PanelModel> = {}): PanelModel => ({
  id: "p",
  title: "P",
  tint: "mint",
  kind: "x",
  body: null,
  ...over,
});

const never = {
  source: "fake",
  ok: false,
  error: "never collected",
  collectedAt: 0,
  attemptedAt: 0,
  data: null,
};

test("panels keep source order and carry their tint, kind and body", () => {
  const a = fakeSource({
    id: "a",
    model: () => [
      panel({ id: "a1", tint: "blush", body: { n: 1 } }),
      panel({ id: "a2", kind: "y" }),
    ],
  });
  const b = fakeSource({ id: "b", model: () => [panel({ id: "b1", tint: "butter" })] });
  const { sections } = pageModel({
    view,
    entries: [
      { source: a, envelope: ok({}) },
      { source: b, envelope: ok({}) },
    ],
  });
  assert.deepEqual(
    sections.map((s) => [s.panel.id, s.panel.tint, s.sourceId, s.panel.kind]),
    [
      ["a1", "blush", "a", "x"],
      ["a2", "mint", "a", "y"],
      ["b1", "butter", "b", "x"],
    ],
  );
  assert.deepEqual(sections[0].panel.body, { n: 1 });
});

test("stale source is flagged", () => {
  const at = (collectedAt: number) =>
    pageModel({
      view,
      entries: [{ source: fakeSource({ model: () => [panel()] }), envelope: ok({}, collectedAt) }],
    }).sections[0].stale;
  assert.equal(at(NOW - 59 * 60_000), false);
  assert.equal(at(NOW - 61 * 60_000), true);
});

test("a panel says when its source was last updated, in the configured timezone", () => {
  const [section] = pageModel({
    view,
    entries: [
      { source: fakeSource({ model: () => [panel()] }), envelope: ok({}, NOW - 5 * 60_000) },
    ],
  }).sections;
  assert.equal(section.updated, "updated 09:55"); // NOW is 10:00 in Sydney
});

test("a failed source carries its error and its last good panels", () => {
  const envelope = { ...ok({ n: 1 }), ok: false, error: "host <unreachable>" };
  const source = fakeSource({ model: () => [panel({ body: "kept" })] });
  const [section] = pageModel({ view, entries: [{ source, envelope }] }).sections;
  assert.deepEqual(section.errors, ["host <unreachable>"]);
  assert.equal(section.panel.body, "kept");
});

test("a failed source that gave no reason says it failed", () => {
  const envelope = { ...ok({}), ok: false };
  const source = fakeSource({ model: () => [panel()] });
  assert.deepEqual(pageModel({ view, entries: [{ source, envelope }] }).sections[0].errors, [
    "failed",
  ]);
});

test("a source with no data yet gets an empty panel", () => {
  const source = fakeSource({ id: "s", title: "S" });
  const [section] = pageModel({ view, entries: [{ source, envelope: never }] }).sections;
  assert.deepEqual(section.panel, {
    id: "s",
    title: "S",
    tint: "lilac",
    kind: "empty",
    body: null,
  });
  assert.equal(section.updated, "never updated");
  assert.equal(section.stale, true);
  assert.deepEqual(section.errors, ["never collected"]);
});

test("a panel can ask to be short; the size is passed on as given", () => {
  const source = fakeSource({
    model: () => [panel({ id: "small", size: "short" }), panel({ id: "big" })],
  });
  const { sections } = pageModel({ view, entries: [{ source, envelope: ok({}) }] });
  assert.deepEqual(
    sections.map((s) => s.panel.size),
    ["short", undefined],
  );
});

test("a source fed by hand through its inbox stays fresh for longer", () => {
  const staleAt = (v: typeof view, collectedAt: number) =>
    pageModel({
      view: v,
      entries: [{ source: fakeSource({ model: () => [panel()] }), envelope: ok({}, collectedAt) }],
    }).sections[0].stale;
  const twoHoursAgo = NOW - 120 * 60_000;
  assert.equal(staleAt(view, twoHoursAgo), true); // the usual limit is an hour

  const byHand = {
    ...view,
    config: { ...view.config, fake: { transport: "inbox" } } as typeof view.config,
  };
  assert.equal(staleAt(byHand, twoHoursAgo), false);
  assert.equal(staleAt(byHand, NOW - 13 * 3_600_000), true);
});

test("a source whose model throws shows the error, after the source's own, and the others are drawn", () => {
  const bad = fakeSource({
    id: "bad",
    title: "Bad",
    model: () => {
      throw new Error("pr.rank.reasons is not <iterable>");
    },
  });
  const good = fakeSource({ id: "good", model: () => [panel({ id: "g" })] });
  const { sections } = pageModel({
    view,
    entries: [
      { source: bad, envelope: { ...ok({}), ok: false, error: "HTTP 500" } },
      { source: good, envelope: ok({}) },
    ],
  });
  assert.deepEqual(sections[0].panel, {
    id: "bad",
    title: "Bad",
    tint: "lilac",
    kind: "blank",
    body: null,
  });
  assert.deepEqual(sections[0].errors, [
    "HTTP 500",
    "could not draw this panel: pr.rank.reasons is not <iterable>",
  ]);
  assert.equal(sections[1].panel.id, "g");
});

test("a source that cannot say what needs me is treated as having nothing; the rest is unharmed", () => {
  const nagging = fakeSource({
    id: "nagging",
    attention: () => {
      throw new Error("no such field");
    },
    model: () => [panel({ id: "nag" })],
  });
  const fine = fakeSource({ id: "fine", attention: () => [item("1")], model: () => [panel()] });
  const model = pageModel({
    view,
    entries: [nagging, fine].map((source) => ({ source, envelope: ok({}) })),
  });
  assert.deepEqual(
    model.attention.map((it) => it.key),
    ["1"],
  );
  assert.equal(model.sections[0].panel.id, "nag");
});

test("a source that has not been ported yet says so in place of its panels", () => {
  const [section] = pageModel({
    view,
    entries: [{ source: fakeSource({ id: "old", title: "Old" }), envelope: ok({}) }],
  }).sections;
  assert.equal(section.panel.kind, "blank");
  assert.deepEqual(section.errors, ["could not draw this panel: not ported yet"]);
});
