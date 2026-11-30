import type { ReactNode } from "react";

import type { MyItem } from "../../sources/github/mine.model.ts";
import type { DraftModel, QueueItem } from "../../sources/github/model.ts";
import type { ThreadRow } from "../../sources/slack/model.ts";
import { renderPage } from "../__test__/harness.tsx";
import { PanelProvider } from "../parts/PanelContext.tsx";
import { type Dialogs, DialogsProvider } from "../shell/dialogs.tsx";

type Start = Parameters<typeof renderPage>[1];

/** Draw a panel's body the way a section holds it: inside its panel, with the dialogs to hand. */
export async function drawPanel(
  ui: ReactNode,
  start: Start = {},
  over: Partial<Dialogs> = {},
  id = "prs",
) {
  const opened: object[] = [];
  let closed = 0;
  const dialogs: Dialogs = {
    log: false,
    options: false,
    review: undefined,
    open: (next) => {
      opened.push(next);
    },
    close: () => {
      closed++;
    },
    ...over,
  };
  const inside = (node: ReactNode) => (
    <DialogsProvider dialogs={dialogs}>
      <PanelProvider id={id}>
        <div id="body">{node}</div>
      </PanelProvider>
    </DialogsProvider>
  );
  const page = await renderPage(inside(ui), start);
  /** Draw something else in the same panel, under the same server. */
  const rerender = (node: ReactNode) => page.rerender(inside(node));
  return { ...page, rerender, opened, closed: () => closed };
}

export const $ = <T extends Element = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
export const $$ = <T extends Element = HTMLElement>(selector: string) => [
  ...document.querySelectorAll<T>(selector),
];
export const texts = (selector: string) => $$(selector).map((el) => el.textContent);

export const DRAFT: DraftModel = {
  fingerprint: "0123456789abcdef",
  verdict: "request changes",
  summary: "Adds an avatar menu.",
  findings: [
    { file: "src/a.ts", line: "3", severity: "blocker", comment: "The handler is never removed." },
    { file: "src/b.ts", line: "9-12", severity: "nit", comment: "Rename `x`." },
  ],
  posted: "",
};

export const queueItem = (n: number, over: Partial<QueueItem> = {}): QueueItem => ({
  key: `o/r#${n}`,
  title: `Change ${n}`,
  url: `https://git.example.com/o/r/pull/${n}`,
  author: "ann",
  additions: 1200,
  deletions: 34,
  ci: "pass",
  request: "rotation",
  byCrew: false,
  why: "touches billing",
  needsYou: true,
  reviewKey: `o/r#${n}@sha${n}`,
  confirmReview: "",
  doneKey: `pr:o/r#${n}@sha${n}`,
  done: false,
  ...over,
});

export const myItem = (n: number, over: Partial<MyItem> = {}): MyItem => ({
  key: `o/r#${n}`,
  title: `My change ${n}`,
  url: `https://git.example.com/o/r/pull/${n}`,
  additions: 1200,
  deletions: 34,
  ci: "pass",
  verdict: "",
  why: "",
  needsYou: false,
  fixNote: "",
  canFix: false,
  doneKey: `mine:o/r#${n}@sha${n}:`,
  done: false,
  ...over,
});

export const thread = (title: string, over: Partial<ThreadRow> = {}): ThreadRow => ({
  title,
  url: "https://w.slack.com/archives/C1/p200000100",
  meta: ["#team-dev", "Sam, Ana", "4"],
  needsYou: false,
  doneKey: `slack:C1:${title}`,
  done: false,
  ...over,
});
