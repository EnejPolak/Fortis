import type { Metadata, Viewport } from "next";
import { redirect } from "next/navigation";
import { AdminShell } from "@/components/admin/AdminShell";
import { AdminPwaRegister } from "@/components/admin/AdminPwaRegister";
import { requireAdmin } from "@/lib/commerce/admin";
import "./admin.css";

export const metadata: Metadata = {
  title: {
    default: "Fortis Admin",
    template: "%s | Fortis Admin",
  },
  robots: { index: false, follow: false },
  manifest: "/admin/manifest.webmanifest",
  applicationName: "Fortis Admin",
  appleWebApp: {
    capable: true,
    title: "Fortis Admin",
    // Translucent + opaque topbar safe-area strip (see admin.css).
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      {
        url: "/admin/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        url: "/admin/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
    apple: [
      {
        url: "/admin/icons/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: "#101211",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    if (admin.status === 401) {
      // Preserve admin destination through email / Google login → /admin/
      redirect("/prijava?next=/admin/");
    }
    // Signed-in but outside ADMIN_EMAILS (or misconfigured) — stay out of admin UI.
    redirect("/");
  }

  return (
    <div className="admin-page">
      <AdminShell email={admin.email}>{children}</AdminShell>
      <AdminPwaRegister />
    </div>
  );
}
