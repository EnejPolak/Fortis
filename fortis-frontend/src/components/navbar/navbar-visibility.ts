/**
 * Shared mobile navbar visibility controller.
 * Hide-on-scroll lives in Navbar; temporary pin (add-to-cart) takes priority
 * without mounting another header or scrolling the page.
 */

export const NAVBAR_FORCE_SHOW_CLASS = "navbar-force-show";
export const NAVBAR_BAG_WOBBLE_EVENT = "fortis:bag-wobble";

const DEFAULT_PIN_MS = 2800;

let forceUntil = 0;
let releaseTimer: number | null = null;
const listeners = new Set<(forced: boolean) => void>();

function notify(forced: boolean) {
  for (const listener of listeners) listener(forced);
}

export function isNavbarForceShown(): boolean {
  if (typeof document === "undefined") return false;
  return (
    document.body.classList.contains(NAVBAR_FORCE_SHOW_CLASS) ||
    Date.now() < forceUntil
  );
}

export function isNavbarScrollHidden(): boolean {
  if (typeof document === "undefined") return false;
  return document.body.classList.contains("navbar-scroll-hidden");
}

/**
 * Reveal the existing navbar and keep it visible for `durationMs`.
 * Repeated calls extend the window; release does not re-hide — scroll
 * hide resumes on the next appropriate scroll interaction.
 */
export function pinNavbarVisible(durationMs = DEFAULT_PIN_MS): void {
  if (typeof document === "undefined" || typeof window === "undefined") return;

  const now = Date.now();
  forceUntil = Math.max(forceUntil, now + Math.max(0, durationMs));

  document.body.classList.add(NAVBAR_FORCE_SHOW_CLASS);
  document.body.classList.remove("navbar-scroll-hidden");
  notify(true);

  if (releaseTimer != null) window.clearTimeout(releaseTimer);
  const remaining = Math.max(0, forceUntil - Date.now());
  releaseTimer = window.setTimeout(() => {
    forceUntil = 0;
    releaseTimer = null;
    document.body.classList.remove(NAVBAR_FORCE_SHOW_CLASS);
    notify(false);
  }, remaining);
}

/** Cancel a temporary pin (route change / unmount). Does not force-hide. */
export function clearNavbarForceShow(): void {
  if (typeof document === "undefined" || typeof window === "undefined") return;
  forceUntil = 0;
  if (releaseTimer != null) {
    window.clearTimeout(releaseTimer);
    releaseTimer = null;
  }
  const wasForced = document.body.classList.contains(NAVBAR_FORCE_SHOW_CLASS);
  document.body.classList.remove(NAVBAR_FORCE_SHOW_CLASS);
  if (wasForced) notify(false);
}

export function subscribeNavbarForceShow(
  listener: (forced: boolean) => void
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function dispatchBagWobble(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(NAVBAR_BAG_WOBBLE_EVENT));
}

/** CSS reveal duration for mobile chrome (see globals.css). */
export const NAVBAR_REVEAL_MS = 280;
