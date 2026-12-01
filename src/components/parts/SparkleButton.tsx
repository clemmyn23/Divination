import { useId, useState } from "react";

import { useServer } from "../../state/server.tsx";
import { Modal } from "../shell/Modal.tsx";

/**
 * A button that asks Claude for something: a draft or a summary. It is the only kind of
 * button that does. While Claude works for it, the same button stops that call; while
 * Claude works for another, it waits.
 */
export function SparkleButton({
  enricher,
  itemKey,
  label,
  again = false,
  confirm = "",
}: {
  enricher: string;
  itemKey: string;
  label: string;
  /** A rerun: ask for an item that already has an answer. */
  again?: boolean;
  /** A question to put first, when what is asked for is costly. Claude is asked only on a yes. */
  confirm?: string;
}) {
  const { online, busy, status, pending, act, press } = useServer();
  const name = `enrich:${enricher}:${itemKey}`;
  const job = status?.job?.name === name ? status.job : null;
  // Which run I asked to stop. A later run for the same item starts with a working Stop button.
  const [stoppedRun, setStoppedRun] = useState<number | null>(null);
  // The question is up. It lives here and not in the address bar: a reload should not ask again.
  const [asked, setAsked] = useState(false);
  const titleId = useId();
  const marks = {
    "data-enrich": enricher,
    "data-key": itemKey,
    ...(again ? { "data-again": "" } : {}),
  };

  if (job !== null) {
    const stopping = stoppedRun === job.startedAt;
    return (
      <button
        type="button"
        {...marks}
        data-stop=""
        disabled={stopping}
        onClick={async () => {
          setStoppedRun(job.startedAt);
          if (!(await act((api) => api.stopEnrich()))) {
            setStoppedRun(null);
          }
        }}
      >
        {stopping ? "Stopping…" : "Stop"}
      </button>
    );
  }

  const asking = pending?.id === name;
  const off = !online || busy || pending !== null;
  const ask = () => void press(name, (api) => api.enrich(enricher, itemKey, again));
  return (
    <>
      <button
        type="button"
        {...marks}
        disabled={off}
        onClick={() => (confirm === "" ? ask() : setAsked(true))}
      >
        {asking ? "Asking Claude…" : label}
      </button>
      {confirm === "" ? null : (
        <Modal
          className="confirm"
          aria-labelledby={titleId}
          open={asked}
          onClose={() => setAsked(false)}
        >
          <h2 id={titleId}>{label}?</h2>
          <p className="meta">{confirm}</p>
          <p className="answers">
            <button
              type="button"
              data-confirm=""
              disabled={off}
              onClick={() => {
                setAsked(false);
                ask();
              }}
            >
              {label}
            </button>
            <button type="button" onClick={() => setAsked(false)}>
              Cancel
            </button>
          </p>
        </Modal>
      )}
    </>
  );
}
