import assert from "node:assert/strict";
import { test } from "node:test";

import { contextWith, fakeSource } from "../../../../test/helpers.ts";
import { ConfigError } from "../../config/load.ts";
import { enabledSources, readEnvelope } from "../sources.ts";

test("a source that was never collected reads as such", () => {
  const ctx = contextWith();
  assert.deepEqual(readEnvelope(fakeSource(), ctx), {
    source: "fake",
    ok: false,
    error: "never collected",
    collectedAt: 0,
    attemptedAt: 0,
    data: null,
  });
});

test("enabled sources follow the config order", () => {
  const ctx = contextWith({ sources: ["b", "a"] });
  const a = fakeSource({ id: "a" });
  const b = fakeSource({ id: "b" });
  const c = fakeSource({ id: "c" });
  assert.deepEqual(
    enabledSources(ctx.config, [a, b, c]).map((s) => s.id),
    ["b", "a"],
  );
});

test("unknown source id in config is a config error", () => {
  const ctx = contextWith();
  assert.throws(
    () => enabledSources({ ...ctx.config, sources: ["nope"] }, [fakeSource()]),
    (e: Error) => e instanceof ConfigError && /nope/.test(e.message),
  );
});
