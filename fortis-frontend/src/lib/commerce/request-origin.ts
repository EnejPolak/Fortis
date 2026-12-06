import { getSiteUrl } from "@/lib/site";

/**
 * Reject cross-site cookie-authenticated POSTs (basic CSRF defense).
 * Allows same-origin Origin/Referer, or missing Origin on same-site navigations
 * only when Referer matches. Non-browser clients without both headers are denied
 * for mutating cookie-auth routes unless explicitly exempted.
 */
export function assertSameOriginMutation(request: Request): {
  ok: true;
} | { ok: false; status: number; error: string } {
  const site = getSiteUrl();
  let siteOrigin: string;
  try {
    siteOrigin = new URL(site).origin;
  } catch {
    return { ok: false, status: 500, error: "Site URL ni konfiguriran." };
  }

  const origin = request.headers.get("origin");
  if (origin) {
    if (origin === siteOrigin) return { ok: true };
    // Local Next.js may use localhost vs 127.0.0.1 interchangeably in dev.
    if (isLocalDevAlias(origin, siteOrigin)) return { ok: true };
    return { ok: false, status: 403, error: "Neveljaven izvor zahtevka." };
  }

  const referer = request.headers.get("referer");
  if (referer) {
    try {
      const refOrigin = new URL(referer).origin;
      if (refOrigin === siteOrigin || isLocalDevAlias(refOrigin, siteOrigin)) {
        return { ok: true };
      }
    } catch {
      /* fall through */
    }
    return { ok: false, status: 403, error: "Neveljaven izvor zahtevka." };
  }

  // No Origin/Referer — block cookie-authenticated mutations from opaque clients.
  return { ok: false, status: 403, error: "Neveljaven izvor zahtevka." };
}

function isLocalDevAlias(a: string, b: string): boolean {
  const normalize = (o: string) =>
    o.replace("://127.0.0.1", "://localhost").replace("://[::1]", "://localhost");
  return normalize(a) === normalize(b);
}
