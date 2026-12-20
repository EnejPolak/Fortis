"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Boxes,
  ExternalLink,
  LayoutDashboard,
  Menu,
  Package,
  Settings,
  ShoppingBag,
  Sparkles,
  Tags,
  Truck,
  UserRound,
  X,
} from "lucide-react";
import { ADMIN_NAV_LINKS, isAdminNavActive } from "@/components/admin/admin-nav";
import { AdminLogoutButton } from "@/components/admin/AdminLogoutButton";

const ICONS = {
  "/admin": LayoutDashboard,
  "/admin/narocila": ShoppingBag,
  "/admin/zaloga": Boxes,
  "/admin/dostava": Truck,
  "/admin/izdelki": Package,
  "/admin/najbolj-prodajani": Sparkles,
  "/admin/znamke": Tags,
  "/admin/nastavitve": Settings,
} as const;

function crumbsForPath(pathname: string): Array<{ href?: string; label: string }> {
  if (pathname === "/admin" || pathname === "/admin/") {
    return [{ label: "Pregled" }];
  }
  if (pathname.startsWith("/admin/narocila/")) {
    return [
      { href: "/admin/narocila", label: "Naročila" },
      { label: "Podrobnosti" },
    ];
  }
  if (pathname === "/admin/narocila") return [{ label: "Naročila" }];
  if (pathname === "/admin/zaloga") return [{ label: "Zaloga" }];
  if (pathname === "/admin/dostava") return [{ label: "Dostava" }];
  if (pathname === "/admin/izdelki/nov") {
    return [
      { href: "/admin/izdelki", label: "Izdelki" },
      { label: "Nov parfum" },
    ];
  }
  if (pathname.startsWith("/admin/izdelki/")) {
    return [
      { href: "/admin/izdelki", label: "Izdelki" },
      { label: "Uredi" },
    ];
  }
  if (pathname === "/admin/izdelki") return [{ label: "Izdelki" }];
  if (pathname === "/admin/najbolj-prodajani") {
    return [{ label: "Najbolj prodajani" }];
  }
  if (pathname === "/admin/znamke") return [{ label: "Znamke" }];
  if (pathname === "/admin/nastavitve") return [{ label: "Nastavitve" }];
  return [{ label: "Skrbništvo" }];
}

function NavList({
  pathname,
  onNavigate,
}: {
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <nav className="admin-sidebar-nav" aria-label="Skrbništvo">
      {ADMIN_NAV_LINKS.map((link) => {
        const active = isAdminNavActive(pathname, link);
        const Icon = ICONS[link.href];
        return (
          <Link
            key={link.href}
            href={link.href}
            className={
              active ? "admin-nav-item admin-nav-item--active" : "admin-nav-item"
            }
            aria-current={active ? "page" : undefined}
            onClick={onNavigate}
          >
            <Icon aria-hidden strokeWidth={1.75} />
            <span>{link.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function UserMenu({ email }: { email: string }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="admin-user-menu" ref={rootRef}>
      <button
        type="button"
        className="admin-user-menu-trigger"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((v) => !v)}
      >
        <UserRound aria-hidden size={18} strokeWidth={1.75} />
        <span className="admin-user-menu-email" title={email}>
          {email}
        </span>
      </button>
      {open ? (
        <div className="admin-user-menu-panel" id={menuId} role="menu">
          <AdminLogoutButton asMenuItem onDone={() => setOpen(false)} />
        </div>
      ) : null}
    </div>
  );
}

function SidebarChrome({
  email,
  pathname,
  onNavigate,
}: {
  email: string;
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <>
      <Link href="/admin" className="admin-sidebar-brand" onClick={onNavigate}>
        <span className="admin-sidebar-brand-mark">Fortis</span>
        <span className="admin-sidebar-brand-sub">Admin</span>
      </Link>
      <NavList pathname={pathname} onNavigate={onNavigate} />
      <div className="admin-sidebar-footer">
        <Link
          href="/"
          className="admin-sidebar-store"
          target="_blank"
          rel="noopener noreferrer"
          onClick={onNavigate}
        >
          <ExternalLink aria-hidden size={18} strokeWidth={1.75} />
          <span>Odpri trgovino</span>
        </Link>
        <UserMenu email={email} />
      </div>
    </>
  );
}

export function AdminShell({
  email,
  children,
}: {
  email: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const crumbs = useMemo(() => crumbsForPath(pathname), [pathname]);

  const closeMobile = useCallback(() => setMobileOpen(false), []);
  const [menuPath, setMenuPath] = useState(pathname);
  if (menuPath !== pathname) {
    setMenuPath(pathname);
    setMobileOpen(false);
  }

  useEffect(() => {
    if (!mobileOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [mobileOpen]);

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar" aria-label="Glavna navigacija">
        <SidebarChrome email={email} pathname={pathname} />
      </aside>

      {mobileOpen ? (
        <>
          <button
            type="button"
            className="admin-drawer-backdrop"
            aria-label="Zapri meni"
            onClick={closeMobile}
          />
          <aside
            className="admin-mobile-drawer admin-mobile-drawer--open"
            role="dialog"
            aria-modal="true"
            aria-label="Navigacija"
          >
            <div className="admin-mobile-drawer-head">
              <button
                type="button"
                className="admin-icon-btn"
                aria-label="Zapri meni"
                onClick={closeMobile}
              >
                <X size={20} strokeWidth={1.75} aria-hidden />
              </button>
            </div>
            <SidebarChrome
              email={email}
              pathname={pathname}
              onNavigate={closeMobile}
            />
          </aside>
        </>
      ) : null}

      <div className="admin-main-wrap">
        <header className="admin-topbar">
          <div className="admin-topbar-inner">
            <button
              type="button"
              className="admin-topbar-menu admin-icon-btn"
              aria-label="Odpri meni"
              onClick={() => setMobileOpen(true)}
            >
              <Menu size={20} strokeWidth={1.75} aria-hidden />
            </button>
            <nav className="admin-topbar-crumbs" aria-label="Pot">
              <Link href="/admin">Admin</Link>
              {crumbs.map((c, i) => (
                <span key={`${c.label}-${i}`} style={{ display: "contents" }}>
                  <span className="admin-topbar-sep" aria-hidden>
                    /
                  </span>
                  {c.href ? (
                    <Link href={c.href}>{c.label}</Link>
                  ) : (
                    <span aria-current="page">{c.label}</span>
                  )}
                </span>
              ))}
            </nav>
          </div>
        </header>
        <main className="admin-main">{children}</main>
      </div>
    </div>
  );
}
