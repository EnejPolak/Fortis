import { getSiteUrl } from "@/lib/site";

/**
 * Reject cross-site cookie-authenticated POSTs (basic CSRF defense).
 * Allows same-origin Origin/Referer against the canonical site URL.
 *
 * Development only: exact origins listed in DEV_CSRF_ALLOWED_ORIGINS
 * (comma-separated, include scheme + host + port). Never wildcards.
 * Production / Vercel production ignores that allowlist.
 */

export type OriginGateOk = { ok: true };
export type OriginGateErr = {
  ok: false;
  status: number;
  error: string;
  /** Present only outside production — sanitized for LAN debugging. */
  debug?: {
    received: string | null;
    allowed: string[];
  };
};

export function assertSameOriginMutation(request: Request): OriginGateOk | OriginGateErr {
  const allowed = collectAllowedOrigins();
  if (!allowed.length) {
    return { ok: false, status: 500, error: "Site URL ni konfiguriran." };
  }

  const origin = request.headers.get("origin");
  if (origin) {
    if (isAllowedOrigin(origin, allowed)) return { ok: true };
    return reject(origin, allowed);
  }

  const referer = request.headers.get("referer");
  if (referer) {
    try {
      const refOrigin = new URL(referer).origin;
      if (isAllowedOrigin(refOrigin, allowed)) return { ok: true };
      return reject(refOrigin, allowed);
    } catch {
      /* fall through */
    }
    return reject(null, allowed);
  }

  // No Origin/Referer — block cookie-authenticated mutations from opaque clients.
  return reject(null, allowed);
}

function reject(
  received: string | null,
  allowed: string[]
): OriginGateErr {
  const base: OriginGateErr = {
    ok: false,
    status: 403,
    error: "Neveljaven izvor zahtevka.",
  };
  if (!isDevOriginBypassEnabled()) return base;
  return {
    ...base,
    debug: {
      received,
      allowed,
    },
  };
}

/** True only for local/non-production Node — never on Vercel production. */
export function isDevOriginBypassEnabled(): boolean {
  if (process.env.VERCEL_ENV === "production") return false;
  if (process.env.NODE_ENV === "production") return false;
  return true;
}

/**
 * Exact development origins from DEV_CSRF_ALLOWED_ORIGINS.
 * Example: http://192.168.0.55:3000,http://localhost:3000
 */
export function getDevCsrfAllowedOrigins(): string[] {
  if (!isDevOriginBypassEnabled()) return [];
  const raw = process.env.DEV_CSRF_ALLOWED_ORIGINS?.trim();
  if (!raw) return [];
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    try {
      const origin = new URL(trimmed).origin;
      if (!out.includes(origin)) out.push(origin);
    } catch {
      /* skip invalid entries */
    }
  }
  return out;
}

function collectAllowedOrigins(): string[] {
  const allowed: string[] = [];
  try {
    const siteOrigin = new URL(getSiteUrl()).origin;
    allowed.push(siteOrigin);
    // Local Next.js may use localhost vs 127.0.0.1 interchangeably.
    const alias = localhostAlias(siteOrigin);
    if (alias && !allowed.includes(alias)) allowed.push(alias);
  } catch {
    /* no site URL */
  }
  for (const origin of getDevCsrfAllowedOrigins()) {
    if (!allowed.includes(origin)) allowed.push(origin);
  }
  return allowed;
}

function isAllowedOrigin(candidate: string, allowed: string[]): boolean {
  if (allowed.includes(candidate)) return true;
  // Only map localhost ↔ 127.0.0.1 / ::1 for the canonical site pair, not LAN IPs.
  const normalized = normalizeLoopback(candidate);
  return allowed.some((a) => normalizeLoopback(a) === normalized && isLoopbackOrigin(a));
}

function normalizeLoopback(o: string): string {
  return o
    .replace("://127.0.0.1", "://localhost")
    .replace("://[::1]", "://localhost");
}

function isLoopbackOrigin(o: string): boolean {
  try {
    const { hostname } = new URL(o);
    return (
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "[::1]" ||
      hostname === "::1"
    );
  } catch {
    return false;
  }
}

function localhostAlias(origin: string): string | null {
  try {
    const url = new URL(origin);
    if (url.hostname === "localhost") {
      url.hostname = "127.0.0.1";
      return url.origin;
    }
    if (url.hostname === "127.0.0.1" || url.hostname === "[::1]") {
      url.hostname = "localhost";
      return url.origin;
    }
  } catch {
    /* ignore */
  }
  return null;
}

/** @internal exported for tests */
export const __test = {
  collectAllowedOrigins,
  isAllowedOrigin,
  getDevCsrfAllowedOrigins,
};
