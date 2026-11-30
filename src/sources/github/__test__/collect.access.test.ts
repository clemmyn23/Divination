import assert from "node:assert/strict";
import { test } from "node:test";

import { contextWith, fakeExec, fakeHttp } from "../../../../test/helpers.ts";
import { collectGithub } from "../collect.ts";
import { setup } from "./collect.harness.ts";

test("not logged in is a clear error", async () => {
  const { ctx } = setup();
  await assert.rejects(
    collectGithub({ ...ctx, exec: fakeExec({ "gh auth token": { code: 1 } }) }),
    /gh is not logged in to git\.example\.com/,
  );
});

test("a missing host is a clear error before anything is called", async () => {
  const http = fakeHttp({});
  const exec = fakeExec({});
  const ctx = contextWith({}, { http, exec });
  await assert.rejects(collectGithub(ctx), /github\.host is not set/);
  assert.equal(http.calls.length + exec.calls.length, 0);
});

test("the token never reaches the collected data", async () => {
  const { ctx } = setup();
  assert.ok(!JSON.stringify(await collectGithub(ctx)).includes("tok-123"));
});
