/** A lozenge: a small rounded label. */
export function Tag({ text, crew = false }: { text: string; crew?: boolean }) {
  return <span className={crew ? "tag crew" : "tag"}>{text}</span>;
}
