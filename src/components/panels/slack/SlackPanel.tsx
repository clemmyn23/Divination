import type { SlackThreadsBody, ThreadRow } from "../../../sources/slack/model.ts";
import { DoneAccordion } from "../../parts/Accordion.tsx";
import { Fold } from "../../parts/Fold.tsx";
import { Link } from "../../parts/Link.tsx";
import { SparkleButton } from "../../parts/SparkleButton.tsx";
import { Tick } from "../../parts/Tick.tsx";

function Threads({ threads }: { threads: ThreadRow[] }) {
  return (
    <ul className="items">
      {threads.map((thread) => (
        <li
          key={thread.doneKey}
          className={thread.needsYou ? "item thread needs-you" : "item thread"}
        >
          <Link text={thread.title} url={thread.url} />
          <p className="meta">{thread.meta.join(" · ")}</p>
          <Tick doneKey={thread.doneKey} done={thread.done} />
        </li>
      ))}
    </ul>
  );
}

/** Today's threads by group, the ones waiting on me first, each a title and one meta line. */
export function SlackPanel({ body }: { body: SlackThreadsBody }) {
  return (
    <>
      {body.quiet === undefined ? null : <p className="quiet">{body.quiet}</p>}
      {body.summarise ? (
        <SparkleButton enricher="slack-summary" itemKey="all" label="Summarise threads" />
      ) : null}
      {body.groups.map((group) => (
        <Fold key={group.name} name={group.name} heading={group.name}>
          <Threads threads={group.threads} />
        </Fold>
      ))}
      {body.done.length > 0 ? (
        <DoneAccordion count={body.done.length}>
          <Threads threads={body.done} />
        </DoneAccordion>
      ) : null}
    </>
  );
}
