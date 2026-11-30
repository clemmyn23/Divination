// The contract between a source and the page: what a source gathers, and what it hands
// over to be drawn.

import type { Config } from "../config/types.ts";
import type { Context } from "../platform/types.ts";

export type Tint = "butter" | "blush" | "mint" | "lilac" | "sky";

export interface Envelope<T> {
  source: string;
  ok: boolean;
  error?: string;
  /** When `data` was last collected successfully. 0 means never. */
  collectedAt: number;
  /** When collection was last tried, successful or not. */
  attemptedAt: number;
  data: T | null;
}

/** A lozenge: a small rounded label. `kind` picks one of the tag colours in `panels.css`. */
export interface Lozenge {
  tag: string;
  kind?: "crew";
}

/** Someone's name, drawn in bold. */
export interface Who {
  who: string;
}

export interface AttentionItem {
  key: string;
  title: string;
  /** Why this is waiting, in plain words. */
  reason: string;
  /**
   * The same, for the page, when some of it reads better as lozenges: plain words, names
   * and lozenges, drawn in this order in place of `reason`.
   */
  parts?: (string | Lozenge | Who)[];
  url?: string;
  /** When this started waiting, in epoch ms. Old items are folded away; undated ones never are. */
  at?: number;
  /** The key that marks this item's line as done. Without one the item cannot be ticked off. */
  doneKey?: string;
}

export interface Panel {
  id: string;
  title: string;
  tint: Tint;
  /** How much room the panel asks for. A short panel shares a column with another; the default is tall. */
  size?: "short" | "tall";
  /** Already-escaped HTML. Sources escape their own content. */
  html: string;
}

/** Anything that survives a trip through JSON unchanged. */
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json | undefined };

/**
 * A panel as data: what a component draws. Everything in it is plain JSON, and every
 * date and time is already a string in my time zone, so the server and the browser draw
 * the same thing.
 */
export interface PanelModel {
  id: string;
  title: string;
  tint: Tint;
  /** How much room the panel asks for. A short panel shares a column with another; the default is tall. */
  size?: "short" | "tall";
  /** Names the component that draws the body. `empty` and `blank` are drawn by the section itself. */
  kind: string;
  body: Json;
}

export interface Check {
  name: string;
  ok: boolean;
  detail: string;
  fix?: string;
}

export interface EnrichItem {
  key: string;
  hash: string;
  input: unknown;
}

export interface View {
  now: number;
  config: Config;
  /** enricher id -> item key -> cached output */
  enrich: Record<string, Record<string, unknown>>;
  /** Lines ticked off by hand: done key -> when. See `src/core/done.ts`. */
  done: Record<string, number>;
}

export interface Enricher<TData> {
  id: string;
  items(data: TData, ctx: Context): EnrichItem[];
  /** item key -> output; omit a key to skip it */
  run(items: EnrichItem[], ctx: Context): Promise<Record<string, unknown>>;
}

export interface Source<TData> {
  id: string;
  title: string;
  doctor(ctx: Context): Promise<Check[]>;
  collect(ctx: Context): Promise<TData>;
  /**
   * Turn what was dropped in this source's inbox file into its data. Without this, the
   * dropped file must already be the data. Throw to refuse a file in the wrong shape.
   */
  fromInbox?(dropped: unknown, ctx: Context): TData;
  /**
   * Have Claude gather what `fromInbox` takes, through a connector. This is an LLM call.
   * It is made when Refresh now is pressed, for a source switched on for that; when the
   * source's own Read now button is pressed; and on the live timer, for a source given
   * an interval in `claudeReads.everyMinutes`. Never otherwise.
   */
  feed?(ctx: Context): Promise<unknown>;
  /** Problems with the data; empty means valid. */
  validate(data: unknown): string[];
  attention(data: TData, view: View): AttentionItem[];
  panels(data: TData, view: View): Panel[];
  /** The same panels as data, for the page that draws them with components. */
  model?(data: TData, view: View): PanelModel[];
  enrichers?: Enricher<TData>[];
}
