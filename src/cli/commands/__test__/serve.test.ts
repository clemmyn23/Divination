import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";

import { captureLog, contextWith } from "../../../../test/helpers.ts";
import { builtServer, serveCommand, serverEnv } from "../serve.ts";

test("with nothing built, serve says what to run and stops", async () => {
  const ctx = contextWith();
  const log = captureLog();
  try {
    assert.equal(await serveCommand(() => ctx).run([]), 1);
  } finally {
    log.restore();
  }
  assert.deepEqual(log.lines, ["the app is not built: run pnpm build"]);
});

test("the built server is the one pnpm build leaves under the repo", () => {
  assert.equal(builtServer("/repo"), join("/repo", ".output", "server", "index.mjs"));
});

test("the built server is started on this machine only, on the configured port, whatever the environment held", () => {
  const ctx = contextWith({ server: { port: 48977 } });
  const before = { HOST: process.env.HOST, NITRO_HOST: process.env.NITRO_HOST };
  process.env.HOST = "0.0.0.0";
  process.env.NITRO_HOST = "0.0.0.0";
  try {
    const env = serverEnv(ctx);
    assert.deepEqual(
      [env.HOST, env.NITRO_HOST, env.PORT, env.NITRO_PORT],
      ["127.0.0.1", "127.0.0.1", "48977", "48977"],
    );
    assert.equal(env.DIVINATION_ROOT, ctx.root);
    // Set over what was there, not merged with it.
    assert.deepEqual({ ...process.env, ...env }.HOST, "127.0.0.1");
  } finally {
    process.env.HOST = before.HOST;
    process.env.NITRO_HOST = before.NITRO_HOST;
    if (before.HOST === undefined) {
      delete process.env.HOST;
    }
    if (before.NITRO_HOST === undefined) {
      delete process.env.NITRO_HOST;
    }
  }
});
