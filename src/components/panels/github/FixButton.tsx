import { useState } from "react";

import { useServer } from "../../../state/server.tsx";

/**
 * The button that starts a fix: Claude edits files in a throwaway worktree and the
 * server pushes the result to that PR's branch. For one PR, or for every one that can
 * be fixed, one at a time. While a Fix all runs, its own button stops it after the PR
 * in hand; a fix in hand is never cut short.
 */
export function FixButton(props: { prKey: string } | { all: number }) {
  const { online, busy, status, pending, act, press } = useServer();
  // The run I asked to stop, until the server says it is stopping.
  const [asked, setAsked] = useState<number | null>(null);
  const key = "all" in props ? "all" : props.prKey;
  const name = `fix:${key}`;
  const title = "all" in props ? `Fixes ${props.all} PRs, one at a time` : undefined;

  const job = key === "all" && status?.job?.name === "fix:all" ? status.job : null;
  if (job !== null) {
    const stopping = status?.fix?.stopping === true;
    return (
      <button
        type="button"
        data-fix="all"
        title={title}
        disabled={stopping || asked === job.startedAt}
        onClick={async () => {
          setAsked(job.startedAt);
          if (!(await act((api) => api.stopFix()))) {
            setAsked(null);
          }
        }}
      >
        {stopping ? "Stopping after this one…" : "Stop after this one"}
      </button>
    );
  }

  return (
    <button
      type="button"
      data-fix={key}
      title={title}
      disabled={!online || busy || pending !== null}
      onClick={() => void press(name, (api) => api.fix(key))}
    >
      {pending?.id === name ? "Fixing…" : key === "all" ? "Fix all" : "Fix"}
    </button>
  );
}
