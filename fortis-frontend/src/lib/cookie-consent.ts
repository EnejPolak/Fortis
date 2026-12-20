export const MARKETING_CONSENT_STORAGE_KEY = "fortis_marketing_consent";

export const REOPEN_COOKIE_CONSENT_EVENT = "fortis-reopen-cookie-consent";
export const MARKETING_CONSENT_CHANGED_EVENT = "fortis-marketing-consent-changed";

function notifyMarketingConsentChanged() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(MARKETING_CONSENT_CHANGED_EVENT));
}

export type MarketingConsentValue = "accepted" | "declined";

export function readMarketingConsent(): MarketingConsentValue | null {
  if (typeof window === "undefined") return null;
  try {
    const v = localStorage.getItem(MARKETING_CONSENT_STORAGE_KEY);
    if (v === "accepted" || v === "declined") return v;
  } catch {
    /* ignore */
  }
  return null;
}

export function writeMarketingConsent(value: MarketingConsentValue) {
  try {
    localStorage.setItem(MARKETING_CONSENT_STORAGE_KEY, value);
  } catch {
    /* ignore */
  }
  notifyMarketingConsentChanged();
}

export function clearMarketingConsent() {
  try {
    localStorage.removeItem(MARKETING_CONSENT_STORAGE_KEY);
  } catch {
    /* ignore */
  }
  notifyMarketingConsentChanged();
}

/**
 * Stop further Meta Pixel tracking after withdrawal: clear first-party
 * cookies, remove injected scripts, and neutralize fbq so later calls no-op.
 */
export function clearMetaPixelCookies() {
  if (typeof document === "undefined") return;
  const names = ["_fbp", "_fbc"];
  const hosts = [
    window.location.hostname,
    `.${window.location.hostname}`,
    window.location.hostname.replace(/^www\./, ""),
    `.${window.location.hostname.replace(/^www\./, "")}`,
  ];
  for (const name of names) {
    for (const domain of hosts) {
      document.cookie = `${name}=; Max-Age=0; path=/; domain=${domain}`;
    }
    document.cookie = `${name}=; Max-Age=0; path=/`;
  }

  const scripts = document.querySelectorAll(
    'script[src*="connect.facebook.net"], script#facebook-pixel'
  );
  scripts.forEach((el) => el.remove());

  const noop = function noopFbq() {
    /* consent withdrawn */
  } as typeof window.fbq & { callMethod?: unknown; queue?: unknown[]; loaded?: boolean; version?: string };
  noop.queue = [];
  noop.loaded = true;
  noop.version = "2.0";
  window.fbq = noop;
  try {
    delete (window as Window & { _fbq?: unknown })._fbq;
  } catch {
    /* ignore */
  }
}
