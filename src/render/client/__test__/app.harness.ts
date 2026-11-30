// app.js is browser code that is inlined into the page. Its tests run it in a sandbox
// with just enough of a page and a server around it to press its buttons. This file is
// that page and server; the tests beside it are split by what they press.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { settle } from "../../../../test/helpers.ts";

const source = readFileSync(fileURLToPath(new URL("../app.js", import.meta.url)), "utf8");

export class FakeElement {
  id: string;
  textContent: string;
  disabled = false;
  dataset: Record<string, string> = {};
  constructor(id: string, textContent = "") {
    this.id = id;
    this.textContent = textContent;
  }
  closest(selector: string): FakeElement | null {
    if (selector === `#${this.id}`) {
      return this;
    }
    if (this.within[selector]) {
      return this.within[selector];
    }
    if (selector === "button[data-review-open]" && "reviewOpen" in this.dataset) {
      return this;
    }
    if (selector === "button[data-review-close]" && "reviewClose" in this.dataset) {
      return this;
    }
    if (selector === "button[data-review-post]" && "reviewPost" in this.dataset) {
      return this;
    }
    if (selector === "button[data-copy-text]" && "copyText" in this.dataset) {
      return this;
    }
    if (selector === "button[data-copy]" && "copy" in this.dataset) {
      return this;
    }
    if (selector === "button[data-enrich]" && "enrich" in this.dataset) {
      return this;
    }
    if (selector === "button[data-done]" && "done" in this.dataset) {
      return this;
    }
    if (selector === "button[data-fix]" && "fix" in this.dataset) {
      return this;
    }
    if (selector === "button[data-feed]" && "feed" in this.dataset) {
      return this;
    }
    if (selector === "input[data-reads]" && "reads" in this.dataset) {
      return this;
    }
    if (selector === ".panel" && this.panelId) {
      return { id: this.panelId } as unknown as FakeElement;
    }
    return null;
  }
  // For the parts of a panel: its scrolling body and its folds.
  panelId = "";
  scrollTop = 0;
  open = false;
  className = "";
  // For the log, which scrolls.
  scrollHeight = 0;
  clientHeight = 0;
  // For a review's dialog and what is in it: boxes to tick and type in, and who holds whom.
  value = "";
  checked = false;
  /** What `closest` answers for the things this element sits inside. */
  within: Record<string, FakeElement> = {};
  /** What `querySelector` and `querySelectorAll` answer for the things inside this element. */
  found: Record<string, FakeElement[]> = {};
  querySelector(selector: string): FakeElement | null {
    return this.found[selector]?.[0] ?? null;
  }
  querySelectorAll(selector: string): FakeElement[] {
    return this.found[selector] ?? [];
  }
  handlers: Record<string, (() => void)[]> = {};
  addEventListener(type: string, fn: () => void) {
    (this.handlers[type] ??= []).push(fn);
  }
  showModal() {
    this.open = true;
  }
  /** Closing a dialog tells whoever is listening, as a browser does. */
  close() {
    this.open = false;
    for (const fn of this.handlers.close ?? []) {
      fn();
    }
  }
}

/** A drafted review's dialog as the panel draws it: a summary and two notes, a message box, three kinds, Post and Close. */
export function fakeReview(key: string, draft: string) {
  const dialog = new FakeElement(`review-${key}`);
  dialog.dataset.review = key;
  dialog.dataset.draft = draft;
  const inside = (element: FakeElement) => {
    element.within["dialog.review-dialog"] = dialog;
    return element;
  };
  const entry = (pick: string, text: string) => {
    const finding = new FakeElement(`finding-${pick}`);
    const box = inside(new FakeElement(`pick-${pick}`));
    box.dataset.pick = pick;
    const words = inside(new FakeElement(`text-${pick}`));
    words.value = text;
    const copy = inside(new FakeElement(`copy-${pick}`, "Copy"));
    copy.dataset.copyText = "";
    finding.found.textarea = [words];
    for (const element of [box, words, copy]) {
      element.within[".finding"] = finding;
    }
    return { box, words, copy };
  };
  const entries = {
    summary: entry("summary", "Adds an avatar menu."),
    first: entry("0", "The handler is never removed."),
    second: entry("1", "Rename `x`."),
  };
  const kind = (value: string, checked = false) => {
    const radio = inside(new FakeElement(`kind-${value}`));
    radio.value = value;
    radio.checked = checked;
    return radio;
  };
  const kinds = {
    comment: kind("COMMENT", true),
    approve: kind("APPROVE"),
    changes: kind("REQUEST_CHANGES"),
  };
  const message = inside(new FakeElement("message"));
  const post = inside(new FakeElement("post", "Post"));
  post.dataset.reviewPost = "";
  post.disabled = true;
  const close = inside(new FakeElement("close", "Close"));
  close.dataset.reviewClose = "";
  const status = new FakeElement("review-status");
  const open = new FakeElement(`open-${key}`, "Open review");
  open.dataset.reviewOpen = key;
  dialog.found = {
    "input[data-pick]": [entries.summary.box, entries.first.box, entries.second.box],
    'input[type="radio"]': [kinds.comment, kinds.approve, kinds.changes],
    "textarea[data-message]": [message],
    "button[data-review-post]": [post],
    ".review-status": [status],
  };
  /** Pick one kind, as a click on its radio does. */
  const choose = (radio: FakeElement) => {
    for (const other of Object.values(kinds)) {
      other.checked = other === radio;
    }
  };
  return { dialog, open, ...entries, kinds, choose, message, post, close, status };
}

/** Stands in for the browser's EventSource: records where it connected, and delivers what a test emits. */
export class FakeStream {
  url: string;
  closed = false;
  handlers: Record<string, ((event: unknown) => void)[]> = {};
  constructor(url: string) {
    this.url = url;
  }
  addEventListener(type: string, fn: (event: unknown) => void) {
    (this.handlers[type] ??= []).push(fn);
  }
  close() {
    this.closed = true;
  }
}

export interface Status {
  live: boolean;
  nextTickAt: number | null;
  renderedAt: number;
  startedAt: number;
  sources?: {
    id: string;
    title: string;
    state: string;
    at: number;
    ms?: number;
    error?: string;
    byHand?: boolean;
    asking?: boolean;
  }[];
  feeds?: { id: string; title: string; onRefresh: boolean; everyMinutes: number }[];
  job: { name: string; startedAt: number } | null;
  lastJob: { name: string; ok: boolean; error?: string; finishedAt: number } | null;
  fix?: { key: string; index: number; total: number; stopping: boolean } | null;
}

export const LIVE: Status = {
  live: true,
  nextTickAt: Date.parse("2026-11-25T03:15:00Z"),
  renderedAt: 100,
  startedAt: 50,
  job: null,
  lastJob: null,
};

export interface Options {
  /** What sessionStorage holds when the page loads. */
  session?: string;
  /** What sessionStorage holds of reviews being worked on. */
  reviews?: string;
  /** The fingerprint of the draft in the review's dialog. */
  draftPrint?: string;
  /** The sections localStorage says I folded shut. */
  folds?: string;
  storageBroken?: boolean;
  /** What the server answers. `null` means the server cannot be reached. */
  status?: Status | null;
}

export function page(stored: string | null, opts: Options = {}) {
  const listeners: Record<string, ((event: unknown) => unknown)[]> = {};
  const root = new FakeElement("root");
  const elements: Record<string, FakeElement> = {
    "theme-toggle": new FakeElement("theme-toggle", "Theme"),
    "live-toggle": new FakeElement("live-toggle", "Pause"),
    "refresh-now": new FakeElement("refresh-now", "Refresh now"),
    "live-status": new FakeElement("live-status", ""),
    "activity-pop": new FakeElement("activity-pop", ""),
    "activity-log": new FakeElement("activity-log", ""),
    "activity-lines": new FakeElement("activity-lines", ""),
    "activity-live": new FakeElement("activity-live", ""),
    "activity-close": new FakeElement("activity-close", "Close"),
    "refresh-options": new FakeElement("refresh-options", ""),
    "refresh-options-open": new FakeElement("refresh-options-open", "⚙"),
    "refresh-options-close": new FakeElement("refresh-options-close", "Close"),
  };
  // The refresh options: one source Claude reads, with its switch and its Read now button.
  const reads = new FakeElement("reads-fake");
  reads.dataset.reads = "fake";
  const readNow = new FakeElement("feed-fake", "Read now");
  readNow.dataset.feed = "fake";
  const dialog = elements["activity-log"] as FakeElement & { showModal(): void; close(): void };
  dialog.showModal = () => {
    dialog.open = true;
  };
  dialog.close = () => {
    dialog.open = false;
  };
  const draft = new FakeElement("draft-1", "Draft review");
  draft.dataset.enrich = "pr-review";
  draft.dataset.key = "o/r#1@aaa111";
  const summarise = new FakeElement("summarise", "Summarise threads");
  summarise.dataset.enrich = "slack-summary";
  summarise.dataset.key = "all";

  const fix = new FakeElement("fix-8", "Fix");
  fix.dataset.fix = "o/r#8";
  const fixAll = new FakeElement("fix-all", "Fix all");
  fixAll.dataset.fix = "all";

  const tick = new FakeElement("tick-1", "✓");
  tick.dataset.done = "pr:o/r#1@aaa111";
  tick.dataset.state = "open";
  const body = new FakeElement("body-prs");
  body.panelId = "prs";
  const fold = new FakeElement("fold-prs");
  fold.panelId = "prs";
  fold.className = "stale done";
  // A section of My PRs under its heading: drawn open, as the page always draws it.
  const section = new FakeElement("section-fix");
  section.panelId = "my-prs";
  section.dataset.fold = "fix";
  section.open = true;
  const session = new Map<string, string>();
  if (opts.session !== undefined) {
    session.set("divination-view", opts.session);
  }
  if (opts.reviews !== undefined) {
    session.set("divination-review", opts.reviews);
  }
  const review = fakeReview("o/r#1@aaa111", opts.draftPrint ?? "print-1");
  const copied: string[] = [];

  const store = new Map<string, string>();
  if (stored !== null) {
    store.set("divination-theme", stored);
  }
  if (opts.folds !== undefined) {
    store.set("divination-folds", opts.folds);
  }
  let parsed = false; // the script runs in <head>, before the buttons exist

  const server = {
    activity: [] as { at: number; level: string; text: string }[],
    status: opts.status === undefined ? LIVE : opts.status,
    postStatus: 200,
    /** What the server answers when a refresh option is switched. */
    readsStatus: 200,
    /** What the server answers a posted review with. */
    review: {
      status: 200,
      body: { comments: 2, inBody: 1 } as object,
      hold: null as Promise<void> | null,
    },
    requests: [] as {
      url: string;
      method: string;
      headers: Record<string, string>;
      body: unknown;
    }[],
  };
  const intervals: { fn: () => unknown; ms: number }[] = [];
  let reloads = 0;
  const streams: FakeStream[] = [];

  const context = {
    Element: FakeElement,
    EventSource: class extends FakeStream {
      constructor(url: string) {
        super(url);
        streams.push(this);
      }
    },
    setTimeout: (fn: () => void) => fn(),
    setInterval: (fn: () => unknown, ms: number) => intervals.push({ fn, ms }),
    navigator: {
      clipboard: {
        writeText: async (text: string) => {
          copied.push(text);
        },
      },
    },
    location: {
      reload: () => {
        reloads++;
      },
    },
    fetch: async (
      url: string,
      init: { method?: string; headers?: Record<string, string>; body?: string } = {},
    ) => {
      const method = init.method ?? "GET";
      // Copy the headers: objects made inside the sandbox belong to another realm and never compare equal.
      server.requests.push({
        url,
        method,
        headers: { ...init.headers },
        body: init.body ? JSON.parse(init.body) : undefined,
      });
      if (server.status === null) {
        throw new Error("connection refused");
      }
      if (method === "POST" && url === "/api/review/post") {
        if (server.review.hold) {
          await server.review.hold;
        } // GitHub is taking its time
        const { status, body } = server.review;
        if (status === 200) {
          server.status = { ...server.status, renderedAt: server.status.renderedAt + 1 };
        } // the server redraws the page
        return { ok: status === 200, status, json: async () => body };
      }
      if (method === "POST" && url === "/api/reads") {
        if (server.readsStatus !== 200) {
          return { ok: false, status: server.readsStatus, json: async () => ({ error: "no" }) };
        }
        const { source: id, on } = JSON.parse(init.body!) as { source: string; on: boolean };
        server.status = {
          ...server.status,
          feeds: (server.status.feeds ?? []).map((f) =>
            f.id === id ? { ...f, onRefresh: on } : f,
          ),
        };
      }
      if (method === "POST") {
        if (server.postStatus === 409) {
          return { ok: false, status: 409, json: async () => ({ error: "busy" }) };
        }
        if (url === "/api/live") {
          server.status = {
            ...server.status,
            live: (JSON.parse(init.body!) as { on: boolean }).on,
            nextTickAt: null,
          };
        }
        if (url === "/api/done") {
          server.status = { ...server.status, renderedAt: server.status.renderedAt + 1 };
        } // the server redraws the page
      }
      if (url === "/api/activity") {
        return { ok: true, status: 200, json: async () => ({ lines: server.activity }) };
      }
      return { ok: true, status: 200, json: async () => server.status };
    },
    sessionStorage: {
      getItem: (key: string) => {
        if (opts.storageBroken) {
          throw new Error("blocked");
        }
        return session.get(key) ?? null;
      },
      setItem: (key: string, value: string) => {
        if (opts.storageBroken) {
          throw new Error("blocked");
        }
        session.set(key, value);
      },
    },
    localStorage: {
      getItem: (key: string) => {
        if (opts.storageBroken) {
          throw new Error("blocked");
        }
        return store.get(key) ?? null;
      },
      setItem: (key: string, value: string) => {
        if (opts.storageBroken) {
          throw new Error("blocked");
        }
        store.set(key, value);
      },
    },
    document: {
      documentElement: root,
      getElementById: (id: string) => (parsed ? (elements[id] ?? null) : null),
      querySelector: (selector: string) =>
        parsed && selector === 'meta[name="divination-token"]' ? { content: "tok" } : null,
      querySelectorAll: (selector: string) => {
        if (!parsed) {
          return [];
        }
        if (selector === "button[data-enrich]") {
          return [draft, summarise];
        }
        if (selector === "button[data-done]") {
          return [tick];
        }
        if (selector === "button[data-fix]") {
          return [fixAll, fix];
        }
        if (selector === "button[data-feed]") {
          return [readNow];
        }
        if (selector === "input[data-reads]") {
          return [reads];
        }
        if (selector === ".panel-body") {
          return [body];
        }
        if (selector === "details.stale") {
          return [fold];
        }
        if (selector === "details.fold") {
          return [section];
        }
        if (selector === "dialog.review-dialog") {
          return [review.dialog];
        }
        return [];
      },
      addEventListener: (type: string, fn: (event: unknown) => unknown) => {
        (listeners[type] ??= []).push(fn);
      },
    },
  };
  vm.runInNewContext(source, context);

  return {
    root,
    store,
    server,
    draft,
    summarise,
    fix,
    fixAll,
    tick,
    body,
    fold,
    section,
    reads,
    readNow,
    options: elements["refresh-options"],
    optionsOpen: elements["refresh-options-open"],
    optionsClose: elements["refresh-options-close"],
    /** A switch was flipped, as the browser reports it. */
    async changed(target: FakeElement) {
      for (const fn of listeners.change ?? []) {
        await fn({ target });
      }
      await settle();
    },
    /** A section was folded shut or opened, as the browser reports it. */
    async toggled(target: FakeElement) {
      for (const fn of listeners.toggle ?? []) {
        await fn({ target });
      }
      await settle();
    },
    session,
    review,
    copied,
    /** Something in a dialog was ticked or typed in, as the browser reports it. */
    async input(target: FakeElement) {
      for (const type of ["input", "change"]) {
        for (const fn of listeners[type] ?? []) {
          await fn({ target });
        }
      }
      await settle();
    },
    toggle: elements["theme-toggle"],
    liveToggle: elements["live-toggle"],
    refreshNow: elements["refresh-now"],
    liveStatus: elements["live-status"],
    pop: elements["activity-pop"],
    dialog,
    logLines: elements["activity-lines"],
    logLive: elements["activity-live"],
    streams,
    /** Deliver an event on the newest activity stream, as the server would. */
    emit(type: string, data?: unknown) {
      for (const fn of streams.at(-1)!.handlers[type] ?? []) {
        fn({ data: JSON.stringify(data) });
      }
    },
    closeLog: elements["activity-close"],
    themeBeforeParse: root.dataset.theme,
    get reloads() {
      return reloads;
    },
    intervals,
    async finishParsing() {
      parsed = true;
      for (const fn of listeners.DOMContentLoaded ?? []) {
        fn({});
      }
      await settle();
    },
    async click(target: FakeElement) {
      for (const fn of listeners.click ?? []) {
        await fn({ target });
      }
      await settle();
    },
    /** What the page does on its own every few seconds. */
    async poll() {
      for (const { fn } of intervals) {
        await fn();
      }
      await settle();
    },
    posts() {
      return server.requests.filter((r) => r.method === "POST");
    },
  };
}

/** The drafted review most review tests open. */
export const REVIEW_KEY = "o/r#1@aaa111";
