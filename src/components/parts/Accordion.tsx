import type { ReactNode } from "react";

/** The fold that holds old things. Shut to start. */
export function StaleAccordion({ count, children }: { count: number; children: ReactNode }) {
  return (
    <details className="stale">
      <summary>Expand for stale tasks · {count}</summary>
      {children}
    </details>
  );
}

/** Done lines, folded shut at the bottom of a panel. */
export function DoneAccordion({ count, children }: { count: number; children: ReactNode }) {
  return (
    <details className="stale done">
      <summary>Done · {count}</summary>
      {children}
    </details>
  );
}
