import type { QueueBody, QueueItem } from "../../../sources/github/model.ts";
import { DoneAccordion, StaleAccordion } from "../../parts/Accordion.tsx";
import { Fold } from "../../parts/Fold.tsx";
import { Link } from "../../parts/Link.tsx";
import { SparkleButton } from "../../parts/SparkleButton.tsx";
import { Tag } from "../../parts/Tag.tsx";
import { Tick } from "../../parts/Tick.tsx";
import { Who } from "../../parts/Who.tsx";
import { useDialogs } from "../../shell/dialogs.tsx";
import { CiMark, SizeMark } from "./Marks.tsx";
import { ReviewDialog } from "./ReviewDialog.tsx";
import { ReviewDraft } from "./ReviewDraft.tsx";

/** The lozenge on a PR raised by a member of the review crew: such a PR may bypass the crew's review. */
const CREW = "raised by crew member";

function Item({ item }: { item: QueueItem }) {
  const dialogs = useDialogs();
  const { draft } = item;
  return (
    <li className={item.needsYou ? "item pr needs-you" : "item pr"}>
      <Link text={item.title} url={item.url} />
      <p className="meta">
        {item.key} · <Who name={item.author} /> ·{" "}
        <SizeMark additions={item.additions} deletions={item.deletions} /> · <CiMark ci={item.ci} />{" "}
        · <Tag text={item.request} />
        {item.byCrew ? (
          <>
            {" "}
            · <Tag text={CREW} crew />
          </>
        ) : null}
        {item.why === "" ? null : ` · ${item.why}`}
      </p>
      {item.needsYou && draft === undefined ? (
        <SparkleButton
          enricher="pr-review"
          itemKey={item.reviewKey}
          label="Draft review"
          confirm={item.confirmReview}
        />
      ) : null}
      {draft === undefined ? null : (
        <>
          <ReviewDraft draft={draft} />
          <button
            type="button"
            data-review-open={item.reviewKey}
            onClick={() => dialogs.open({ review: item.reviewKey })}
          >
            Open review
          </button>{" "}
          {/* Keyed by the draft: a rerun is a new draft, and its dialog starts clean. */}
          <ReviewDialog
            key={draft.fingerprint}
            item={item}
            draft={draft}
            open={dialogs.review === item.reviewKey}
            onClose={dialogs.close}
          />
          {/* A draft can be asked for again: a rerun replaces it, and a rerun that fails keeps it. */}
          <SparkleButton
            enricher="pr-review"
            itemKey={item.reviewKey}
            label="Rerun review"
            again
            confirm={item.confirmReview}
          />
          {draft.posted === "" ? null : <p className="fix-note">{draft.posted}</p>}
        </>
      )}
      <Tick doneKey={item.doneKey} done={item.done} />
    </li>
  );
}

function Items({ items }: { items: QueueItem[] }) {
  return (
    <ul className="items">
      {items.map((item) => (
        <Item key={item.reviewKey} item={item} />
      ))}
    </ul>
  );
}

/**
 * The review queue: PRs grouped by what to do with them, one title and one meta line
 * each. Old PRs are folded into one accordion at the end, and ticked-off ones into another.
 */
export function QueuePanel({ body }: { body: QueueBody }) {
  if (body.groups.length === 0 && body.stale.length === 0 && body.done.length === 0) {
    return <p className="quiet">No reviews waiting.</p>;
  }
  return (
    <>
      {body.groups.map((group) => (
        <Fold key={group.id} name={group.id} heading={`${group.title} · ${group.items.length}`}>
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
