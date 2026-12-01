import type { ComponentType } from "react";

import type { PanelBodies, PanelKind } from "../../sources/models.ts";

/**
 * The component that draws each kind of panel. Typed by `PanelBodies`, so a component is
 * given exactly the body its kind takes.
 */
export const PANELS: Partial<{ [K in PanelKind]: ComponentType<{ body: PanelBodies[K] }> }> = {};
