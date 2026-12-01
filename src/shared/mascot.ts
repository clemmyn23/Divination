export type Mood = "sleepy" | "awake" | "alarmed";

/** How the crystal ball feels about the number of things that need you. */
export function mascotMood(needsYou: number): Mood {
  if (needsYou <= 0) {
    return "sleepy";
  }
  if (needsYou <= 3) {
    return "awake";
  }
  return "alarmed";
}
