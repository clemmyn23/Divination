import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { tempRoot } from "../../../../test/helpers.ts";
import { loadConfig } from "../load.ts";

test("local config is YAML, and may carry comments", () => {
  const cfg = loadConfig(
    tempRoot(`# who I am
me:
  name: Sam   # shown in the headline
sources: [github]
github:
  crew:
    members:
      - ana   # captain
      - kit
`),
  );
  assert.equal(cfg.me.name, "Sam");
  assert.deepEqual(cfg.sources, ["github"]);
  assert.deepEqual(cfg.github.crew.members, ["ana", "kit"]);
});

test("a clock time written without quotes stays text", () => {
  const cfg = loadConfig(tempRoot("tick:\n  start: 07:30\n  end: 19:05\n"));
  assert.equal(cfg.tick.start, "07:30");
  assert.equal(cfg.tick.end, "19:05");
});

test("a local config holding only comments changes nothing", () => {
  assert.equal(loadConfig(tempRoot("# nothing set yet\n")).tick.minutes, 15);
});

test("a YAML mistake names the file and the line", () => {
  assert.throws(
    () => loadConfig(tempRoot("me:\n  name: Sam\n name: again\n")),
    /config\/local\.yaml is not valid YAML: .*line 3/s,
  );
});

test("a setting given twice is a mistake, not a silent overwrite", () => {
  assert.throws(
    () => loadConfig(tempRoot("sources: [github]\nsources: [slack]\n")),
    /config\/local\.yaml is not valid YAML/,
  );
});

test("a local config that is not a set of settings is refused", () => {
  assert.throws(
    () => loadConfig(tempRoot("- github\n- slack\n")),
    /config\/local\.yaml must hold settings/,
  );
});

test("the example config in the repo loads over the defaults", () => {
  const example = readFileSync(
    new URL("../../../../config/local.example.yaml", import.meta.url),
    "utf8",
  );
  const config = loadConfig(tempRoot(example));
  assert.equal(config.me.name, "Sam");
  assert.equal(config.me.timezone, "Australia/Sydney"); // from the defaults
  assert.deepEqual(config.sources, ["calendar", "github", "slack"]);
  assert.equal(config.slack.groups.length, 2);
});
