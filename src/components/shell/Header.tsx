import { useServer } from "../../state/server.tsx";
import { breakdown, statusText } from "../../state/status-text.ts";
import { LABELS, useTheme } from "../../state/theme.ts";
import { NeedsYouBadge } from "./NeedsYouBadge.tsx";

/** The top bar: the controls, the title and the date, and the mascot with the count. */
export function Header({
  today,
  needsYou,
  onOpenLog,
  onOpenOptions,
}: {
  today: string;
  needsYou: number;
  onOpenLog: () => void;
  onOpenOptions: () => void;
}) {
  const { connection, online, busy, status, note, act } = useServer();
  const { theme, next } = useTheme();
  const live = status?.live ?? true;
  return (
    <header>
      <div id="controls">
        <button
          id="live-toggle"
          type="button"
          disabled={!online}
          onClick={() => void act((api) => api.setLive(!live))}
        >
          {live ? "Pause" : "Start"}
        </button>
        <button
          id="refresh-now"
          type="button"
          disabled={!online || busy}
          onClick={() => void act((api) => api.refresh())}
        >
          Refresh now
        </button>
        {/* The refresh options open and close with or without the server. */}
        <button
          id="refresh-options-open"
          type="button"
          title="Refresh options"
          aria-label="Refresh options"
          aria-haspopup="dialog"
          aria-controls="refresh-options"
          onClick={onOpenOptions}
        >
          ⚙
        </button>
        {/* The status opens the activity log. It works with the server down too, to say so. */}
        <button
          id="live-status"
          type="button"
          aria-haspopup="dialog"
          aria-controls="activity-log"
          onClick={onOpenLog}
        >
          {statusText(status, connection, note)}
        </button>
        {/* A div, as the old page draws it: the styles place this element by what it is. */}
        {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role */}
        <div id="activity-pop" role="status">
          {breakdown(status?.sources ?? [])}
        </div>
        <button
          id="theme-toggle"
          type="button"
          title="Switch between following the system, light and dark"
          onClick={next}
        >
          {LABELS[theme]}
        </button>
      </div>
      <div className="masthead">
        <h1>Divination</h1>
        <p className="today">{today}</p>
      </div>
      <NeedsYouBadge count={needsYou} />
    </header>
  );
}
