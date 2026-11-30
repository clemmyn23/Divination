import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { test } from "node:test";

import { settle } from "../../../test/helpers.ts";
import { ctx, app, runs, req } from "./server.harness.ts";

test("the page is served with the token filled in", async () => {
  const res = await app.handle(req("GET", "/"));
  assert.equal(res.status, 200);
  assert.match(res.headers["content-type"], /^text\/html/);
  assert.ok(res.body.includes('content="tok"'));
  assert.ok(!res.body.includes("__DIVINATION_TOKEN__"));
  assert.ok(existsSync(ctx.paths.site)); // rendered on first request
});

test("the page is never cached and may load nothing from elsewhere", async () => {
  const res = await app.handle(req("GET", "/"));
  assert.equal(res.headers["cache-control"], "no-store");
  assert.match(res.headers["content-security-policy"], /default-src 'none'/);
  assert.match(res.headers["content-security-policy"], /connect-src 'self'/);
});

test("requests from another host name are refused", async () => {
  assert.equal(
    (await app.handle(req("GET", "/", { headers: { host: "evil.example" } }))).status,
    403,
  );
  assert.equal(
    (await app.handle(req("GET", "/", { headers: { host: "127.0.0.1:9999" } }))).status,
    403,
  );
  assert.equal((await app.handle({ method: "GET", path: "/", headers: {}, body: "" })).status, 403);
  assert.equal(
    (await app.handle(req("GET", "/api/status", { headers: { host: "localhost:4815" } }))).status,
    200,
  );
});

test("posts without the token are refused and do nothing", async () => {
  const body = '{"enricher":"fake-enricher","key":"a"}';
  assert.equal(
    (
      await app.handle(
        req("POST", "/api/enrich", { headers: { "x-divination-token": "wrong" }, body }),
      )
    ).status,
    403,
  );
  const noToken = {
    method: "POST",
    path: "/api/enrich",
    headers: { host: "127.0.0.1:4815" },
    body,
  };
  assert.equal((await app.handle(noToken)).status, 403);
  assert.equal(
    (
      await app.handle(
        req("POST", "/api/live", { headers: { "x-divination-token": "" }, body: '{"on":false}' }),
      )
    ).status,
    403,
  );
  await settle();
  assert.equal(runs.length, 0);
  assert.equal(app.live.state().live, true);
});

// Review fix 1: what the page says about freshness must be true when it is opened

test("the page is drawn afresh for each visit, without touching the page file", async () => {
  mkdirSync(dirname(ctx.paths.site), { recursive: true });
  writeFileSync(ctx.paths.site, "<html>A PAGE DRAWN DAYS AGO</html>");
  const res = await app.handle(req("GET", "/"));
  assert.equal(res.status, 200);
  assert.ok(!res.body.includes("A PAGE DRAWN DAYS AGO"));
  assert.ok(res.body.includes('id="needs-you"'));
  assert.ok(res.body.includes('content="tok"'));
  // Rewriting the file here would make every other open tab reload, which would redraw it again.
  assert.equal(readFileSync(ctx.paths.site, "utf8"), "<html>A PAGE DRAWN DAYS AGO</html>");
});

// Review fix 3: the page cannot be put in a frame, and only its own script may run

test("the page refuses to be framed and allows only the one script it carries", async () => {
  const res = await app.handle(req("GET", "/"));
  const policy = res.headers["content-security-policy"];
  assert.match(policy, /frame-ancestors 'none'/);
  assert.equal(res.headers["x-frame-options"], "DENY");

  assert.ok(!/script-src[^;]*'unsafe-inline'/.test(policy));
  const scripts = [...res.body.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.equal(scripts.length, 1);
  const hash = createHash("sha256").update(scripts[0]).digest("base64");
  assert.ok(policy.includes(`script-src 'sha256-${hash}'`), policy);
});
