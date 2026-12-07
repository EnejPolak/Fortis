import type { NextConfig } from "next";

/**
 * Hostnames allowed to load Next.js dev assets (/_next/*) from a phone on LAN.
 * Separate from production CSRF — only applied by Next in development.
 */
function devAllowedOrigins(): string[] | undefined {
  const raw = process.env.DEV_CSRF_ALLOWED_ORIGINS?.trim();
  if (!raw) return undefined;
  const hosts: string[] = [];
  for (const part of raw.split(",")) {
    try {
      const { hostname } = new URL(part.trim());
      if (hostname && !hosts.includes(hostname)) hosts.push(hostname);
    } catch {
      /* skip */
    }
  }
  return hosts.length ? hosts : undefined;
}

const nextConfig: NextConfig = {
  // e.g. DEV_CSRF_ALLOWED_ORIGINS=http://192.168.0.55:3000 → allow that host for /_next/*
  allowedDevOrigins: devAllowedOrigins(),
  async redirects() {
    return [
      {
        source: "/privacy-policy",
        destination: "/politika-zasebnosti",
        permanent: true,
      },
      // Apex and www are both Vercel aliases; PKCE cookies are host-scoped.
      // Force apex → www before OAuth / email auth so verifier and callback match.
      {
        source: "/:path*",
        has: [{ type: "host", value: "fortisniche.com" }],
        destination: "https://www.fortisniche.com/:path*",
        permanent: true,
      },
    ];
  },
  images: {
    // Cache optimized remote images aggressively (Supabase Storage CDN).
    minimumCacheTTL: 60 * 60 * 24 * 30,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-DNS-Prefetch-Control", value: "on" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
      {
        source: "/admin/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          { key: "Service-Worker-Allowed", value: "/admin/" },
        ],
      },
      {
        source: "/admin/manifest.webmanifest",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          {
            key: "Content-Type",
            value: "application/manifest+json; charset=utf-8",
          },
        ],
      },
      {
        source: "/admin/offline.html",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
