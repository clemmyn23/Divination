import type { SectionModel } from "../../../core/pipeline/model.ts";
import type { AttentionItem, PanelModel } from "../../../core/pipeline/types.ts";
import type { Dialogs } from "../Dashboard.tsx";

/** No dialog open, and a record of what was asked to open. */
export function dialogs(
  over: Partial<Dialogs> = {},
): Dialogs & { opened: object[]; closed: number } {
  const state = {
    log: false,
    options: false,
    review: undefined,
    opened: [] as object[],
    closed: 0,
    open(next: object) {
      state.opened.push(next);
    },
    close() {
      state.closed++;
    },
    ...over,
  };
  return state;
}

export const item = (key: string, over: Partial<AttentionItem> = {}): AttentionItem => ({
  key,
  title: `Item ${key}`,
  reason: "because",
  ...over,
});

export const section = (
  panel: Partial<PanelModel> = {},
  over: Partial<SectionModel> = {},
): SectionModel => ({
  sourceId: "fake",
  updated: "updated 09:55",
  stale: false,
  errors: [],
  panel: { id: "p", title: "P", tint: "mint", kind: "empty", body: null, ...panel },
  ...over,
});

export const $ = <T extends Element = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
