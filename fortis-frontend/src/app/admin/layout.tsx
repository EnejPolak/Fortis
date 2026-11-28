import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminBottomNav, AdminNav } from "@/components/admin/AdminNav";
import { AdminPwaRegister } from "@/components/admin/AdminPwaRegister";
import { requireAdmin } from "@/lib/commerce/admin";

export const metadata: Metadata = {
  title: "Skrbništvo",
  robots: { index: false, follow: false },
  manifest: "/admin/manifest.webmanifest",
  applicationName: "FORTIS Admin",
  appleWebApp: {
    capable: true,
    title: "FORTIS Admin",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [{ url: "/fortis-favicon.webp", sizes: "256x256", type: "image/webp" }],
    apple: [{ url: "/fortis-favicon.webp", sizes: "256x256", type: "image/webp" }],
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
      redirect("/prijava?next=/admin");
    }
    redirect("/");
  }

  return (
    <div className="shop-page admin-page">
      <header className="admin-header">
        <div className="admin-header-top">
          <Link href="/admin" className="admin-brand">
            FORTIS Admin
          </Link>
          <p className="admin-user" title={admin.email}>
            {admin.email}
          </p>
        </div>
        <AdminNav />
      </header>
      <main className="admin-main">{children}</main>
      <AdminBottomNav />
      <AdminPwaRegister />
    </div>
  );
}
