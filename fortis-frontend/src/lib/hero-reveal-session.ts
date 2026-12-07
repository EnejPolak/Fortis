/** In-memory only — decorative; not persisted to browser storage. */
let heroRevealPlayed = false;

export const HERO_REVEAL_COMPLETE_EVENT = "fortis-hero-reveal-complete";

export function hasHeroRevealPlayed() {
  return heroRevealPlayed;
}

export function markHeroRevealPlayed() {
  heroRevealPlayed = true;

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(HERO_REVEAL_COMPLETE_EVENT));
  }
}
