import assert from "node:assert/strict";
import { test } from "node:test";

import { NOW, view } from "../../../../test/helpers.ts";
import { startOfDay } from "../../../core/util/time.ts";
import { calendarModel } from "../model.ts";
import type { CalendarBody } from "../model.ts";
import type { CalEvent, CalendarData } from "../types.ts";

const wed = startOfDay(NOW, view.config.me.timezone);

function mins(start: number, length: number, over: Partial<CalEvent> = {}): CalEvent {
  return {
    start: wed + start * 60_000,
    end: wed + (start + length) * 60_000,
    title: "Meeting",
    allDay: false,
    optional: false,
    weight: 2,
    ...over,
  };
}

function data(over: Partial<CalendarData> = {}): CalendarData {
  return {
    date: "2026-11-25",
    events: [],
    dayClass: "open",
    headline: "The day is yours, Clem.",
    unsupported: [],
    ...over,
  };
}

const body = (d: CalendarData, v = view) => calendarModel(d, v)[0].body as unknown as CalendarBody;

test("the day is one short panel: its headline, its shape and its timed events", () => {
  const panels = calendarModel(
    data({
      events: [
        mins(570, 15, { title: "Standup", weight: 1 }),
        mins(660, 90, { title: "Planning <b>", optional: true, weight: 3 }),
      ],
      dayClass: "normal",
      headline: "One meeting today, Clem, at 09:30.",
    }),
    view,
  );
  assert.equal(panels.length, 1);
  const { body: b, ...head } = panels[0];
  assert.deepEqual(head, {
    id: "today",
    title: "Today",
    tint: "butter",
    size: "short",
    kind: "calendar",
  });
  const day = b as unknown as CalendarBody;
  assert.equal(day.headline, "One meeting today, Clem, at 09:30.");
  assert.deepEqual([day.terrain.width, day.terrain.height], [840, 170]);
  assert.match(day.terrain.path, /^M0,150 .+840,150$/);
  assert.deepEqual(day.events, [
    { time: "09:30–09:45", title: "Standup", kind: "plain" },
    { time: "11:00–12:30", title: "Planning <b>", kind: "optional", tag: "optional" },
  ]);
  assert.deepEqual([day.allDay, day.unsupported, day.notToday], [[], [], undefined]);
});

test("time I set aside myself is marked as a block and named", () => {
  const day = body(
    data({ events: [mins(600, 120, { title: "Deep work", block: "focus" }), mins(780, 60)] }),
  );
  assert.deepEqual(
    day.events.map((e) => [e.kind, e.tag]),
    [
      ["block", "focus"],
      ["plain", undefined],
    ],
  );
});

test("a block that is also unanswered is still a block", () => {
  const day = body(data({ events: [mins(600, 60, { block: "away", optional: true })] }));
  assert.deepEqual(day.events[0], {
    time: "10:00–11:00",
    title: "Meeting",
    kind: "block",
    tag: "away",
  });
});

test("all-day events are listed apart from the timed ones, and unread rules are named", () => {
  const day = body(
    data({
      events: [
        mins(0, 1440, { title: "Release freeze", allDay: true, weight: 1 }),
        mins(0, 1440, { title: "Ana & Kit away", allDay: true, weight: 1 }),
        mins(600, 30, { title: "Sync" }),
      ],
      unsupported: ["Month end", "Board <prep>"],
    }),
  );
  assert.deepEqual(day.allDay, ["Release freeze", "Ana & Kit away"]);
  assert.deepEqual(
    day.events.map((e) => e.title),
    ["Sync"],
  );
  assert.deepEqual(day.unsupported, ["Month end", "Board <prep>"]);
});

test("a day with no timed events has none, and its shape is a flat line", () => {
  const day = body(data());
  assert.deepEqual(day.events, []);
  assert.equal(day.terrain.path, "M0,150 L840,150");
});

test("events from another day say which day they are for", () => {
  assert.equal(body(data()).notToday, undefined);
  assert.equal(body(data({ date: "2026-11-24" })).notToday, "2026-11-24");
});
