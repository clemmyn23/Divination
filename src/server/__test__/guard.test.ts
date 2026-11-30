import assert from "node:assert/strict";
import { test } from "node:test";

import {
  MAX_REQUEST_BYTES,
  isLoopbackAddress,
  isOwnHost,
  isTooLarge,
  pagePolicy,
  tokenMatches,
} from "../guard.ts";

test("only a connection from this machine is from this machine", () => {
  for (const address of ["127.0.0.1", "127.8.9.10", "::1", "::ffff:127.0.0.1"]) {
    assert.equal(isLoopbackAddress(address), true, address);
  }
  for (const address of [
    "10.0.0.5",
    "192.168.1.20",
    "::ffff:10.0.0.5",
    "1270.0.0.1",
    "127.0.0.1.evil.example",
    "fe80::1",
    "",
    null,
    undefined,
  ]) {
    assert.equal(isLoopbackAddress(address), false, String(address));
  }
});

test("only this machine's own names are its host", () => {
  for (const host of [
    "127.0.0.1:3000",
    "localhost:3000",
    "localhost",
    "127.0.0.1",
    "LOCALHOST:80",
  ]) {
    assert.equal(isOwnHost(host), true, host);
  }
  for (const host of [
    "evil.example:3000",
    "127.0.0.1.evil.example",
    "localhost.evil.example:3000",
    "evil.example@127.0.0.1",
    "127.0.0.1:3000:1",
    "127.0.0.1:",
    "127.0.0.1:port",
    " localhost",
    "",
    null,
    undefined,
  ]) {
    assert.equal(isOwnHost(host), false, String(host));
  }
});

test("scripts run only from this server or with this response's nonce", () => {
  const policy = pagePolicy("abc123");
  assert.equal(
    policy,
    "default-src 'none'; script-src 'self' 'nonce-abc123'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  );
  assert.ok(!/script-src[^;]*unsafe-inline/.test(policy));
});

test("a nonce that could break out of the header is refused", () => {
  for (const nonce of ["", "a b", "a'; script-src *", "a;b", "a\nb"]) {
    assert.throws(() => pagePolicy(nonce), /nonce/, JSON.stringify(nonce));
  }
});

test("a token must be sent and must be the page's", () => {
  assert.equal(tokenMatches("t0ken", "t0ken"), true);
  for (const sent of ["", "other", "t0ke", "t0ken ", null, undefined]) {
    assert.equal(tokenMatches(sent, "t0ken"), false, String(sent));
  }
  assert.equal(tokenMatches("", ""), false);
});

test("a request that says it carries more than the server reads is refused", () => {
  for (const length of [null, undefined, "0", "1200", String(MAX_REQUEST_BYTES)]) {
    assert.equal(isTooLarge(length), false, String(length));
  }
  for (const length of [String(MAX_REQUEST_BYTES + 1), "99999999999", "lots", "Infinity"]) {
    assert.equal(isTooLarge(length), true, length);
  }
});
