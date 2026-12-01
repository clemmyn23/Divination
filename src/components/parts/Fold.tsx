import type { ReactNode } from "react";

import { useFold } from "../../state/folds.ts";
import { usePanelId } from "./PanelContext.tsx";

/**
 * A section of a panel that its heading folds shut. It is drawn open; the page remembers
 * the ones I shut, by panel and `name`, and shuts them again each time it loads.
 */
export function Fold({
  name,
  heading,
  children,
}: {
  name: string;
  heading: ReactNode;
  children: ReactNode;
}) {
  const { open, onToggle } = useFold(`${usePanelId()}:${name}`);
  return (
    <details className="fold" data-fold={name} open={open} onToggle={onToggle}>
      <summary>
        <h3 className="group">{heading}</h3>
      </summary>
      {children}
    </details>
  );
}
