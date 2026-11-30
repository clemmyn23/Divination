import { useForm } from "@tanstack/react-form";
import { useEffect, useState } from "react";

import type { DraftModel, QueueItem } from "../../../sources/github/model.ts";
import { useApi } from "../../../state/api.tsx";
import { useServer } from "../../../state/server.tsx";
import { CopyButton } from "../../parts/CopyButton.tsx";
import { Link } from "../../parts/Link.tsx";
import { Tag } from "../../parts/Tag.tsx";
import { Who } from "../../parts/Who.tsx";
import { Modal } from "../../shell/Modal.tsx";
import {
  EVENTS,
  freshValues,
  hasSomething,
  keep,
  kept,
  postLabel,
  postedText,
  toRequest,
} from "./review-state.ts";
import { notes } from "./ReviewDraft.tsx";

const OUT_OF_DATE =
  "Not posted: this page is out of date. Close the review and open it again; your ticks are kept.";
// No answer is not a no: the request may have reached GitHub before the server went.
const NO_ANSWER =
  "The server did not answer, so the review may or may not have been posted. Check the PR before pressing Post again.";

/**
 * A drafted review, opened up: every note with a checkbox and its text to edit, a box for
 * my own message, the kind of review, and the button that posts what is ticked to the PR.
 * This is the one place a review is sent from, and a press of Post is the only thing
 * that sends it.
 *
 * The boxes are `autocomplete="off"` so that the browser does not refill them after a
 * reload: only what this page kept is put back, and only on the very draft it was kept for.
 */
export function ReviewDialog({
  item,
  draft,
  open,
  onClose,
}: {
  item: QueueItem;
  draft: DraftModel;
  open: boolean;
  onClose: () => void;
}) {
  const api = useApi();
  const { online, hold } = useServer();
  const key = item.reviewKey;
  const { fingerprint } = draft;
  // How the draft first shows. This dialog is drawn afresh for a rerun, so it never changes.
  const [fresh] = useState(() => freshValues(draft));
  const [posting, setPosting] = useState(false);
  // Sent, or on its way: this dialog does not offer the same review twice.
  const [sent, setSent] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  const form = useForm({
    defaultValues: fresh,
    onSubmit: async ({ value }) => {
      if (posting || sent) {
        return;
      }
      setPosting(true);
      // Its ticks stop being kept as it is sent, not when it is answered: whatever happens
      // to this page meanwhile, it does not come back offering the same review again.
      setSent(true);
      keep(key, fingerprint, null);
      setSaid("Posting…");
      const notSent = (why: string) => {
        setSent(false);
        keep(key, fingerprint, value); // kept again, for the next try
        setSaid(why);
      };
      try {
        const answer = await api.postReview(toRequest(key, draft, value));
        if (answer.ok) {
          setSaid(postedText(answer.posted));
        } else if (answer.code === 403) {
          notSent(OUT_OF_DATE);
        } else {
          notSent(`Not posted: ${answer.error}`);
        }
      } catch {
        notSent(NO_ANSWER);
      }
      setPosting(false);
    },
  });

  // Once the page has taken over: put back what this tab kept for this very draft.
  useEffect(() => {
    form.reset(kept(key, fingerprint, fresh));
  }, [form, key, fingerprint, fresh]);

  // An open review is not pulled out from under me, and nor is one on its way: the page
  // neither redraws nor reloads until it is closed and answered.
  useEffect(() => (open || posting ? hold() : undefined), [open, posting, hold]);

  return (
    <Modal
      className="review-dialog"
      data-review={key}
      data-draft={fingerprint}
      aria-label={`Review of ${item.title}`}
      open={open}
      onClose={onClose}
      // Something was ticked or typed: keep it, unless this review has gone.
      onChange={() => {
        if (!sent) {
          keep(key, fingerprint, form.state.values);
        }
      }}
    >
      <h2>
        <Link text={item.title} url={item.url} />
      </h2>
      <p className="meta">
        {item.key} · <Who name={item.author} /> · <Tag text={`Draft says: ${draft.verdict}`} /> ·{" "}
        {notes(draft.findings.length)}
      </p>
      <div className="review-notes">
        {fresh.picks.map((entry, index) => {
          // The summary comes first; note `n` of the draft is entry `n + 1`.
          const finding = entry.pick === "summary" ? undefined : draft.findings[index - 1];
          const where = finding ? `${finding.file}:${finding.line}` : "Summary";
          return (
            <div
              key={entry.pick}
              className="finding"
              {...(finding ? { "data-severity": finding.severity } : {})}
            >
              <div className="note-head">
                <label className="pick">
                  <form.Field name={`picks[${index}].on`}>
                    {(field) => (
                      <input
                        type="checkbox"
                        autoComplete="off"
                        data-pick={entry.pick}
                        checked={field.state.value}
                        onChange={(event) => field.handleChange(event.target.checked)}
                      />
                    )}
                  </form.Field>{" "}
                  <span className="where">{where}</span>
                </label>{" "}
                {finding ? (
                  <>
                    <span className="severity">{finding.severity}</span>
                    {/* The note as it reads now, edits and all. */}
                    <CopyButton
                      inDialog
                      label="Copy"
                      text={() => form.state.values.picks[index].text}
                    />
                  </>
                ) : (
                  <span className="hint">goes in the overall comment</span>
                )}
              </div>
              <form.Field name={`picks[${index}].text`}>
                {(field) => (
                  <textarea
                    data-text=""
                    autoComplete="off"
                    rows={finding ? 4 : 3}
                    aria-label={finding ? `Note on ${where}` : "Summary"}
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                  />
                )}
              </form.Field>
            </div>
          );
        })}
      </div>
      <div className="review-post">
        <form.Field name="message">
          {(field) => (
            <textarea
              data-message=""
              autoComplete="off"
              rows={2}
              placeholder="Your message. It goes first."
              aria-label="Your message"
              value={field.state.value}
              onChange={(event) => field.handleChange(event.target.value)}
            />
          )}
        </form.Field>
        <div className="review-kind" role="radiogroup" aria-label="Kind of review">
          <form.Field name="event">
            {(field) =>
              EVENTS.map(([value, label]) => (
                <label key={value}>
                  <input
                    type="radio"
                    autoComplete="off"
                    name={`event:${key}`}
                    value={value}
                    checked={field.state.value === value}
                    onChange={() => field.handleChange(value)}
                  />{" "}
                  {label}
                </label>
              ))
            }
          </form.Field>
        </div>
        <button type="button" data-review-close="" onClick={onClose}>
          Close
        </button>
        {/* The Post button says what it will send, and is off when there is nothing to send. */}
        <form.Subscribe selector={(state) => state.values}>
          {(values) => {
            const request = toRequest(key, draft, values);
            return (
              <button
                type="button"
                data-review-post=""
                disabled={!online || posting || sent || !hasSomething(request)}
                onClick={() => void form.handleSubmit()}
              >
                {postLabel(request)}
              </button>
            );
          }}
        </form.Subscribe>
      </div>
      {/* A paragraph, as the old page draws it: the styles place this element by what it is. */}
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role */}
      <p className="review-status" role="status">
        {said ?? draft.posted}
      </p>
    </Modal>
  );
}
