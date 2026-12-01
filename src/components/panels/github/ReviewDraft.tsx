import type { DraftModel } from "../../../sources/github/model.ts";
import { CopyButton } from "../../parts/CopyButton.tsx";

/** How many notes a draft has, in words. */
export const notes = (count: number): string => `${count} ${count === 1 ? "note" : "notes"}`;

/** A drafted review, folded: its verdict and note count in the heading, each note with a Copy button inside. */
export function ReviewDraft({ draft }: { draft: DraftModel }) {
  return (
    <details className="review">
      <summary>
        Draft: {draft.verdict} · {notes(draft.findings.length)}
      </summary>
      <p>{draft.summary}</p>
      {draft.findings.map((finding, index) => (
        // A draft's notes never change order: a rerun is a new draft, drawn afresh.
        // oxlint-disable-next-line react/no-array-index-key
        <div key={index} className="finding">
          <p className="where">
            {finding.file}:{finding.line} · {finding.severity}
          </p>
          <pre>{finding.comment}</pre>
          <CopyButton text={finding.comment} label="Copy comment" />
        </div>
      ))}
    </details>
  );
}
