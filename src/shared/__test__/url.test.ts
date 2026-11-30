import assert from "node:assert/strict";
import { test } from "node:test";

import { mascotMood } from "../mascot.ts";
import { safeUrl } from "../url.ts";

test("a plain https address is safe, and comes back as it is", () => {
  assert.equal(safeUrl("https://git.example.com/o/r/pull/1"), "https://git.example.com/o/r/pull/1");
});

test("a link that opens a channel or a message in the Slack app is safe; nothing else with that scheme is", () => {
  for (const url of [
    "slack://channel?team=T02ABC&id=C1",
    "slack://channel?team=T02ABC&id=C1&message=200.000100",
    "slack://channel?team=T02ABC&id=C1&message=200.000100&thread_ts=100.000100",
  ]) {
    assert.equal(safeUrl(url), url);
  }
  for (const url of [
    "slack://open",
    "slack://channel?team=T02ABC&id=C1&extra=1",
    "slack://channel?team=t02abc&id=C1",
    "slack://channel?team=T02ABC&id=C1&message=abc",
  ]) {
    assert.equal(safeUrl(url), undefined, url);
  }
});

test("anything else is not a link", () => {
  for (const url of [
    "javascript:alert(1)",
    "http://plain.example/",
    "https://",
    "data:text/html,<script>1</script>",
    "//git.example.com/x",
    " https://git.example.com/",
    "",
    7,
    null,
    undefined,
    { href: "https://git.example.com/" },
  ]) {
    assert.equal(safeUrl(url), undefined, JSON.stringify(url));
  }
});

test("the crystal ball is asleep at nothing, awake up to three, alarmed beyond", () => {
  assert.deepEqual(
    [-1, 0, 1, 3, 4, 40].map((count) => mascotMood(count)),
    ["sleepy", "sleepy", "awake", "awake", "alarmed", "alarmed"],
  );
});
