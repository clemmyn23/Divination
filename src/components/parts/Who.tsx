/** Someone's name on a line of small print, in bold so it can be found at a glance. */
export function Who({ name }: { name: string }) {
  return <strong className="who">{name}</strong>;
}
