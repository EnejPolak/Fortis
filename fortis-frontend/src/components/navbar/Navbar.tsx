"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CartButton } from "@/components/cart/CartButton";
import { AccountButton } from "@/components/navbar/AccountButton";
import {
  clearNavbarForceShow,
  isNavbarForceShown,
  subscribeNavbarForceShow,
} from "@/components/navbar/navbar-visibility";
import { MenuPanel } from "./MenuPanel";

const MOBILE_MQ = "(max-width: 900px)";
const HIDE_DELTA = 8;
const SHOW_DELTA = 6;
const TOP_ALWAYS_SHOW = 28;

export function Navbar() {
  const pathname = usePathname();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [menuPath, setMenuPath] = useState(pathname);
  if (menuPath !== pathname) {
    setMenuPath(pathname);
    setIsMenuOpen(false);
  }
  const menuToggleRef = useRef<HTMLButtonElement>(null);
  const lastYRef = useRef(0);
  const hiddenRef = useRef(false);

  const toggleMenu = () => {
    setIsMenuOpen(!isMenuOpen);
  };

  const closeMenu = () => {
    setIsMenuOpen(false);
    menuToggleRef.current?.focus();
  };

  useEffect(() => {
    if (!isMenuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsMenuOpen(false);
        menuToggleRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isMenuOpen]);

  // Close menu when collection filters open so overlays never stack.
  useEffect(() => {
    const onFiltersOpened = () => {
      setIsMenuOpen(false);
    };
    window.addEventListener("fortis:filters-opened", onFiltersOpened);
    return () =>
      window.removeEventListener("fortis:filters-opened", onFiltersOpened);
  }, []);

  // Route changes must fully dismiss the menu (no leftover fragments).
  useEffect(() => {
    clearNavbarForceShow();
  }, [pathname]);

  // Keep logo / icons visible while the full-screen menu is open.
  useEffect(() => {
    document.body.classList.toggle("navbar-menu-open", isMenuOpen);
    if (isMenuOpen) {
      document.body.classList.remove("navbar-scroll-hidden");
      hiddenRef.current = false;
    }
    return () => {
      document.body.classList.remove("navbar-menu-open");
    };
  }, [isMenuOpen]);

  // Mobile only: hide on scroll down, show on scroll up.
  // Temporary add-to-cart pin (navbar-force-show) always wins over hide.
  useEffect(() => {
    const mq = window.matchMedia(MOBILE_MQ);
    lastYRef.current = window.scrollY || 0;

    const setHidden = (next: boolean) => {
      if (next && isNavbarForceShown()) return;
      if (hiddenRef.current === next) return;
      hiddenRef.current = next;
      document.body.classList.toggle("navbar-scroll-hidden", next);
    };

    const onForceShow = (forced: boolean) => {
      if (forced) {
        hiddenRef.current = false;
        // Baseline scroll so releasing the pin does not instantly re-hide
        // from a stale downward delta.
        lastYRef.current = window.scrollY || 0;
      }
    };

    const onScroll = () => {
      if (!mq.matches || isMenuOpen) {
        setHidden(false);
        lastYRef.current = window.scrollY || 0;
        return;
      }

      if (isNavbarForceShown()) {
        setHidden(false);
        lastYRef.current = window.scrollY || 0;
        return;
      }

      const y = window.scrollY || 0;
      const delta = y - lastYRef.current;

      if (y <= TOP_ALWAYS_SHOW) {
        setHidden(false);
      } else if (delta > HIDE_DELTA) {
        setHidden(true);
      } else if (delta < -SHOW_DELTA) {
        setHidden(false);
      }

      lastYRef.current = y;
    };

    const unsubscribe = subscribeNavbarForceShow(onForceShow);
    window.addEventListener("scroll", onScroll, { passive: true });
    mq.addEventListener?.("change", onScroll);
    onScroll();

    return () => {
      unsubscribe();
      window.removeEventListener("scroll", onScroll);
      mq.removeEventListener?.("change", onScroll);
      document.body.classList.remove("navbar-scroll-hidden");
      hiddenRef.current = false;
    };
  }, [isMenuOpen]);

  return (
    <>
      <nav
        className="site-header fixed top-0 left-0 right-0 z-50"
        aria-label="Glavna navigacija"
      >
        <div className="navbar-container">
          <Link href="/" className="navbar-logo">
            FORTIS
          </Link>
          <div className="navbar-menu-right">
            <div className="navbar-icon-group">
              <AccountButton />
              <CartButton />
            </div>
            <button
              ref={menuToggleRef}
              type="button"
              className="cg-menu-toggle"
              aria-expanded={isMenuOpen}
              aria-controls="cg-menu"
              onClick={toggleMenu}
            >
              {isMenuOpen ? "Close" : "Menu"}
            </button>
          </div>
        </div>
      </nav>
      {/* Outside header so scroll-hide transform never clips the fullscreen menu */}
      <MenuPanel isOpen={isMenuOpen} onClose={closeMenu} />
    </>
  );
}
