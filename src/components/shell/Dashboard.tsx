import { useEffect, useLayoutEffect } from "react";

import { faviconHref } from "../../shared/favicon.ts";
import { useModel } from "../../state/server.tsx";
import { restoreView } from "../../state/view-memory.ts";
import { AttentionPanel } from "./AttentionPanel.tsx";
import { Header } from "./Header.tsx";
import { PanelSection } from "./PanelSection.tsx";
import { RefreshOptions } from "./RefreshOptions.tsx";

/** Which dialog is open, and how to open and close one. The route keeps this in the address bar. */
export interface Dialogs {
  log: boolean;
  options: boolean;
  /** The review key of the review that is open. */
  review: string | undefined;
  open: (next: { dialog?: "log" | "options"; review?: string }) => void;
  close: () => void;
}

/** The whole page: the top bar, what needs me, a section for each panel, and the dialogs. */
export function Dashboard({ dialogs }: { dialogs: Dialogs }) {
  const model = useModel();
  const needsYou = model.attention.length;

  // After a reload (the server restarted), put me back where I was.
  useLayoutEffect(() => restoreView(), []);

  // The tab's icon carries a badge while something needs me.
  useEffect(() => {
    document.querySelector('link[rel="icon"]')?.setAttribute("href", faviconHref(needsYou));
  }, [needsYou]);

  return (
    <>
      <Header
        today={model.today}
        needsYou={needsYou}
        onOpenLog={() => dialogs.open({ dialog: "log" })}
        onOpenOptions={() => dialogs.open({ dialog: "options" })}
      />
      <main>
        <AttentionPanel items={model.attention} stale={model.staleAttention} />
        {model.sections.map((section) => (
          <PanelSection key={section.panel.id} section={section} />
        ))}
      </main>
      <dialog id="activity-log" aria-labelledby="activity-title">
        <h2 id="activity-title">
          Activity <span id="activity-live" />
        </h2>
        <pre id="activity-lines" />
        <button id="activity-close" type="button">
          Close
        </button>
      </dialog>
      <RefreshOptions feeds={model.feeds} open={dialogs.options} onClose={dialogs.close} />
    </>
  );
}
