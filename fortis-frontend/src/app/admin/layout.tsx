import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminBottomNav, AdminNav } from "@/components/admin/AdminNav";
import { AdminLogoutButton } from "@/components/admin/AdminLogoutButton";
import { AdminPwaRegister } from "@/components/admin/AdminPwaRegister";
import { requireAdmin } from "@/lib/commerce/admin";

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
  themeColor: "#0a0a0a",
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
      redirect("/prijava?next=/admin/");
    }
    // Expired / forbidden — send to storefront, not a private admin shell.
    redirect("/");
  }

  return (
    <div className="shop-page admin-page">
      <header className="admin-header">
        <div className="admin-header-top">
          <Link href="/admin/" className="admin-brand">
            Fortis Admin
          </Link>
          <div className="admin-header-actions">
            <p className="admin-user" title={admin.email}>
              {admin.email}
            </p>
            <AdminLogoutButton />
          </div>
        </div>
        <AdminNav />
      </header>
      <main className="admin-main">{children}</main>
      <AdminBottomNav />
      <AdminPwaRegister />
    </div>
  );
}
