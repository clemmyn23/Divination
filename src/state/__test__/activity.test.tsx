import { expect, test } from "vitest";

import { LOG_MAX, type LogLine, appendMore, formatLog, mergeLine } from "../activity.ts";
import { clock } from "../status-text.ts";

const line = (id: number, text = `line ${id}`, over: Partial<LogLine> = {}): LogLine => ({
  id,
  at: Date.parse("2026-11-25T03:15:09Z") + id * 1000,
  level: "info",
  text,
  ...over,
});

test("lines are kept in the order the server logged them, newest last", () => {
  const held = [1, 2, 3].reduce((entries, id) => mergeLine(entries, line(id)), [] as LogLine[]);
  expect(held.map((entry) => entry.id)).toEqual([1, 2, 3]);
});

test("a line sent again after a reconnect replaces the one held: it may have grown", () => {
  const held = mergeLine([line(1), line(2, "short")], line(2, "short and then more"));
  expect(held.map((entry) => entry.text)).toEqual(["line 1", "short and then more"]);
});

test("an older line that is not held is not put at the end", () => {
  const held = [line(5), line(6)];
  expect(mergeLine(held, line(3))).toBe(held);
});

test("past the limit the oldest line goes", () => {
  let held: LogLine[] = [];
  for (let id = 1; id <= LOG_MAX + 2; id++) {
    held = mergeLine(held, line(id));
  }
  expect([held.length, held[0].id, held.at(-1)!.id]).toEqual([LOG_MAX, 3, LOG_MAX + 2]);
});

test("a line Claude is still writing grows in place, and more for a line not held is ignored", () => {
  const held = [line(1), line(2, "Claude: ")];
  const grown = appendMore(appendMore(held, { id: 2, text: "reading " }), {
    id: 2,
    text: "the diff",
  });
  expect(grown.map((entry) => entry.text)).toEqual(["line 1", "Claude: reading the diff"]);
  expect(held[1].text).toBe("Claude: "); // what was held is not changed under whoever holds it
  expect(appendMore(held, { id: 9, text: "x" })).toBe(held);
});

test("each entry is drawn as a time and a line; an error is flagged, and detail lines sit under it", () => {
  const entries = [
    line(1, "collected slack in 0.4 s"),
    line(2, "fix failed\nthe branch moved\ntry again", { level: "error" }),
  ];
  expect(formatLog(entries).split("\n")).toEqual([
    `${clock(entries[0].at, true)}  collected slack in 0.4 s`,
    `${clock(entries[1].at, true)} ! fix failed`,
    `${" ".repeat(10)}the branch moved`,
    `${" ".repeat(10)}try again`,
  ]);
  expect(formatLog([])).toBe("");
});
