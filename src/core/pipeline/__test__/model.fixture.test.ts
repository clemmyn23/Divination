import assert from "node:assert/strict";
import { test } from "node:test";

import { fixtureEnrich, fixtureEntries } from "../../../../test/fixtures/page/entries.ts";
import { NOW, view } from "../../../../test/helpers.ts";
import { pageModel } from "../model.ts";

const model = pageModel({
  view: { ...view, enrich: fixtureEnrich() },
  entries: fixtureEntries(NOW, view.config.me.timezone),
});

test("every source of the sample page hands its panels over as data, and none fails to", () => {
  assert.deepEqual(
    model.sections.map((s) => [s.panel.id, s.panel.kind, s.errors]),
    [
      ["today", "calendar", []],
      ["prs", "review-queue", []],
      ["my-prs", "my-prs", []],
      ["slack", "slack-threads", []],
      ["alerts", "slack-alerts", []],
    ],
  );
  assert.ok(model.attention.length > 0);
});

test("the sample page's model is plain JSON", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(model)), model);
});
