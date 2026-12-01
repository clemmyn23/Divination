import { isOld } from "../core/pipeline/old.ts";

export { isOld };

/** The fold that holds old things. `inner` is already-escaped HTML. */
export function staleAccordion(count: number, inner: string): string {
  return `<details class="stale">
<summary>Expand for stale tasks · ${count}</summary>
${inner}
</details>`;
}
