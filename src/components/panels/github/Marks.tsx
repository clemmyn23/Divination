import type { Ci } from "../../../sources/github/types.ts";

const CI_TEXT: Record<Ci, string> = { pass: "CI ✓", fail: "CI ✗", pending: "CI …", none: "no CI" };

/** The coloured CI mark on a PR's meta line. */
export function CiMark({ ci }: { ci: Ci }) {
  return <span className={`ci-${ci}`}>{CI_TEXT[ci]}</span>;
}

/** A PR's size on its meta line: lines added in green, lines removed in red. */
export function SizeMark({ additions, deletions }: { additions: number; deletions: number }) {
  return (
    <>
      <span className="adds">+{additions.toLocaleString("en-US")}</span>{" "}
      <span className="dels">−{deletions.toLocaleString("en-US")}</span>
    </>
  );
}
