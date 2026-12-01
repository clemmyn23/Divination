import type { PanelModel, View } from "../../core/pipeline/types.ts";
import { fromZoned, hhmm, isoDate, parseHhmm } from "../../core/util/time.ts";
import { panel } from "../models.ts";
import { terrainPath } from "./terrain.ts";
import type { CalEvent, CalendarData } from "./types.ts";

const WIDTH = 840;
const HEIGHT = 170;

/** One timed event, as a line of the day's list. */
export interface CalendarEventRow {
  /** "10:00–10:30", in my time zone. */
  time: string;
  title: string;
  /** A meeting, time I set aside myself, or a meeting I have not answered. */
  kind: "plain" | "block" | "optional";
  /** The lozenge on the line: the block's name, or "optional". */
  tag?: string;
}

/** Today: one line about the day, its shape as a line of hills, then the meetings. */
export interface CalendarBody {
  /** The date these are for (`YYYY-MM-DD`), when it is not today. */
  notToday?: string;
  headline: string;
  terrain: { width: typeof WIDTH; height: typeof HEIGHT; path: string };
  /** Titles of all-day events, which sit on one line above the list. */
  allDay: string[];
  events: CalendarEventRow[];
  /** Titles of repeating events whose rule could not be worked out. */
  unsupported: string[];
}

/** The instant of an `HH:MM` clock time on the local day `YYYY-MM-DD`. */
function clockOn(date: string, clock: string, tz: string): number {
  const [year = 1970, month = 1, day = 1] = date.split("-").map(Number);
  const minutes = parseHhmm(clock);
  return fromZoned({ year, month, day, hour: Math.floor(minutes / 60), minute: minutes % 60 }, tz);
}

function row(event: CalEvent, tz: string): CalendarEventRow {
  const base = { time: `${hhmm(event.start, tz)}–${hhmm(event.end, tz)}`, title: event.title };
  if (event.block) {
    return { ...base, kind: "block", tag: event.block };
  }
  if (event.optional) {
    return { ...base, kind: "optional", tag: "optional" };
  }
  return { ...base, kind: "plain" };
}

/** The Today panel, as data. */
export function calendarModel(data: CalendarData, view: View): PanelModel[] {
  const tz = view.config.me.timezone;
  const { dayStart, dayEnd } = view.config.calendar;
  const path = terrainPath(data.events, {
    dayStart: clockOn(data.date, dayStart, tz),
    dayEnd: clockOn(data.date, dayEnd, tz),
    width: WIDTH,
    height: HEIGHT,
  });
  return [
    panel(
      "calendar",
      { id: "today", title: "Today", tint: "butter", size: "short" },
      {
        ...(data.date === isoDate(view.now, tz) ? {} : { notToday: data.date }),
        headline: data.headline,
        terrain: { width: WIDTH, height: HEIGHT, path },
        allDay: data.events.filter((e) => e.allDay).map((e) => e.title),
        events: data.events.filter((e) => !e.allDay).map((e) => row(e, tz)),
        unsupported: [...data.unsupported],
      },
    ),
  ];
}
