// The page's connection to its server: what it last said, whether it is there, and how a
// press reaches it. Components read this with `useServer()` and work out their own label
// and whether they are switched off.

import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  type ReactNode,
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { type Answer, type Api, type PageView, type Status, useApi } from "./api.tsx";
import { statusQuery, viewQuery } from "./queries.ts";
import type { Connection } from "./status-text.ts";
import { rememberView } from "./view-memory.ts";

/** A button that was pressed and is waiting for the job it started: which one, and what had finished when it was pressed. */
export interface Pending {
  id: string;
  since: number | null;
}

type Action = (api: Api) => Promise<Answer>;

export interface Server {
  /** Whether the server has answered yet, and whether its last answer came. */
  connection: Connection;
  /** The server answered the last time it was asked. Everything that needs it is off otherwise. */
  online: boolean;
  status: Status | null;
  /** A refresh, a Claude call or a fix is running. */
  busy: boolean;
  /** Why the last press was not taken, until the server is next heard from. */
  note: string | null;
  pending: Pending | null;
  /** Run an action. True when the server took it. A refusal leaves a note; no answer means the server is gone. */
  act: (action: Action) => Promise<boolean>;
  /** `act`, with `id` marked pending until the job it started is over. Does nothing while something is pending. */
  press: (id: string, action: Action) => Promise<boolean>;
  /** While a hold is out, new data and a reload both wait. Returns the release. */
  hold: () => () => void;
}

const ServerContext = createContext<Server | null>(null);

/**
 * Polls the server's status and carries presses to it. When the status says the page's
 * data is newer than what the page was drawn from, the page model is asked for again and
 * the page redraws in place. When it says the server is not the one that drew the page,
 * the page reloads: its token is no longer good.
 * Both wait while something holds the page (an open review, a review on its way).
 */
/** Reload, keeping my place: the scroll positions and open accordions are put back after. */
const reloadPage = () => {
  rememberView();
  location.reload();
};

export function ServerProvider({
  reload = reloadPage,
  children,
}: {
  reload?: () => void;
  children: ReactNode;
}) {
  const api = useApi();
  const client = useQueryClient();
  const query = useQuery(statusQuery(api));
  const status = query.data ?? null;

  // When the server last answered. What is remembered about a press (why it was not taken,
  // that it got no answer) is remembered against this, and lapses when the server is next
  // heard from: no effect has to clear it.
  const heardAt = query.dataUpdatedAt;
  const [said, setSaid] = useState<{ note?: string; gone?: true; heardAt: number } | null>(null);
  const [pressed, setPressed] = useState<Pending | null>(null);
  const [holds, setHolds] = useState(0);

  const current = said !== null && said.heardAt === heardAt ? said : null;
  const note = current?.note ?? null;
  const connection: Connection =
    query.isError || current?.gone ? "offline" : status === null ? "waiting" : "online";
  const online = connection === "online";
  const busy = status?.job != null;

  // A pressed button waits until the job it started is over: until something has finished
  // that had not when it was pressed.
  const finishedAt = status?.lastJob?.finishedAt ?? null;
  const over = status !== null && !busy && finishedAt !== pressed?.since;
  const pending = pressed !== null && !over ? pressed : null;

  // What the page on screen was drawn from, and which start of the server drew it: the
  // page model says so itself. Measured against that, and not against the first status
  // heard, a change or a restart between the drawing and the first poll is still seen.
  // The model is only watched here; the route loads it.
  const drawnFrom = useQuery({ ...viewQuery(api), enabled: false }).data?.drawnFrom;
  const drawnAt = drawnFrom?.changedAt;
  const drawnBy = drawnFrom?.startedAt;
  const changedAt = status?.changedAt;
  const startedAt = status?.startedAt;
  // Each is done once for a given status, however many polls repeat it.
  const done = useRef<{ askedFor?: number; reloadedFor?: number }>({});
  useEffect(() => {
    if (
      changedAt === undefined ||
      startedAt === undefined ||
      drawnAt === undefined ||
      drawnBy === undefined
    ) {
      return;
    }
    if (holds > 0) {
      return; // nothing is pulled out from under an open review; this runs again when it lets go
    }
    if (startedAt !== drawnBy) {
      if (done.current.reloadedFor !== startedAt) {
        done.current.reloadedFor = startedAt;
        reload();
      }
      return;
    }
    if (changedAt > drawnAt && done.current.askedFor !== changedAt) {
      done.current.askedFor = changedAt;
      void client.invalidateQueries({ queryKey: viewQuery(api).queryKey });
    }
  }, [changedAt, startedAt, drawnAt, drawnBy, holds, reload, client, api]);

  const { mutateAsync } = useMutation({
    mutationFn: (action: Action) => action(api),
    onSuccess: (answer) => {
      if (answer.ok) {
        client.setQueryData(statusQuery(api).queryKey, answer.status);
      } else {
        const why =
          answer.code === 409
            ? "busy, try again in a moment"
            : `the server said no (${answer.code})`;
        setSaid({ note: why, heardAt });
      }
    },
    onError: () => {
      setSaid({ gone: true, heardAt });
      void client.invalidateQueries({ queryKey: statusQuery(api).queryKey });
    },
  });

  const act = useCallback(
    (action: Action) =>
      mutateAsync(action).then(
        (answer) => answer.ok,
        () => false,
      ),
    [mutateAsync],
  );

  const press = useCallback(
    async (id: string, action: Action) => {
      if (pending !== null) {
        return false;
      }
      setPressed({ id, since: finishedAt });
      const taken = await act(action);
      if (!taken) {
        setPressed(null);
      }
      return taken;
    },
    [pending, finishedAt, act],
  );

  const hold = useCallback(() => {
    setHolds((n) => n + 1);
    let released = false;
    return () => {
      if (!released) {
        released = true;
        setHolds((n) => n - 1);
      }
    };
  }, []);

  const server = useMemo<Server>(
    () => ({ connection, online, status, busy, note, pending, act, press, hold }),
    [connection, online, status, busy, note, pending, act, press, hold],
  );
  return <ServerContext value={server}>{children}</ServerContext>;
}

export function useServer(): Server {
  const server = use(ServerContext);
  if (server === null) {
    throw new Error("useServer needs a ServerProvider above it");
  }
  return server;
}

/** The page as data: what the route loaded, and whatever has replaced it since. */
export function useModel(): PageView {
  return useSuspenseQuery(viewQuery(useApi())).data;
}
