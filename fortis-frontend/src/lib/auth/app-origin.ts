import { authCallbackPath } from "@/lib/auth/safe-next";
import { getSiteUrl } from "@/lib/site";

/** Post-recovery destination (new-password form). */
export const PASSWORD_RESET_PATH = "/novo-geslo";

export function isLocalAppHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  return (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "[::1]" ||
    host === "::1" ||
    host.endsWith(".local") ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host)
  );
}

/**
 * Origin for auth email / OAuth `redirectTo`.
 * - Local browser → current origin (PKCE cookies stay on localhost).
 * - Deployed browser → configured `NEXT_PUBLIC_SITE_URL` (never localhost).
 *
 * Apex vs www must match the host where the PKCE verifier cookie is written.
 * Always start OAuth / email redirects on this origin (see
 * `needsAuthHostNormalization` / `toCanonicalAuthHref`).
 */
export function getAuthEmailRedirectOrigin(
  browserOrigin?: string | null
): string {
  let siteOrigin = "http://localhost:3000";
  try {
    siteOrigin = new URL(getSiteUrl()).origin;
  } catch {
    /* keep default */
  }

  if (!browserOrigin) return siteOrigin;

  try {
    const current = new URL(browserOrigin).origin;
    const currentHost = new URL(current).hostname;
    if (isLocalAppHost(currentHost)) {
      return current;
    }

    const siteHost = new URL(siteOrigin).hostname;
    if (!isLocalAppHost(siteHost)) {
      return siteOrigin;
    }
    return current;
  } catch {
    return siteOrigin;
  }
}

/** True when the browser host would store PKCE on a different origin than redirectTo. */
export function needsAuthHostNormalization(
  browserOrigin?: string | null
): boolean {
  if (!browserOrigin) return false;
  try {
    const current = new URL(browserOrigin).origin;
    const canonical = getAuthEmailRedirectOrigin(browserOrigin);
    return current !== canonical;
  } catch {
    return false;
  }
}

/**
 * Rewrite an absolute browser URL onto the auth canonical origin
 * (same path, query, and hash). Used before OAuth so the PKCE verifier
 * cookie is set on the host that will handle `/auth/callback`.
 */
export function toCanonicalAuthHref(browserHref: string): string {
  const canonicalOrigin = getAuthEmailRedirectOrigin(browserHref);
  const current = new URL(browserHref);
  const dest = new URL(canonicalOrigin);
  dest.pathname = current.pathname;
  dest.search = current.search;
  dest.hash = current.hash;
  return dest.toString();
}

/** sessionStorage key: resume Google OAuth after apex→www bounce. */
export const PENDING_GOOGLE_OAUTH_NEXT_KEY = "fortis.pendingGoogleOAuthNext";

/** Full `redirectTo` for `resetPasswordForEmail` (callback → /novo-geslo). */
export function passwordResetRedirectTo(browserOrigin?: string | null): string {
  const origin = getAuthEmailRedirectOrigin(browserOrigin);
  return `${origin}${authCallbackPath(PASSWORD_RESET_PATH)}`;
}

/**
 * Base origin for Stripe Checkout `return_url`.
 * Local browser Origin wins in non-production so payment return stays on
 * localhost even when NEXT_PUBLIC_SITE_URL points at the production domain.
 * Production always uses the configured site URL.
 */
export function getCheckoutReturnBase(
  requestOrigin?: string | null
): string {
  return getAuthEmailRedirectOrigin(requestOrigin).replace(/\/$/, "");
}
