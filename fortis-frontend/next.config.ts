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

function catalogImageHostname(): string {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (raw) {
    try {
      const hostname = new URL(raw).hostname;
      if (hostname) return hostname;
    } catch {
      /* fall through to the known project host */
    }
  }
  return "yfqnwtilppzwtvgonukm.supabase.co";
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
    // Keep optimized derivatives cached; sources are versioned upload paths.
    minimumCacheTTL: 60 * 60 * 24 * 30,
    formats: ["image/webp"],
    qualities: [75, 85],
    deviceSizes: [640, 828, 1080, 1200],
    imageSizes: [64, 128, 256, 384],
    remotePatterns: [
      {
        protocol: "https",
        hostname: catalogImageHostname(),
        pathname: "/storage/v1/object/public/catalog/**",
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
      {
        source: "/Trail/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
