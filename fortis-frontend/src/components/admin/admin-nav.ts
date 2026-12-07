export const ADMIN_NAV_LINKS = [
  { href: "/admin", label: "Pregled", exact: true },
  { href: "/admin/narocila", label: "Naročila" },
  { href: "/admin/zaloga", label: "Zaloga" },
  { href: "/admin/dostava", label: "Dostava" },
  { href: "/admin/izdelki", label: "Izdelki" },
  { href: "/admin/najbolj-prodajani", label: "Najbolj prodajani" },
  { href: "/admin/znamke", label: "Znamke" },
  { href: "/admin/nastavitve", label: "Nastavitve" },
] as const;

export type AdminNavLink = (typeof ADMIN_NAV_LINKS)[number];

export function isAdminNavActive(pathname: string, link: AdminNavLink) {
  if ("exact" in link && link.exact) {
    return pathname === "/admin" || pathname === "/admin/";
  }
  return pathname === link.href || pathname.startsWith(`${link.href}/`);
}
