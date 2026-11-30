import assert from "node:assert/strict";
import { test } from "node:test";

import { BASE, HOST, githubRoutes } from "../../../../test/fixtures/github/api.ts";
import { contextWith, fakeExec, fakeHttp, tempRoot } from "../../../../test/helpers.ts";
import { github } from "../index.ts";
import { setup } from "./collect.harness.ts";

test("doctor passes when gh is logged in and the API answers", async () => {
  const { ctx } = setup();
  const checks = await github.doctor(ctx);
  assert.deepEqual(
    checks.map((c) => [c.name, c.ok]),
    [
      ["host", true],
      ["gh login", true],
      ["api", true],
    ],
  );
  assert.match(checks[2].detail, /signed in as me/);
});

test("doctor says how to fix a missing host or login", async () => {
  const noHost = await github.doctor(contextWith({}, { http: fakeHttp({}), exec: fakeExec({}) }));
  assert.deepEqual(
    noHost.map((c) => [c.name, c.ok]),
    [["host", false]],
  );
  assert.match(noHost[0].fix!, /config\/local\.yaml/);

  const { ctx } = setup();
  const noLogin = await github.doctor({ ...ctx, exec: fakeExec({ "gh auth token": { code: 1 } }) });
  assert.deepEqual(
    noLogin.map((c) => [c.name, c.ok]),
    [
      ["host", true],
      ["gh login", false],
    ],
  );
  assert.equal(noLogin[1].fix, "gh auth login --hostname git.example.com");
});

test("doctor reports an API that does not answer", async () => {
  const { ctx } = setup({
    [`${BASE}/user`]: new Error("cannot reach git.example.com: fetch failed"),
  });
  const checks = await github.doctor(ctx);
  assert.deepEqual(
    checks.map((c) => [c.name, c.ok]),
    [
      ["host", true],
      ["gh login", true],
      ["api", false],
    ],
  );
  assert.match(checks[2].detail, /cannot reach git\.example\.com/);
});

test("with no clones named the doctor has no fix checks; with one, the clone, the log tool and Claude are checked", async () => {
  const plain = await github.doctor(setup().ctx);
  assert.deepEqual(
    plain.map((c) => c.name),
    ["host", "gh login", "api"],
  );

  const clone = tempRoot(); // any folder that exists
  const exec = fakeExec({
    "gh auth token": { stdout: "tok-123\n" },
    [`git -C ${clone} rev-parse --git-dir`]: { stdout: ".git\n" },
    [`git -C ${clone} remote get-url origin`]: { stdout: `git@${HOST}:o/r.git\n` },
    "teamcity auth status": {},
    "claude auth status": { stdout: '{"loggedIn":true}' },
  });
  const ctx = contextWith(
    { github: { host: HOST, fix: { clones: { "o/r": clone } } } },
    { http: fakeHttp(githubRoutes()), exec },
  );
  const checks = await github.doctor(ctx);
  assert.deepEqual(
    checks.map((c) => [c.name, c.ok]),
    [
      ["host", true],
      ["gh login", true],
      ["api", true],
      ["fix clone o/r", true],
      ["teamcity", true],
      ["claude", true],
    ],
  );
  assert.equal(checks[3].detail, clone);
});

test("the doctor says how to fix a clone that is missing or not this repository, and a log tool that is signed out", async () => {
  const clone = tempRoot();
  const exec = fakeExec({
    "gh auth token": { stdout: "tok-123\n" },
    [`git -C ${clone} rev-parse --git-dir`]: { stdout: ".git\n" },
    [`git -C ${clone} remote get-url origin`]: { stdout: `git@${HOST}:o/other.git\n` },
    "teamcity auth status": { code: 1 },
    "claude auth status": { stdout: '{"loggedIn":true}' },
  });
  const local = {
    github: { host: HOST, fix: { clones: { "o/r": clone, "o/gone": "/no/such/folder" } } },
  };
  const checks = await github.doctor(contextWith(local, { http: fakeHttp(githubRoutes()), exec }));
  const named = (name: string) => checks.find((c) => c.name === name)!;
  assert.deepEqual(
    [named("fix clone o/r").ok, named("fix clone o/gone").ok, named("teamcity").ok],
    [false, false, false],
  );
  assert.match(named("fix clone o/r").detail, /its origin is not o\/r on git\.example\.com/);
  assert.match(named("fix clone o/gone").detail, /is not a git repository/);
  assert.equal(
    named("fix clone o/gone").fix,
    "set github.fix.clones in config/local.yaml to the path of your clone of o/gone",
  );
  assert.equal(named("teamcity").fix, "teamcity auth login");
});
