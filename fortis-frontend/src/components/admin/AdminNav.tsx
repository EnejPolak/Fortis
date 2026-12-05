"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS: Array<{
  href: string;
  label: string;
  short: string;
  exact?: boolean;
}> = [
  { href: "/admin", label: "Pregled", short: "Pregled", exact: true },
  { href: "/admin/narocila", label: "Naročila", short: "Naročila" },
  { href: "/admin/zaloga", label: "Zaloga", short: "Zaloga" },
  { href: "/admin/izdelki", label: "Izdelki", short: "Izdelki" },
  { href: "/admin/znamke", label: "Znamke", short: "Znamke" },
  { href: "/admin/nastavitve", label: "Nastavitve", short: "Več" },
];

function isActive(pathname: string, link: (typeof LINKS)[number]) {
  if (link.exact) return pathname === "/admin" || pathname === "/admin/";
  return pathname === link.href || pathname.startsWith(`${link.href}/`);
}

export function AdminNav() {
  const pathname = usePathname();

  return (
    <nav className="admin-nav admin-nav--top" aria-label="Skrbništvo">
      {LINKS.map((link) => {
        const active = isActive(pathname, link);
        return (
          <Link
            key={link.href}
            href={link.href}
            className={
              active ? "admin-nav-link admin-nav-link--active" : "admin-nav-link"
            }
            aria-current={active ? "page" : undefined}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function AdminBottomNav() {
  const pathname = usePathname();

  return (
    <nav className="admin-nav admin-nav--bottom" aria-label="Skrbništvo">
      {LINKS.map((link) => {
        const active = isActive(pathname, link);
        return (
          <Link
            key={`m-${link.href}`}
            href={link.href}
            className={active ? "admin-tab admin-tab--active" : "admin-tab"}
            aria-current={active ? "page" : undefined}
          >
            <span className="admin-tab-label">{link.short}</span>
          </Link>
        );
      })}
    </nav>
  );
}
