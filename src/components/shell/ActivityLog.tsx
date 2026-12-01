import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { type LogLine, appendMore, formatLog, mergeLine } from "../../state/activity.ts";
import { Modal } from "./Modal.tsx";

const STREAM = "/api/activity/stream";

type Link = "connecting" | "live" | "reconnecting" | "down";

const SAYS: Record<Link, string> = {
  connecting: "connecting…",
  live: "● live",
  reconnecting: "reconnecting…",
  down: "not connected",
};

const openStream = (url: string): EventSource => new EventSource(url);

const canStream = (stream: (url: string) => EventSource) =>
  stream !== openStream || typeof EventSource === "function";

/**
 * Follow the server's activity stream for as long as this is drawn. `beforeDraw` is
 * called just before new lines are put on the page, while the old ones are still there.
 */
function useLog(
  stream: (url: string) => EventSource,
  beforeDraw: () => void,
): { entries: LogLine[]; link: Link } {
  const [entries, setEntries] = useState<LogLine[]>([]);
  const [link, setLink] = useState<Link>(() => (canStream(stream) ? "connecting" : "down"));

  useEffect(() => {
    if (!canStream(stream)) {
      return undefined;
    }
    let held: LogLine[] = [];
    let connected = false;
    let frame = 0;
    // Text can arrive many times a second; draw at most once a frame.
    const draw = () => {
      if (frame === 0) {
        frame = requestAnimationFrame(() => {
          frame = 0;
          beforeDraw();
          setEntries(held);
        });
      }
    };
    const source = stream(STREAM);
    source.addEventListener("open", () => {
      connected = true;
      setLink("live");
    });
    // The browser reconnects by itself, and tells the server the last line it saw.
    source.addEventListener("error", () => {
      setLink(connected ? "reconnecting" : "down");
    });
    source.addEventListener("line", (event) => {
      held = mergeLine(held, JSON.parse((event as MessageEvent<string>).data) as LogLine);
      draw();
    });
    source.addEventListener("more", (event) => {
      const more = JSON.parse((event as MessageEvent<string>).data) as { id: number; text: string };
      held = appendMore(held, more);
      draw();
    });
    return () => {
      source.close();
      cancelAnimationFrame(frame);
    };
  }, [stream, beforeDraw]);

  return { entries, link };
}

/** The log while its dialog is open: whether it is live, and its lines. */
function Following({ stream }: { stream: (url: string) => EventSource }) {
  const lines = useRef<HTMLPreElement>(null);
  // Stay on the newest line, unless I have scrolled up to read something. Whether I have
  // is looked at just before new lines are drawn, while the box still holds the old ones.
  const stick = useRef(true);
  const look = useCallback(() => {
    const box = lines.current;
    stick.current = box === null || box.scrollTop + box.clientHeight >= box.scrollHeight - 8;
  }, []);
  const { entries, link } = useLog(stream, look);
  useLayoutEffect(() => {
    const box = lines.current;
    if (box !== null && stick.current) {
      box.scrollTop = box.scrollHeight;
    }
  });

  const empty =
    link === "down"
      ? "The server is not running, so there is no log to show."
      : "Nothing has happened since the server started.";
  return (
    <>
      <h2 id="activity-title">
        Activity <span id="activity-live">{SAYS[link]}</span>
      </h2>
      <pre id="activity-lines" ref={lines}>
        {entries.length > 0 ? formatLog(entries) : empty}
      </pre>
    </>
  );
}

/**
 * The log behind the status: everything the server has done since it started. It is not
 * fetched: while the dialog is open the server pushes each line as it is logged, and the
 * pieces of a line Claude is still writing. Closed, it follows nothing; opened again, it
 * starts over, and the server sends everything it has.
 */
export function ActivityLog({
  open,
  onClose,
  stream = openStream,
}: {
  open: boolean;
  onClose: () => void;
  /** How to connect. A test passes a stand-in. */
  stream?: (url: string) => EventSource;
}) {
  return (
    <Modal id="activity-log" aria-labelledby="activity-title" open={open} onClose={onClose}>
      {open ? (
        <Following stream={stream} />
      ) : (
        <>
          <h2 id="activity-title">
            Activity <span id="activity-live" />
          </h2>
          <pre id="activity-lines" />
        </>
      )}
      <button id="activity-close" type="button" onClick={onClose}>
        Close
      </button>
    </Modal>
  );
}
