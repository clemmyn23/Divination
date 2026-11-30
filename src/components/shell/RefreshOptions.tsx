import type { FeedModel } from "../../core/pipeline/model.ts";
import { useServer } from "../../state/server.tsx";
import { Modal } from "./Modal.tsx";

/**
 * The refresh options: each source Claude reads, with a switch for whether Refresh now
 * reads it, what the timer does with it, and a button that reads it now. The server holds
 * my choices: a switch shows what it says, and one it will not take stays where it was.
 */
export function RefreshOptions({
  feeds,
  open,
  onClose,
}: {
  feeds: FeedModel[];
  open: boolean;
  onClose: () => void;
}) {
  const { online, busy, status, act } = useServer();
  const reads = new Map((status?.feeds ?? []).map((feed) => [feed.id, feed.onRefresh]));
  return (
    <Modal
      id="refresh-options"
      aria-labelledby="refresh-options-title"
      open={open}
      onClose={onClose}
    >
      <h2 id="refresh-options-title">Refresh options</h2>
      {feeds.length === 0 ? (
        <p className="quiet">No source is read by Claude: every one is fetched directly.</p>
      ) : (
        <>
          <p className="meta">
            Refresh now always fetches what it can fetch itself. Claude reads these, which takes
            longer and costs a little each time.
          </p>
          <ul className="feeds">
            {feeds.map((feed) => (
              <li key={feed.id} className="feed">
                <label>
                  <input
                    type="checkbox"
                    autoComplete="off"
                    data-reads={feed.id}
                    checked={reads.get(feed.id) === true}
                    disabled={!online}
                    onChange={(event) => {
                      // Read now: by the time the server is asked, the box is back to what it holds.
                      const on = event.target.checked;
                      void act((api) => api.setReads(feed.id, on));
                    }}
                  />{" "}
                  <strong>{feed.title}</strong> <span className="hint">on Refresh now</span>
                </label>
                <span className="meta">{feed.timer}</span>
                <button
                  type="button"
                  data-feed={feed.id}
                  disabled={!online || busy}
                  onClick={() => void act((api) => api.readNow(feed.id))}
                >
                  Read now
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <button id="refresh-options-close" type="button" onClick={onClose}>
        Close
      </button>
    </Modal>
  );
}
