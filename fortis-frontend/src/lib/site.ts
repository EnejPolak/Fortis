/**
 * Canonical public site URL for metadata, sitemap, robots and structured data.
 *
 * Production: set NEXT_PUBLIC_SITE_URL=https://www.fortisniche.com (no trailing slash).
 * Never emit localhost or preview hosts as canonicals when the production URL is configured.
 *
 * Opcijsko (Organization sameAs v JSON-LD):
 * NEXT_PUBLIC_INSTAGRAM_URL, NEXT_PUBLIC_FACEBOOK_URL
 */

function cleanUrl(raw: string): string {
  return raw.trim().replace(/\/$/, "");
}

function isPlaceholder(value: string | undefined): boolean {
  return !value || value === "undefined";
}

/** True when this deployment should be indexed by search engines. */
export function isSearchIndexableDeployment(): boolean {
  const vercelEnv = process.env.VERCEL_ENV?.trim();
  if (vercelEnv === "preview" || vercelEnv === "development") return false;
  if (process.env.NODE_ENV !== "production" && vercelEnv !== "production") {
    return false;
  }
  // Allow explicit override for staging that must stay out of search.
  if (process.env.SEO_NOINDEX === "true") return false;
  return true;
}

/**
 * Public origin for SEO surfaces. Prefers NEXT_PUBLIC_SITE_URL.
 * Falls back to VERCEL_URL only when SITE_URL is unset (still pair with noindex on preview).
 */
export function getSiteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!isPlaceholder(explicit)) {
    const url = cleanUrl(explicit!);
    // Guard: never treat LAN/localhost as the production canonical if mis-set in prod.
    if (isSearchIndexableDeployment()) {
      try {
        const host = new URL(url).hostname;
        if (
          host === "localhost" ||
          host === "127.0.0.1" ||
          host.endsWith(".local") ||
          /^\d{1,3}(\.\d{1,3}){3}$/.test(host)
        ) {
          console.warn(
            "NEXT_PUBLIC_SITE_URL looks like a local host in a production-like deploy; check env."
          );
        }
      } catch {
        /* ignore */
      }
    }
    return url;
  }

  const vercel = process.env.VERCEL_URL?.trim();
  if (!isPlaceholder(vercel)) {
    return cleanUrl(`https://${vercel!.replace(/^https?:\/\//, "")}`);
  }

  return "http://localhost:3000";
}

export function getMetadataBase(): URL {
  return new URL(`${getSiteUrl()}/`);
}

export function toAbsoluteUrl(path: string): string {
  return new URL(path.startsWith("/") ? path : `/${path}`, `${getSiteUrl()}/`)
    .href;
}

export function getSameAsUrls(): string[] {
  const urls: string[] = [];
  const ig = process.env.NEXT_PUBLIC_INSTAGRAM_URL?.trim();
  const fb = process.env.NEXT_PUBLIC_FACEBOOK_URL?.trim();
  if (ig) urls.push(ig);
  if (fb) urls.push(fb);
  return urls;
}
