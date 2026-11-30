import { type SourceState, createActivity } from "../activity.ts";

export const T0 = Date.parse("2026-11-25T05:00:00Z");

export function activity(
  initial: SourceState[] = [{ id: "github", title: "Review queue", state: "ok", at: T0 - 60_000 }],
) {
  let now = T0;
  const a = createActivity(() => now, initial);
  return { a, tick: (ms: number) => (now += ms) };
}
