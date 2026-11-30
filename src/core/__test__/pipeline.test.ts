import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { test } from "node:test";

import { NOW, contextWith, fakeSource } from "../../../test/helpers.ts";
import { ConfigError } from "../config.ts";
import { collectAll, collectSource, enabledSources, readEnvelope } from "../pipeline.ts";
import { readJson, writeJson } from "../store.ts";

test("successful collect writes an ok envelope", async () => {
  const ctx = contextWith();
  const env = await collectSource(fakeSource({ collect: async () => ({ n: 1 }) }), ctx);
  assert.deepEqual([env.ok, env.data, env.collectedAt], [true, { n: 1 }, NOW]);
  assert.deepEqual(readJson(ctx.paths.data("fake"), null), env);
  assert.equal("error" in env, false);
});

test("failed collect keeps last good data", async () => {
  const ctx = contextWith();
  await collectSource(fakeSource({ collect: async () => ({ n: 1 }) }), ctx);
  const later = { ...ctx, now: () => NOW + 60_000 };
  const failing = fakeSource({
    collect: async () => {
      throw new Error("host unreachable");
    },
  });
  const env = await collectSource(failing, later);
  assert.deepEqual(
    [env.ok, env.error, env.data, env.collectedAt, env.attemptedAt],
    [false, "host unreachable", { n: 1 }, NOW, NOW + 60_000],
  );
  assert.deepEqual(readJson(ctx.paths.data("fake"), null), env);
});

test("a later success clears the error", async () => {
  const ctx = contextWith();
  await collectSource(
    fakeSource({
      collect: async () => {
        throw new Error("boom");
      },
    }),
    ctx,
  );
  const env = await collectSource(fakeSource({ collect: async () => ({ n: 2 }) }), ctx);
  assert.deepEqual([env.ok, env.error, env.data], [true, undefined, { n: 2 }]);
});

test("invalid data is rejected like a failure", async () => {
  const ctx = contextWith();
  const source = fakeSource({
    collect: async () => ({}),
    validate: () => ["prs missing", "login missing"],
  });
  const env = await collectSource(source, ctx);
  assert.deepEqual([env.ok, env.error, env.data], [false, "prs missing; login missing", null]);
});

test("inbox transport reads the dropped file and still validates", async () => {
  const ctx = contextWith({ fake: { transport: "inbox" } });
  assert.equal((await collectSource(fakeSource(), ctx)).error, "inbox file missing");

  writeJson(ctx.paths.inbox("fake"), { n: 2 });
  const neverCollects = fakeSource({
    collect: async () => {
      throw new Error("must not be called");
    },
  });
  assert.deepEqual((await collectSource(neverCollects, ctx)).data, { n: 2 });

  const strict = fakeSource({ validate: () => ["bad shape"] });
  assert.equal((await collectSource(strict, ctx)).error, "bad shape");
});

test("a source can work on what was dropped in its inbox before it is checked", async () => {
  const ctx = contextWith({ fake: { transport: "inbox" } });
  writeJson(ctx.paths.inbox("fake"), { n: 2 });
  const doubles = fakeSource({
    fromInbox: (dropped: unknown) => ({ n: (dropped as { n: number }).n * 2 }),
    validate: (data: unknown) => ((data as { n: number }).n === 4 ? [] : ["not doubled"]),
  });
  const envelope = await collectSource(doubles, ctx);
  assert.equal(envelope.ok, true);
  assert.deepEqual(envelope.data, { n: 4 });

  const throws = fakeSource({
    fromInbox: () => {
      throw new Error("cannot read that");
    },
  });
  assert.equal((await collectSource(throws, ctx)).error, "cannot read that");
});

test("inbox data is as old as its file, not as new as the last look at it", async () => {
  const ctx = contextWith({ fake: { transport: "inbox" } });
  writeJson(ctx.paths.inbox("fake"), { n: 2 });
  const droppedAt = Date.parse("2026-11-24T21:05:00Z"); // 08:05 in Sydney, two hours before NOW
  utimesSync(ctx.paths.inbox("fake"), droppedAt / 1000, droppedAt / 1000);

  const envelope = await collectSource(fakeSource(), ctx);
  assert.equal(envelope.ok, true);
  assert.equal(envelope.collectedAt, droppedAt);
  assert.equal(envelope.attemptedAt, ctx.now());
});

test("one failing source does not stop the others", async () => {
  const ctx = contextWith();
  const a = fakeSource({
    id: "a",
    collect: async () => {
      throw new Error("boom");
    },
  });
  const b = fakeSource({ id: "b", collect: async () => 1 });
  assert.deepEqual(
    (await collectAll([a, b], ctx)).map((e) => e.ok),
    [false, true],
  );
});

test("something thrown that is not an Error still gives a readable message", async () => {
  const ctx = contextWith();
  const env = await collectSource(
    fakeSource({
      collect: async () => {
        throw "plain string";
      },
    }),
    ctx,
  );
  assert.equal(env.error, "plain string");
});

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

test("collecting a source is logged when it starts and when it ends, with how long it took", async () => {
  const logged: [string, Record<string, unknown>][] = [];
  const ctx = contextWith(
    {},
    { log: (event, fields) => logged.push([event, { ...(fields as object) }]) },
  );
  await collectSource(fakeSource({ collect: async () => ({ n: 1 }) }), ctx);
  await collectSource(
    fakeSource({
      collect: async () => {
        throw new Error("boom");
      },
    }),
    ctx,
  );
  assert.deepEqual(
    logged.map(([event, f]) => [event, f.source, f.ok, f.error]),
    [
      ["collect-start", "fake", undefined, undefined],
      ["collect", "fake", true, undefined],
      ["collect-start", "fake", undefined, undefined],
      ["collect", "fake", false, "boom"],
    ],
  );
  assert.equal(typeof logged[1][1].ms, "number");
  assert.equal(logged[1][1].at, NOW);
});

test("an inbox file that is not valid JSON is reported as such and left where it is", async () => {
  const ctx = contextWith({ fake: { transport: "inbox" } });
  const path = ctx.paths.inbox("fake");
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, '{"n": 2,}'); // a trailing comma, as a careless writer leaves
  const envelope = await collectSource(fakeSource(), ctx);
  assert.equal(envelope.ok, false);
  assert.match(envelope.error!, /^inbox file is not valid JSON: /);
  assert.equal(readFileSync(path, "utf8"), '{"n": 2,}');
  assert.equal(existsSync(`${path}.bad`), false);
});
