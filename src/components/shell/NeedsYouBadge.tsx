import { Mascot } from "./Mascot.tsx";

/** The mascot and the count, in the top bar. */
export function NeedsYouBadge({ count }: { count: number }) {
  return (
    <div id="needs-you" data-count={count}>
      <Mascot needsYou={count} />
      <p className="needs-label">
        {count === 0 ? (
          "All clear"
        ) : (
          <>
            <strong>{count}</strong> {count === 1 ? "thing needs" : "things need"} you
          </>
        )}
      </p>
    </div>
  );
}
