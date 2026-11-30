import { Fragment } from "react";

import type { AlertRow, SlackAlertsBody } from "../../../sources/slack/model.ts";
import { DoneAccordion } from "../../parts/Accordion.tsx";
import { Link } from "../../parts/Link.tsx";
import { Tick } from "../../parts/Tick.tsx";

function Rows({ rows }: { rows: AlertRow[] }) {
  return (
    <ul className="alert-rows">
      {rows.map((row) => (
        <li key={row.doneKey} className={`alert state-${row.state}`}>
          <span className="times">×{row.count}</span> <Link text={row.title} url={row.url} />{" "}
          <span className="state">{row.state}</span>
          <Tick doneKey={row.doneKey} done={row.done} />
        </li>
      ))}
    </ul>
  );
}

/**
 * Each alert channel's alerts counted by title, with the channels that had none today
 * named on one closing line.
 */
export function AlertsPanel({ body }: { body: SlackAlertsBody }) {
  if (body.none) {
    return <p className="quiet">No alert channels are set up.</p>;
  }
  return (
    <>
      {body.channels.map((channel) => (
        <Fragment key={channel.name}>
          <h4 className="conv">#{channel.name}</h4>
          <Rows rows={channel.rows} />
        </Fragment>
      ))}
      {body.quiet.length > 0 ? <p className="quiet">Quiet today: {body.quiet.join(", ")}</p> : null}
      {body.done.length > 0 ? (
        <DoneAccordion count={body.done.length}>
          <Rows rows={body.done} />
        </DoneAccordion>
      ) : null}
    </>
  );
}
