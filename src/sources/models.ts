// Every kind of panel there is, and what the component that draws it is given. Adding a
// panel means adding its kind here; the page's registry of components is typed by this
// map, so a kind with no component does not compile.

import type { PanelModel } from "../core/pipeline/types.ts";
import type { CalendarBody } from "./calendar/model.ts";
import type { MyPrsBody } from "./github/mine.model.ts";
import type { QueueBody } from "./github/model.ts";
import type { SlackAlertsBody, SlackThreadsBody } from "./slack/model.ts";

export interface PanelBodies {
  calendar: CalendarBody;
  "slack-threads": SlackThreadsBody;
  "slack-alerts": SlackAlertsBody;
  "review-queue": QueueBody;
  "my-prs": MyPrsBody;
}

export type PanelKind = keyof PanelBodies;

/** A panel of a known kind, with the body that kind takes. */
export function panel<K extends PanelKind>(
  kind: K,
  head: Pick<PanelModel, "id" | "title" | "tint" | "size">,
  body: PanelBodies[K],
): PanelModel {
  return { ...head, kind, body };
}
