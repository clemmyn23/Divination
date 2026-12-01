import type { MyItem, MyPrsBody } from "../../../sources/github/mine.model.ts";
import { DoneAccordion, StaleAccordion } from "../../parts/Accordion.tsx";
import { Fold } from "../../parts/Fold.tsx";
import { Link } from "../../parts/Link.tsx";
import { Tag } from "../../parts/Tag.tsx";
import { Tick } from "../../parts/Tick.tsx";
import { FixButton } from "./FixButton.tsx";
import { CiMark, SizeMark } from "./Marks.tsx";

function Item({ item }: { item: MyItem }) {
  return (
    <li className={item.needsYou ? "item pr needs-you" : "item pr"}>
      <Link text={item.title} url={item.url} />
      <p className="meta">
        {item.key} · <SizeMark additions={item.additions} deletions={item.deletions} /> ·{" "}
        <CiMark ci={item.ci} />
        {item.verdict === "" ? null : (
          <>
            {" "}
            · <Tag text={item.verdict} />
          </>
        )}
        {item.why === "" ? null : ` · ${item.why}`}
      </p>
      {item.fixNote === "" ? null : <p className="fix-note">{item.fixNote}</p>}
      {item.canFix ? <FixButton prKey={item.key} /> : null}
      <Tick doneKey={item.doneKey} done={item.done} />
    </li>
  );
}

function Items({ items }: { items: MyItem[] }) {
  return (
    <ul className="items">
      {items.map((item) => (
        <Item key={item.doneKey} item={item} />
      ))}
    </ul>
  );
}

/**
 * My own open PRs, grouped by what each is waiting on, one title and one meta line each.
 * A PR that can be fixed has a Fix button, and one that has been tried says what the last
 * attempt did. Each group folds shut under its heading.
 */
export function MyPrsPanel({ body }: { body: MyPrsBody }) {
  if (body.groups.length === 0 && body.stale.length === 0 && body.done.length === 0) {
    return <p className="quiet">No open PRs of yours.</p>;
  }
  return (
    <>
      {body.groups.map((group) => (
        <Fold key={group.on} name={group.on} heading={`${group.title} · ${group.items.length}`}>
          {group.fixAll > 0 ? <FixButton all={group.fixAll} /> : null}
          <Items items={group.items} />
        </Fold>
      ))}
      {body.stale.length > 0 ? (
        <StaleAccordion count={body.stale.length}>
          <Items items={body.stale} />
        </StaleAccordion>
      ) : null}
      {body.done.length > 0 ? (
        <DoneAccordion count={body.done.length}>
          <Items items={body.done} />
        </DoneAccordion>
      ) : null}
    </>
  );
}
