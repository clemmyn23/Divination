import { Fragment } from "react";

import type { AttentionItem } from "../../core/pipeline/types.ts";
import { Tag } from "./Tag.tsx";
import { Who } from "./Who.tsx";

/** Why an item is waiting: its parts when it has them, lozenges and all, otherwise its plain reason. */
export function Reason({ item }: { item: AttentionItem }) {
  if (!item.parts) {
    return <span className="reason">{item.reason}</span>;
  }
  return (
    <span className="reason">
      {item.parts.map((part, index) => (
        // The parts of one item never change order, so their place is their key.
        // oxlint-disable-next-line react/no-array-index-key
        <Fragment key={index}>
          {index > 0 ? " " : null}
          {typeof part === "string" ? (
            part
          ) : "who" in part ? (
            <Who name={part.who} />
          ) : (
            <Tag text={part.tag} crew={part.kind === "crew"} />
          )}
        </Fragment>
      ))}
    </span>
  );
}
