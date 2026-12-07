/**
 * Validates post-auth `next` destinations to prevent open redirects.
 * Only same-origin relative paths are allowed.
 */
export function safeAuthNextPath(
  raw: string | null | undefined,
  fallback = "/racun"
): string {
  if (raw == null) return fallback;
  let path = String(raw).trim();
  if (!path) return fallback;
  if (path.length > 512) return fallback;

  // Absolute / protocol-relative / scheme URLs are rejected.
  if (
    /^[a-z][a-z0-9+.-]*:/i.test(path) ||
    path.startsWith("//") ||
    path.includes("\\") ||
    path.includes("@")
  ) {
    return fallback;
  }

  if (!path.startsWith("/")) return fallback;
  // Disallow nested protocol-relative after encode tricks
  if (path.startsWith("/\\") || path.startsWith("/\t") || path.startsWith("/ ")) {
    return fallback;
  }

  try {
    path = decodeURIComponent(path);
  } catch {
    return fallback;
  }

  if (
    /^[a-z][a-z0-9+.-]*:/i.test(path) ||
    path.startsWith("//") ||
    !path.startsWith("/")
  ) {
    return fallback;
  }

  return path;
}

/** Build `/auth/callback?next=…` for OAuth / email redirects (relative next only). */
export function authCallbackPath(next: string): string {
  const safe = safeAuthNextPath(next);
  return `/auth/callback?next=${encodeURIComponent(safe)}`;
}
