import { useEffect, useRef, useState } from "react";

/** A button that copies some text, and says for a moment whether it could. */
export function CopyButton({
  text,
  label,
  inDialog = false,
}: {
  /** What to copy, or how to read it at the moment of the press. */
  text: string | (() => string);
  label: string;
  /** In a review's dialog, where the button sits in a note's heading row. */
  inDialog?: boolean;
}) {
  const [said, setSaid] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <button
      type="button"
      {...(inDialog ? { "data-copy-text": "" } : {})}
      onClick={async () => {
        let outcome = "Copied";
        try {
          await navigator.clipboard.writeText(typeof text === "function" ? text() : text);
        } catch {
          outcome = "Copy failed";
        }
        setSaid(outcome);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setSaid(null), 1500);
      }}
    >
      {said ?? label}
    </button>
  );
}
