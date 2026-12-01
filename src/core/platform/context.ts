import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

import { loadConfig } from "../config/load.ts";
import { createSecrets } from "../secrets/secrets.ts";
import { realExec } from "./exec.ts";
import { createHttp } from "./http.ts";
import { createPaths } from "./paths.ts";
import type { Context } from "./types.ts";

/** Build what every stage receives. Anything in `overrides` replaces the real service. */
export function createContext(root: string, overrides: Partial<Context> = {}): Context {
  const config = overrides.config ?? loadConfig(root);
  const paths = overrides.paths ?? createPaths(root);
  const exec = overrides.exec ?? realExec;
  const now = overrides.now ?? (() => Date.now());

  const log = (event: string, fields: object = {}) => {
    // Claude's words arrive a few at a time while it writes; they are for the page's
    // activity view, not one line each in the log file. Its whole answer is logged as `llm`.
    if (event === "llm-text") {
      return;
    }
    mkdirSync(paths.logs, { recursive: true });
    appendFileSync(
      join(paths.logs, "events.jsonl"),
      JSON.stringify({ at: now(), event, ...fields }) + "\n",
    );
  };

  return {
    root,
    config,
    paths,
    now,
    http: createHttp(),
    exec,
    secrets: createSecrets(process.env, exec),
    log,
    ...overrides,
  };
}
