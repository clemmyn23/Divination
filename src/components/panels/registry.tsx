import type { ComponentType } from "react";

import type { PanelBodies, PanelKind } from "../../sources/models.ts";
import { CalendarPanel } from "./calendar/CalendarPanel.tsx";
import { MyPrsPanel } from "./github/MyPrsPanel.tsx";
import { QueuePanel } from "./github/QueuePanel.tsx";
import { AlertsPanel } from "./slack/AlertsPanel.tsx";
import { SlackPanel } from "./slack/SlackPanel.tsx";

/**
 * The component that draws each kind of panel. Typed by `PanelBodies`: a component is
 * given exactly the body its kind takes, and a kind with no component here does not compile.
 */
export const PANELS: { [K in PanelKind]: ComponentType<{ body: PanelBodies[K] }> } = {
  calendar: CalendarPanel,
  "slack-threads": SlackPanel,
  "slack-alerts": AlertsPanel,
  "review-queue": QueuePanel,
  "my-prs": MyPrsPanel,
};
