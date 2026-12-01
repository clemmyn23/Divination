import type { AttentionItem } from "../../core/pipeline/types.ts";
import { StaleAccordion } from "../parts/Accordion.tsx";
import { Link } from "../parts/Link.tsx";
import { Reason } from "../parts/Reason.tsx";
import { Tick } from "../parts/Tick.tsx";

function AttentionList({ items }: { items: AttentionItem[] }) {
  return (
    <ol className="attention">
      {items.map((item) => (
        <li key={item.key}>
          <Link text={item.title} url={item.url} /> <Reason item={item} />
          {item.doneKey ? <Tick doneKey={item.doneKey} done={false} /> : null}
        </li>
      ))}
    </ol>
  );
}

/**
 * Everything that is waiting on me, from every source, as the first panel on the page.
 * Old items are folded into an accordion below the list and are not counted.
 */
export function AttentionPanel({
  items,
  stale,
}: {
  items: AttentionItem[];
  stale: AttentionItem[];
}) {
  return (
    <aside id="attention" className="panel tint-accent" data-size="short">
      <div className="panel-head">
        <h2>Needs you</h2>
        <p className="updated">{items.length}</p>
      </div>
      <div className="panel-body">
        {items.length === 0 ? (
          <p className="quiet">Nothing needs you. Enjoy the calm.</p>
        ) : (
          <AttentionList items={items} />
        )}
        {stale.length > 0 ? (
          <StaleAccordion count={stale.length}>
            <AttentionList items={stale} />
          </StaleAccordion>
        ) : null}
      </div>
    </aside>
  );
}
