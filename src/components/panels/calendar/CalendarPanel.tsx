import type { CalendarBody } from "../../../sources/calendar/model.ts";

/**
 * Today: one line about the day, its shape as a line of hills, then the meetings.
 * All-day events sit on one line above the list.
 */
export function CalendarPanel({ body }: { body: CalendarBody }) {
  const { terrain } = body;
  return (
    <>
      {body.notToday === undefined ? null : (
        <p className="quiet">These are for {body.notToday}; today has not been read yet.</p>
      )}
      <p className="headline">{body.headline}</p>
      <svg
        className="terrain"
        viewBox={`0 0 ${terrain.width} ${terrain.height}`}
        preserveAspectRatio="none"
        role="img"
        aria-label="The shape of the day"
      >
        <path d={terrain.path} />
      </svg>
      {body.allDay.length > 0 ? <p className="all-day">All day: {body.allDay.join(", ")}</p> : null}
      {body.events.length > 0 ? (
        <ul className="events">
          {body.events.map((event) => (
            <li
              key={`${event.time} ${event.title}`}
              className={event.kind === "plain" ? undefined : event.kind}
            >
              <span className="time">{event.time}</span> {event.title}
              {event.tag === undefined ? null : (
                <>
                  {" "}
                  <span className="tag">{event.tag}</span>
                </>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="quiet">No meetings today.</p>
      )}
      {body.unsupported.length > 0 ? (
        <p className="quiet">Not understood: {body.unsupported.join(", ")}</p>
      ) : null}
    </>
  );
}
