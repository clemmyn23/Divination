// The one runtime of this process, and this process's page token. Server-only: nothing
// that runs in the browser may import this file.

import { randomBytes } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { fixtureEnrich, fixtureEntries } from "../../test/fixtures/page/entries.ts";
import { loadConfig } from "../core/config/load.ts";
import { pageModel } from "../core/pipeline/model.ts";
import { enabledSources } from "../core/pipeline/sources.ts";
import { createContext } from "../core/platform/context.ts";
import { sources } from "../sources/index.ts";
import type { ActivityLine } from "./activity.ts";
import { type Answer, type Runtime, type Status, createRuntime } from "./runtime.ts";

/** What the page's server functions need of a runtime. The fixture runtime is one of these too. */
export type PageRuntime = Pick<
  Runtime,
  | "status"
  | "view"
  | "setLive"
  | "refresh"
  | "readNow"
  | "setReads"
  | "setDone"
  | "enrich"
  | "stopEnrich"
  | "fix"
  | "stopFix"
  | "postReview"
  | "busy"
  | "start"
  | "close"
> & { activity: Pick<Runtime["activity"], "lines" | "linesAfter" | "subscribe"> };

const REFUSED = { ok: false, code: 409, error: "fixtures mode: nothing is done" } as const;

/**
 * A runtime that draws the invented sample page and does nothing else: it has no timer,
 * reads nothing, and refuses every action. It is what the app runs on when
 * DIVINATION_FIXTURES=1, which is how the app can be started, looked at and tested
 * without anything reaching Slack, GitHub or Claude.
 */
export function fixtureRuntime(now: () => number, root = process.cwd()): PageRuntime {
  // The committed defaults and nothing of mine: the sample page reads the same for anyone.
  const blank = mkdtempSync(join(tmpdir(), "divination-fixtures-"));
  mkdirSync(join(blank, "config"));
  cpSync(join(root, "config", "defaults.yaml"), join(blank, "config", "defaults.yaml"));
  const config = loadConfig(blank);

  const startedAt = now();
  const entries = () => fixtureEntries(now(), config.me.timezone);
  const line: ActivityLine = {
    id: 1,
    at: startedAt,
    level: "info",
    text: "fixtures mode: this is the sample page, and nothing here does anything",
  };
  const refuse = (): Answer => REFUSED;

  return {
    status: (): Status => ({
      live: false,
      nextTickAt: null,
      changedAt: 1,
      startedAt,
      sources: entries().map(({ source, envelope }) => ({
        id: source.id,
        title: source.title,
        state: "ok" as const,
        at: envelope.collectedAt,
      })),
      feeds: [],
      job: null,
      lastJob: null,
      fix: null,
    }),
    view: () => ({
      ...pageModel({
        view: { now: now(), config, enrich: fixtureEnrich(), done: {} },
        entries: entries(),
      }),
      drawnFrom: { changedAt: 1, startedAt },
    }),
    activity: {
      lines: () => [line],
      linesAfter: (id) => (id < line.id ? [line] : []),
      subscribe: () => () => {},
    },
    setLive: refuse,
    refresh: refuse,
    readNow: refuse,
    setReads: refuse,
    setDone: refuse,
    enrich: refuse,
    stopEnrich: refuse,
    fix: refuse,
    stopFix: refuse,
    postReview: async () => REFUSED,
    busy: () => false,
    start() {},
    close() {},
  };
}

interface Slot {
  runtime: PageRuntime;
  token: string;
}

// Kept on globalThis, not in this module: the dev server loads a module again when it
// changes, and a second runtime would mean a second timer and a second job queue.
const SLOT = Symbol.for("divination.runtime");

function create(): Slot {
  // A fresh token on every start. Only a page this server drew can know it.
  const token = randomBytes(24).toString("hex");
  const root = process.env.DIVINATION_ROOT ?? process.cwd();
  if (process.env.DIVINATION_FIXTURES === "1") {
    return { token, runtime: fixtureRuntime(() => Date.now(), root) };
  }
  const ctx = createContext(root);
  const runtime = createRuntime(ctx, enabledSources(ctx.config, sources));
  runtime.start();
  return { token, runtime };
}

function slot(): Slot {
  const held = globalThis as { [SLOT]?: Slot };
  return (held[SLOT] ??= create());
}

/** This process's runtime, made the first time it is asked for. */
export const runtime = (): PageRuntime => slot().runtime;

/** This process's page token: 24 random bytes as hex, made once. */
export const pageToken = (): string => slot().token;
