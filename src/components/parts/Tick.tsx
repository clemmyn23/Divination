import { useState } from "react";

import { useServer } from "../../state/server.tsx";

/**
 * The small button on a line that marks it done, or takes the mark back. Once pressed it
 * waits for the page to show the change; if the server will not take it, it comes back.
 */
export function Tick({ doneKey, done }: { doneKey: string; done: boolean }) {
  const { online, act } = useServer();
  // What `done` was when the button was pressed. While it still is that, the press is on its way.
  const [sentWhen, setSentWhen] = useState<boolean | null>(null);
  const label = done ? "Mark as not done" : "Mark as done";
  return (
    <button
      type="button"
      className="tick"
      data-done={doneKey}
      data-state={done ? "done" : "open"}
      title={label}
      aria-label={label}
      disabled={!online || sentWhen === done}
      onClick={async () => {
        setSentWhen(done);
        if (!(await act((api) => api.setDone(doneKey, !done)))) {
          setSentWhen(null);
        }
      }}
    >
      ✓
    </button>
  );
}
