const HERO_REVEAL_SESSION_KEY = "fortis-hero-reveal-seen";

/** In-memory fast path for same SPA session (survives soft navigations). */
let heroRevealPlayed = false;

export const HERO_REVEAL_COMPLETE_EVENT = "fortis-hero-reveal-complete";

function readSessionFlag(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(HERO_REVEAL_SESSION_KEY) === "true";
  } catch {
    return false;
  }
}

function writeSessionFlag() {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(HERO_REVEAL_SESSION_KEY, "true");
  } catch {
    /* private mode / quota — memory flag still applies */
  }
}

export function hasHeroRevealPlayed() {
  if (heroRevealPlayed) return true;
  if (readSessionFlag()) {
    heroRevealPlayed = true;
    return true;
  }
  return false;
}

/** Remember that the intro already ran (no cookie-banner event). */
export function markHeroRevealSeen() {
  heroRevealPlayed = true;
  writeSessionFlag();
}

/** Intro finished — also notifies CookieConsent to appear on `/`. */
export function markHeroRevealPlayed() {
  markHeroRevealSeen();

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(HERO_REVEAL_COMPLETE_EVENT));
  }
}
