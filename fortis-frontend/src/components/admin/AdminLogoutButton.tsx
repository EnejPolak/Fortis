"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createBrowserSupabase } from "@/lib/supabase/client";

const ADMIN_CACHE_PREFIX = "fortis-admin-";

/**
 * Signs out and clears only Fortis Admin PWA caches / private client state.
 * Does not delete unrelated storefront caches or service workers.
 */
export function AdminLogoutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function clearAdminPrivateState() {
    try {
      if ("caches" in window) {
        const keys = await caches.keys();
        await Promise.all(
          keys
            .filter((k) => k.startsWith(ADMIN_CACHE_PREFIX))
            .map((k) => caches.delete(k))
        );
      }
    } catch {
      // best-effort
    }

    try {
      sessionStorage.removeItem("fortis-admin");
      localStorage.removeItem("fortis-admin");
    } catch {
      // best-effort
    }
  }

  async function onLogout() {
    if (pending) return;
    setPending(true);
    await clearAdminPrivateState();
    const supabase = createBrowserSupabase();
    await supabase.auth.signOut();
    router.replace("/prijava?next=/admin/");
    router.refresh();
  }

  return (
    <button
      type="button"
      className="shop-secondary admin-logout-btn"
      onClick={onLogout}
      disabled={pending}
    >
      {pending ? "Odjava…" : "Odjava"}
    </button>
  );
}
