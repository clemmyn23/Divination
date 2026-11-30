// What every stage is handed to reach the outside world: files, the network, programs,
// secrets, the clock and the log. A test swaps any of them for a stand-in.

import type { Config } from "../config/types.ts";

/** Every location the tool writes to. All of them live under `<root>/out`. */
export interface Paths {
  out: string;
  data(id: string): string;
  inbox(id: string): string;
  cache(...parts: string[]): string;
  site: string;
  logs: string;
  lock: string;
}

export interface HttpInit {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}

export interface Http {
  json<T>(url: string, init?: HttpInit): Promise<{ data: T; headers: Headers }>;
  /** The body as it came, for answers that are not JSON (a calendar file). */
  text(url: string, init?: HttpInit): Promise<{ data: string; headers: Headers }>;
}

export type Exec = (
  cmd: string,
  args: string[],
  opts?: {
    input?: string;
    env?: Record<string, string>;
    /** The folder the program runs in. The tool's own folder when left out. */
    cwd?: string;
    timeoutMs?: number;
    /** Called with each piece of output as it arrives. The whole output is still returned at the end. */
    onStdout?: (chunk: string) => void;
    /** Stops the program when it is aborted. A program that was stopped exits 130. */
    signal?: AbortSignal;
  },
) => Promise<{ code: number; stdout: string; stderr: string }>;

export interface Secrets {
  get(name: string): Promise<string | undefined>;
}

export interface Context {
  root: string;
  config: Config;
  paths: Paths;
  now: () => number;
  http: Http;
  exec: Exec;
  secrets: Secrets;
  log: (event: string, fields?: object) => void;
}
