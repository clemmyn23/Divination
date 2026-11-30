// The whole page as one JSON value: what the components draw. Every decision about what
// is on the page is made here, on the server; a component only draws what it is given.

import { isDone } from "../core/pipeline/done.ts";
import { isOld } from "../core/pipeline/old.ts";
import { isClaudeFed, timerMinutes, transportOf } from "../core/pipeline/reads.ts";
import { readEnvelope } from "../core/pipeline/sources.ts";
import type { AttentionItem, Envelope, PanelModel, Source, View } from "../core/pipeline/types.ts";
import { buildView } from "../core/pipeline/view.ts";
import type { Context } from "../core/platform/types.ts";
import { errorMessage } from "../core/util/text.ts";
import { hhmm } from "../core/util/time.ts";

export interface PageEntry {
  source: Source<any>;
  envelope: Envelope<any>;
}

/** One panel on the page, with what the page says about the source it came from. */
export interface SectionModel {
  sourceId: string;
  /** "updated 09:12" or "never updated". */
  updated: string;
  stale: boolean;
  /** The source's own failure, then why its panels could not be drawn. */
  errors: string[];
  panel: PanelModel;
}

/** A source Claude reads, as a row of the refresh options. */
export interface FeedModel {
  id: string;
  title: string;
  /** "Timer: off", "Timer: every minute" or "Timer: every 5 minutes". */
  timer: string;
}

export interface PageModel {
  /** Today's date in my time zone: "Tuesday 24 November". */
  today: string;
  /** What is waiting on me, from every source. Its length is the count the page shows. */
  attention: AttentionItem[];
  /** What has waited longer than `hideOlderThanDays`: folded away and not counted. */
  staleAttention: AttentionItem[];
  sections: SectionModel[];
  feeds: FeedModel[];
}

/** Data goes stale after an hour, or after half a day for a source that is fed by hand. */
function isStale(sourceId: string, envelope: Envelope<unknown>, view: View): boolean {
  if (envelope.collectedAt === 0) {
    return true;
  }
  const byHand = transportOf(view.config, sourceId) === "inbox";
  const minutes = byHand ? view.config.inboxStaleAfterMinutes : view.config.staleAfterMinutes;
  return view.now - envelope.collectedAt > minutes * 60_000;
}

function updatedText(envelope: Envelope<unknown>, view: View): string {
  if (envelope.collectedAt === 0) {
    return "never updated";
  }
  return `updated ${hhmm(envelope.collectedAt, view.config.me.timezone)}`;
}

/** A panel the section draws by itself: `empty` says there is no data, `blank` says nothing. */
const standIn = (source: Source<any>, kind: "empty" | "blank"): PanelModel => ({
  id: source.id,
  title: source.title,
  tint: "lilac",
  kind,
  body: null,
});

function sectionsFor(entry: PageEntry, view: View): SectionModel[] {
  const { source, envelope } = entry;
  const failed = envelope.ok ? [] : [envelope.error ?? "failed"];
  const section = (panel: PanelModel, drawError?: string): SectionModel => ({
    sourceId: source.id,
    updated: updatedText(envelope, view),
    stale: isStale(source.id, envelope, view),
    errors: [...failed, ...(drawError ? [`could not draw this panel: ${drawError}`] : [])],
    panel,
  });

  if (envelope.data === null) {
    return [section(standIn(source, "empty"))];
  }
  if (!source.model) {
    return [section(standIn(source, "blank"), "not ported yet")];
  }
  // Data in a shape the source does not expect (a hand-dropped file, an envelope written
  // by older code) must not take the whole page down: that source shows the error instead.
  let panels: PanelModel[];
  try {
    panels = source.model(envelope.data, view);
  } catch (e) {
    return [section(standIn(source, "blank"), errorMessage(e))];
  }
  return panels.map((panel) => section(panel));
}

/** What a source says is waiting on me. A source that cannot say is treated as having nothing. */
function attentionOf(entry: PageEntry, view: View): AttentionItem[] {
  if (entry.envelope.data === null) {
    return [];
  }
  try {
    return entry.source.attention(entry.envelope.data, view);
  } catch {
    return [];
  }
}

function dateLine(view: View): string {
  return new Intl.DateTimeFormat("en-AU", {
    timeZone: view.config.me.timezone,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(view.now));
}

/** The sources Claude reads, and what the timer does with each. */
function feedsOf(entries: PageEntry[], view: View): FeedModel[] {
  return entries
    .filter(({ source }) => isClaudeFed(view.config, source))
    .map(({ source }) => {
      const every = timerMinutes(view.config, source.id);
      const timer =
        every === 0 ? "Timer: off" : `Timer: every ${every === 1 ? "minute" : `${every} minutes`}`;
      return { id: source.id, title: source.title, timer };
    });
}

/** The page, as data, from what each source last gathered. */
export function pageModel(input: { view: View; entries: PageEntry[] }): PageModel {
  const { view, entries } = input;
  // What I have ticked off by hand no longer waits on me.
  const waiting = entries
    .flatMap((entry) => attentionOf(entry, view))
    .filter((it) => !isDone(it.doneKey, view));
  return {
    today: dateLine(view),
    // Only what is shown is counted; old items wait in the accordion.
    attention: waiting.filter((it) => !isOld(it.at, view)),
    staleAttention: waiting.filter((it) => isOld(it.at, view)),
    sections: entries.flatMap((entry) => sectionsFor(entry, view)),
    feeds: feedsOf(entries, view),
  };
}

/** The page as it stands right now, drawn from the saved envelopes. Writes nothing. */
export function pageModelFor(ctx: Context, sources: Source<any>[]): PageModel {
  return pageModel({
    view: buildView(ctx, sources),
    entries: sources.map((source) => ({ source, envelope: readEnvelope(source, ctx) })),
  });
}
