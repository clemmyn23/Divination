import { expect, test } from "vitest";
import { render } from "vitest-browser-react";

import type { CalendarBody } from "../../../../sources/calendar/model.ts";
import { CalendarPanel } from "../CalendarPanel.tsx";

const body = (over: Partial<CalendarBody> = {}): CalendarBody => ({
  headline: "One meeting today, Sam, at 09:30.",
  terrain: { width: 840, height: 170, path: "M0,150 L840,150" },
  allDay: [],
  events: [],
  unsupported: [],
  ...over,
});

const root = () => document.querySelector("#day")!;
const draw = async (b: CalendarBody) => {
  await render(
    <div id="day">
      <CalendarPanel body={b} />
    </div>,
  );
  await expect.poll(() => root()?.children.length).toBeGreaterThan(0);
};
const outline = () => [...root().children].map((el) => el.getAttribute("class"));

test("the day is drawn in order: the note, the headline, the hills, all-day, the meetings, what was not understood", async () => {
  await draw(
    body({
      notToday: "2026-11-24",
      allDay: ["Release freeze", "Ana & Kit away"],
      events: [{ time: "09:30–09:45", title: "Standup", kind: "plain" }],
      unsupported: ["Month end", "Board <prep>"],
    }),
  );
  expect(outline()).toEqual(["quiet", "headline", "terrain", "all-day", "events", "quiet"]);
  expect([...root().querySelectorAll("p")].map((p) => p.textContent)).toEqual([
    "These are for 2026-11-24; today has not been read yet.",
    "One meeting today, Sam, at 09:30.",
    "All day: Release freeze, Ana & Kit away",
    "Not understood: Month end, Board <prep>",
  ]);
});

test("a meeting, a block and an optional meeting are each a line; the last two carry their class and a lozenge", async () => {
  await draw(
    body({
      events: [
        { time: "09:30–09:45", title: "Standup", kind: "plain" },
        { time: "10:00–12:00", title: "Deep <work>", kind: "block", tag: "focus" },
        { time: "14:00–14:30", title: "Design crit", kind: "optional", tag: "optional" },
      ],
    }),
  );
  expect([...root().querySelectorAll("ul.events > li")].map((li) => li.outerHTML)).toEqual([
    '<li><span class="time">09:30–09:45</span> Standup</li>',
    '<li class="block"><span class="time">10:00–12:00</span> Deep &lt;work&gt; <span class="tag">focus</span></li>',
    '<li class="optional"><span class="time">14:00–14:30</span> Design crit <span class="tag">optional</span></li>',
  ]);
});

test("a day with no timed events says so instead of showing an empty list", async () => {
  await draw(body());
  expect(outline()).toEqual(["headline", "terrain", "quiet"]);
  expect(root().querySelector(".quiet")!.textContent).toBe("No meetings today.");
});

test("the hills are one path, stretched to the panel, and labelled for a screen reader", async () => {
  await draw(body({ terrain: { width: 840, height: 170, path: "M0,150 L10,20 L840,150" } }));
  const svg = root().querySelector("svg.terrain")!;
  expect([
    svg.getAttribute("viewBox"),
    svg.getAttribute("preserveAspectRatio"),
    svg.getAttribute("role"),
    svg.getAttribute("aria-label"),
    svg.innerHTML,
  ]).toEqual([
    "0 0 840 170",
    "none",
    "img",
    "The shape of the day",
    '<path d="M0,150 L10,20 L840,150"></path>',
  ]);
});
