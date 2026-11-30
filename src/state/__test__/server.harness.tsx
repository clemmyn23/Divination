import { useEffect, useRef } from "react";

import { useModel, useServer } from "../server.tsx";
import { statusText } from "../status-text.ts";

/** Draws what the page knows of its server, so a test can read it. */
export function Probe() {
  const server = useServer();
  return (
    <dl>
      <dd data-testid="connection">{server.connection}</dd>
      <dd data-testid="status">{statusText(server.status, server.connection, server.note)}</dd>
      <dd data-testid="busy">{String(server.busy)}</dd>
      <dd data-testid="pending">{server.pending?.id ?? "none"}</dd>
      <dd data-testid="today">{useModel().today}</dd>
      <button type="button" onClick={() => void server.act((api) => api.setLive(false))}>
        pause
      </button>
      <button
        type="button"
        onClick={() => void server.press("fix:o/r#8", (api) => api.fix("o/r#8"))}
      >
        fix
      </button>
      <button type="button" onClick={() => void server.press("other", (api) => api.refresh())}>
        other
      </button>
    </dl>
  );
}

/** Holds the page from the moment it is drawn until its button is pressed. */
export function Holder() {
  const { hold } = useServer();
  const release = useRef<() => void>(() => {});
  useEffect(() => {
    release.current = hold();
    return () => release.current();
  }, [hold]);
  return (
    <button type="button" onClick={() => release.current()}>
      release
    </button>
  );
}
