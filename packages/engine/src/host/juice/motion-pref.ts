export type MatchMedia = (query: string) => Pick<MediaQueryList, "matches">;

const QUERY = "(prefers-reduced-motion: reduce)";

function browserMatchMedia(): MatchMedia | null {
  return typeof matchMedia === "function" ? (query) => matchMedia(query) : null;
}

/** True when the player asked the system for less motion. Shakes and flashes then shrink. */
export function prefersReducedMotion(match: MatchMedia | null = browserMatchMedia()): boolean {
  if (match === null) return false;
  try {
    return match(QUERY).matches === true;
  } catch {
    return false;
  }
}
