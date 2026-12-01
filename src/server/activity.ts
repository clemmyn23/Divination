// What the server is doing and what it did: each source's progress during a refresh, and
// a short log of refreshes and Claude calls. It is built from the events the rest of the
// tool already reports through `ctx.log`, so nothing here calls anything or costs anything.
// A listener (the page's open log) hears each line as it is said.

export interface SourceState {
  id: string;
  title: string;
  /** `running` while it is being read; otherwise how the last read went. */
  state: "ok" | "failed" | "running";
  /** When its data was last read successfully. 0 means never. */
  at: number;
  /** How long the last read took. */
  ms?: number;
  error?: string;
  /** Fed by hand through its inbox rather than fetched. */
  byHand?: boolean;
  /** When the read in progress began. */
  startedAt?: number;
  /** The read in progress is Claude's, started by Refresh now. */
  asking?: boolean;
}

export interface ActivityLine {
  /** Goes up with every line, across restarts too, so a page can ask for what it has not seen. */
  id: number;
  at: number;
  level: "info" | "error";
  /** One line, or a line followed by indented detail. */
  text: string;
}

/** What a listener is told: a new line, or more text for the line Claude is still writing. */
export type ActivityUpdate =
  | { type: "line"; line: ActivityLine }
  | { type: "more"; id: number; text: string };

const MAX_LINES = 300;
/** The most text one line may grow to while Claude writes it. */
const STREAM_MAX = 4000;

type Fields = Record<string, unknown>;

/** `1.2 s`, `42 s`, `0 s`. */
function seconds(ms: unknown): string {
  const s = Number(ms ?? 0) / 1000;
  return `${s >= 10 ? Math.round(s) : Math.round(s * 10) / 10} s`;
}

/** A field that should be text, or the fallback when it is not. */
const str = (value: unknown, fallback = ""): string =>
  typeof value === "string" ? value : fallback;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** A token count in few characters: 431200 is "431k". */
const thousands = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));

/** "431k tokens in (400k cached), 950 out", from the counts a Claude run reports. Nothing when it reported none. */
function tokensPart(tokens: unknown): string[] {
  if (typeof tokens !== "object" || tokens === null) {
    return [];
  }
  const t = tokens as Record<string, unknown>;
  const n = (key: string) => (typeof t[key] === "number" ? t[key] : 0);
  const read = n("in") + n("cacheWrite") + n("cacheRead");
  const cached = n("cacheRead") > 0 ? ` (${thousands(n("cacheRead"))} cached)` : "";
  return [`${thousands(read)} tokens in${cached}, ${thousands(n("out"))} out`];
}
const indent = (text: string) =>
  text
    .split("\n")
    .map((line) => `  ${line}`)
    .join("\n");

export function createActivity(now: () => number, initial: SourceState[]) {
  const states = new Map(initial.map((s) => [s.id, { ...s }]));
  const lines: ActivityLine[] = [];
  const listeners = new Set<(update: ActivityUpdate) => void>();
  let nextId = now(); // starts at the clock, so a restarted server's ids are above the last one's
  let growing: ActivityLine | null = null; // the line Claude is still writing, while it is the newest

  const tell = (update: ActivityUpdate) => {
    for (const listener of listeners) {
      listener(update);
    }
  };
  const say = (text: string, level: ActivityLine["level"] = "info"): ActivityLine => {
    const line = { id: nextId++, at: now(), level, text };
    lines.push(line);
    if (lines.length > MAX_LINES) {
      lines.splice(0, lines.length - MAX_LINES);
    }
    growing = null;
    tell({ type: "line", line: { ...line } });
    return line;
  };
  /** As much of `text` as still fits on a line that already holds `used` characters; cut text ends in an ellipsis. */
  const fitting = (text: string, used: number) => {
    const room = STREAM_MAX - used;
    return text.length <= room ? text : room > 0 ? `${text.slice(0, room - 1)}…` : "";
  };
  const titleOf = (id: string) => states.get(id)?.title ?? id;

  return {
    /** Take in one event reported through `ctx.log`. Events it does not know are ignored. */
    record(event: string, fields: object = {}): void {
      const f = fields as Fields;
      switch (event) {
        case "tick-start":
          say(`Refresh started (${f.forced ? "Refresh now" : "timer"})`);
          break;

        case "tick":
          if (f.result === "ran") {
            say(`Refresh finished in ${seconds(f.ms)}`);
          } else if (f.result === "outside-hours") {
            say("Refresh skipped: outside working hours");
          } else if (f.result === "locked") {
            say("Refresh skipped: another refresh is still running");
          }
          break;

        case "collect-start": {
          const id = String(f.source);
          const state = states.get(id);
          if (state) {
            const { ms: _ms, error: _error, asking: _asking, ...kept } = state;
            states.set(id, { ...kept, state: "running", startedAt: now() });
          }
          say(`${titleOf(id)}: reading…`);
          break;
        }

        case "collect": {
          const id = String(f.source);
          const ok = f.ok === true;
          const error = typeof f.error === "string" ? f.error : undefined;
          const state = states.get(id);
          if (state) {
            const {
              startedAt: _startedAt,
              ms: _ms,
              error: _error,
              asking: _asking,
              ...kept
            } = state;
            states.set(id, {
              ...kept,
              state: ok ? "ok" : "failed",
              at: typeof f.at === "number" ? f.at : state.at,
              ms: Number(f.ms ?? 0),
              ...(error && !ok ? { error } : {}),
            });
          }
          if (ok) {
            say(`${titleOf(id)}: ok in ${seconds(f.ms)}`);
          } else {
            say(`${titleOf(id)}: failed in ${seconds(f.ms)}: ${error ?? "unknown error"}`, "error");
          }
          break;
        }

        // Claude reading a source that is otherwise fed by hand: after Refresh now, on the
        // timer, or from the source's own Read now button.
        case "feed-start": {
          const id = String(f.source);
          const state = states.get(id);
          if (state) {
            const { ms: _ms, error: _error, ...kept } = state;
            states.set(id, { ...kept, state: "running", startedAt: now(), asking: true });
          }
          say(`${titleOf(id)}: asking Claude to read it…`);
          break;
        }

        case "feed": {
          const id = String(f.source);
          if (f.ok === true) {
            say(`${titleOf(id)}: Claude read it in ${seconds(f.ms)}`); // collecting it comes next and settles its state
            break;
          }
          const error = typeof f.error === "string" ? f.error : "unknown error";
          const state = states.get(id);
          if (state) {
            const { startedAt: _startedAt, asking: _asking, ...kept } = state;
            states.set(id, { ...kept, state: "failed", ms: Number(f.ms ?? 0), error });
          }
          say(`${titleOf(id)}: Claude could not read it (${seconds(f.ms)}): ${error}`, "error");
          break;
        }

        // My choice in the refresh options.
        case "reads":
          say(
            `${titleOf(String(f.source))}: Refresh now ${f.on === true ? "will ask" : "will no longer ask"} Claude to read it`,
          );
          break;

        case "feed-skip":
          say(
            `${titleOf(String(f.source))}: Claude was asked less than ${plural(Number(f.throttleMinutes ?? 0), "minute")} ago, so it was not asked again (${seconds(f.waitMs)} to go)`,
          );
          break;

        case "enrich":
          say(
            `Asked for ${String(f.enricher)} on ${String(f.key)} (${plural(Number(f.items ?? 0), "item")})`,
          );
          break;

        case "enrich-stopped":
          say(`Stopped asking for ${String(f.enricher)} on ${String(f.key)}`);
          break;

        // Fixing one of my PRs. Only step names, check names and Claude's own summary arrive
        // here: never anything a build log or a file said.
        case "fix-start":
          say(
            `Fixing ${String(f.key)} (${f.what === "conflicts" ? "merge conflicts" : "CI failing"})`,
          );
          break;

        case "fix-step":
          say(`${String(f.key)}: ${String(f.step)}`);
          break;

        case "fix-end": {
          const how: Record<string, string> = {
            pushed: "fix pushed",
            "gave-up": "could not fix",
            failed: "fix failed",
            refused: "not fixed",
          };
          say(
            `${String(f.key)}: ${how[String(f.outcome)] ?? "fix ended"}: ${str(f.text)}`,
            f.outcome === "failed" ? "error" : "info",
          );
          break;
        }

        case "fix-all":
          say(
            `Fix all finished: ${Number(f.pushed ?? 0)} pushed, ${Number(f.gaveUp ?? 0)} gave up, ${Number(f.failed ?? 0)} failed, ` +
              `${Number(f.refused ?? 0)} not fixed, ${Number(f.skipped ?? 0)} skipped`,
          );
          break;

        // Posting a review. Which PR, what kind and how many notes: never the words.
        case "review-post": {
          const comments = Number(f.comments ?? 0);
          const inBody = Number(f.inBody ?? 0);
          const parts = [
            str(f.event, "comment").replaceAll("_", " "),
            ...(comments > 0
              ? [comments === 1 ? "1 comment on a line" : `${comments} comments on lines`]
              : []),
            ...(inBody > 0 ? [`${inBody} in the overall comment`] : []),
          ];
          say(`Posted a review on ${String(f.key)}: ${parts.join(", ")}`);
          break;
        }

        case "review-post-failed":
          say(
            `Could not post the review on ${String(f.key)}: ${str(f.error, "unknown error")}`,
            "error",
          );
          break;

        case "llm-start": {
          const tools =
            Array.isArray(f.tools) && f.tools.length > 0
              ? `tools: ${f.tools.join(", ")}`
              : "no tools";
          say(`Claude (${String(f.model)}) started: ${String(f.prompt)}, ${tools}`);
          break;
        }

        // Claude's words, a few at a time: they grow one line until a tool call, a new
        // passage (`start`) or anything else being logged begins another.
        case "llm-text": {
          const text = typeof f.text === "string" ? f.text : "";
          if (text === "") {
            break;
          }
          if (growing === null || f.start === true) {
            const prefix = "Claude: ";
            growing = say(prefix + fitting(text, prefix.length));
            break;
          }
          const more = fitting(text, growing.text.length);
          if (more === "") {
            break;
          } // the line is full
          growing.text += more;
          tell({ type: "more", id: growing.id, text: more });
          break;
        }

        // What the run carried before its first word: this is what every turn pays for again.
        case "llm-loaded": {
          const servers = Array.isArray(f.servers) ? f.servers.map(String) : [];
          const named = servers.length > 0 ? ` (${servers.join(", ")})` : "";
          say(
            `Claude loaded ${plural(Number(f.tools ?? 0), "tool")}, ${plural(servers.length, "MCP server")}${named}, ` +
              `${plural(Number(f.skills ?? 0), "skill")}, ${plural(Number(f.plugins ?? 0), "plugin")}`,
          );
          break;
        }

        case "llm-tool": {
          const detail = typeof f.detail === "string" && f.detail !== "" ? `: ${f.detail}` : "";
          say(`Claude is using ${String(f.name)}${detail}`);
          break;
        }

        case "llm": {
          // Stopped from the page: said plainly, and not an error.
          if (f.stopped === true) {
            say(`Claude (${String(f.model)}) was stopped after ${seconds(f.ms)}`);
            break;
          }
          const ok = f.ok === true;
          const parts = [
            `Claude (${String(f.model)}) ${ok ? "finished" : "failed"} in ${seconds(f.ms)}`,
            ...(typeof f.costUsd === "number" ? [`$${f.costUsd.toFixed(2)}`] : []),
            ...(typeof f.turns === "number" ? [plural(f.turns, "turn")] : []),
            ...tokensPart(f.tokens),
            ...(Array.isArray(f.denied) && f.denied.length > 0
              ? [`refused: ${f.denied.join(", ")}`]
              : []),
          ];
          const detail = ok ? f.output : f.error;
          say(
            parts.join(" · ") +
              (typeof detail === "string" && detail !== "" ? `\n${indent(detail)}` : ""),
            ok ? "info" : "error",
          );
          break;
        }
      }
    },

    /** Every source's current state, in the order given at the start. */
    sources: (): SourceState[] => [...states.values()].map((s) => ({ ...s })),

    /** The newest lines, oldest first. */
    lines: (limit = MAX_LINES): ActivityLine[] => lines.slice(-limit).map((line) => ({ ...line })),

    /**
     * The lines a page that last saw line `id` is missing: every later one, and the one
     * still being written, which may have grown since.
     */
    linesAfter: (id: number): ActivityLine[] =>
      lines.filter((line) => line.id > id || line === growing).map((line) => ({ ...line })),

    /** Hear every update from now on. Returns a function that stops it. */
    subscribe(listener: (update: ActivityUpdate) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** One update in the form a page's EventSource reads. Only a whole line carries an id to resume from. */
export function sseEvent(update: ActivityUpdate): string {
  if (update.type === "line") {
    return `event: line\nid: ${update.line.id}\ndata: ${JSON.stringify(update.line)}\n\n`;
  }
  return `event: more\ndata: ${JSON.stringify({ id: update.id, text: update.text })}\n\n`;
}
