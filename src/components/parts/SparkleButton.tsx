import { useState } from "react";

import { useServer } from "../../state/server.tsx";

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
}: {
  enricher: string;
  itemKey: string;
  label: string;
  /** A rerun: ask for an item that already has an answer. */
  again?: boolean;
}) {
  const { online, busy, status, pending, act, press } = useServer();
  const name = `enrich:${enricher}:${itemKey}`;
  const job = status?.job?.name === name ? status.job : null;
  // Which run I asked to stop. A later run for the same item starts with a working Stop button.
  const [stoppedRun, setStoppedRun] = useState<number | null>(null);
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
  return (
    <button
      type="button"
      {...marks}
      disabled={!online || busy || pending !== null}
      onClick={() => void press(name, (api) => api.enrich(enricher, itemKey, again))}
    >
      {asking ? "Asking Claude…" : label}
    </button>
  );
}
