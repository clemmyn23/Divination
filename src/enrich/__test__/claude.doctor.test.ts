import assert from "node:assert/strict";
import { test } from "node:test";

import { contextWith, fakeExec } from "../../../test/helpers.ts";
import { claudeCheck } from "../claude.ts";

// Doctor: can Refresh now's Claude reads run at all

test("the doctor's Claude check says whether the CLI is signed in, and how to fix it", async () => {
  const check = (entry: Parameters<typeof fakeExec>[0][string]) =>
    claudeCheck(contextWith({}, { exec: fakeExec({ "claude auth status": entry }) }));

  assert.deepEqual(await check({ stdout: '{"loggedIn": true, "authMethod": "claude.ai"}' }), {
    name: "claude",
    ok: true,
    detail: "the claude CLI is signed in",
  });
  assert.deepEqual(await check({ stdout: '{"loggedIn": false, "authMethod": "none"}', code: 1 }), {
    name: "claude",
    ok: false,
    detail: "the claude CLI is not signed in, so Refresh now cannot ask it to read this",
    fix: "run claude in a terminal, then /login",
  });
  const missing = await check({ code: 127 });
  assert.deepEqual([missing.ok, missing.detail], [false, "the claude CLI could not be run"]);
});
