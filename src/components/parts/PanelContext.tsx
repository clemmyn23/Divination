import { type ReactNode, createContext, use } from "react";

const PanelContext = createContext<string>("");

/** Tells what is drawn inside a panel which panel it is in. */
export function PanelProvider({ id, children }: { id: string; children: ReactNode }) {
  return <PanelContext value={id}>{children}</PanelContext>;
}

/** The id of the panel this is drawn in. */
export const usePanelId = (): string => use(PanelContext);
