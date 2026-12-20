"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useId, useState } from "react";
import {
  Bell,
  ChevronDown,
  Lock,
  LogOut,
  MapPin,
  Package,
  User,
} from "lucide-react";
import { createBrowserSupabase } from "@/lib/supabase/client";

function AccountNavLinks({
  pathname,
  onNavigate,
}: {
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <ul className="account-nav-list">
      {LINKS.map((link) => {
        const Icon = link.icon;
        const active =
          pathname === link.href || pathname.startsWith(`${link.href}/`);
        return (
          <li key={link.href}>
            <Link
              href={link.href}
              className={`account-nav-link${active ? " account-nav-link--active" : ""}`}
              aria-current={active ? "page" : undefined}
              onClick={onNavigate}
            >
              <Icon size={18} strokeWidth={1.5} aria-hidden="true" />
              <span>{link.label}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

const LINKS = [
  { href: "/racun/narocila", label: "Moja naročila", icon: Package },
  { href: "/racun/obvestila", label: "Obvestila o zalogi", icon: Bell },
  { href: "/racun/osebni-podatki", label: "Osebni podatki", icon: User },
  { href: "/racun/naslovi", label: "Naslovi", icon: MapPin },
  { href: "/racun/varnost", label: "Varnost", icon: Lock },
] as const;

export function AccountShell({
  fullName,
  email,
  children,
}: {
  fullName: string | null;
  email: string | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const current =
    LINKS.find(
      (link) =>
        pathname === link.href || pathname.startsWith(`${link.href}/`)
    ) ?? LINKS[0];

  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    const supabase = createBrowserSupabase();
    await supabase.auth.signOut();
    router.replace("/");
    router.refresh();
  }

  return (
    <div className="account-shell">
      <aside className="account-sidebar">
        <div className="account-identity">
          <p className="account-identity-title">Moj račun</p>
          {fullName?.trim() ? (
            <p className="account-identity-name">{fullName.trim()}</p>
          ) : null}
          {email ? <p className="account-identity-email">{email}</p> : null}
        </div>

        <div className="account-nav-desktop">
          <nav className="account-nav" aria-label="Račun">
            <AccountNavLinks pathname={pathname} />
          </nav>
          <button
            type="button"
            className="account-logout"
            onClick={logout}
            disabled={loggingOut}
          >
            <LogOut size={18} strokeWidth={1.5} aria-hidden="true" />
            <span>{loggingOut ? "Odjava…" : "Odjava"}</span>
          </button>
        </div>

        <div className="account-nav-mobile">
          <button
            type="button"
            className="account-menu-toggle"
            aria-expanded={open}
            aria-controls={menuId}
            onClick={() => setOpen((v) => !v)}
          >
            <span className="account-menu-toggle-label">Meni računa</span>
            <span className="account-menu-toggle-current">{current.label}</span>
            <ChevronDown
              size={18}
              strokeWidth={1.5}
              className={`account-menu-chevron${open ? " account-menu-chevron--open" : ""}`}
              aria-hidden="true"
            />
          </button>
          <div id={menuId} hidden={!open} className="account-menu-panel">
            <nav className="account-nav" aria-label="Račun">
              <AccountNavLinks
                pathname={pathname}
                onNavigate={() => setOpen(false)}
              />
            </nav>
            <button
              type="button"
              className="account-logout"
              onClick={logout}
              disabled={loggingOut}
            >
              <LogOut size={18} strokeWidth={1.5} aria-hidden="true" />
              <span>{loggingOut ? "Odjava…" : "Odjava"}</span>
            </button>
          </div>
        </div>
      </aside>

      <div className="account-main">{children}</div>
    </div>
  );
}
