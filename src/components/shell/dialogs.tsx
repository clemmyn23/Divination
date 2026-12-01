import { type ReactNode, createContext, use } from "react";

/** Which dialog is open, and how to open and close one. The route keeps this in the address bar. */
export interface Dialogs {
  log: boolean;
  options: boolean;
  /** The review key of the review that is open. */
  review: string | undefined;
  open: (next: { dialog?: "log" | "options"; review?: string }) => void;
  close: () => void;
}

const DialogsContext = createContext<Dialogs | null>(null);

export function DialogsProvider({ dialogs, children }: { dialogs: Dialogs; children: ReactNode }) {
  return <DialogsContext value={dialogs}>{children}</DialogsContext>;
}

/** For something deep in a panel that opens a dialog, or is one. */
export function useDialogs(): Dialogs {
  const dialogs = use(DialogsContext);
  if (dialogs === null) {
    throw new Error("useDialogs needs a DialogsProvider above it");
  }
  return dialogs;
}
