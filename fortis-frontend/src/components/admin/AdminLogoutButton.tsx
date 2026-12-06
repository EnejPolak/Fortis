"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createBrowserSupabase } from "@/lib/supabase/client";

const ADMIN_CACHE_PREFIX = "fortis-admin-";

/**
 * Signs out and clears only Fortis Admin PWA caches / private client state.
 * Does not delete unrelated storefront caches or service workers.
 */
export function AdminLogoutButton({
  asMenuItem = false,
  onDone,
}: {
  asMenuItem?: boolean;
  onDone?: () => void;
} = {}) {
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

  async function detachPushSubscription() {
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
      const reg = await navigator.serviceWorker.getRegistration("/admin/");
      const existing = await reg?.pushManager.getSubscription();
      const endpoint = existing?.endpoint ?? null;
      if (existing) {
        await existing.unsubscribe().catch(() => undefined);
      }
      await fetch("/api/admin/push/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint }),
      }).catch(() => undefined);
    } catch {
      // best-effort — logout must continue
    }
  }

  async function onLogout() {
    if (pending) return;
    setPending(true);
    await detachPushSubscription();
    await clearAdminPrivateState();
    const supabase = createBrowserSupabase();
    await supabase.auth.signOut();
    onDone?.();
    router.replace("/prijava?next=/admin/");
    router.refresh();
  }

  if (asMenuItem) {
    return (
      <button type="button" role="menuitem" onClick={onLogout} disabled={pending}>
        {pending ? "Odjava…" : "Odjava"}
      </button>
    );
  }

  return (
    <button
      type="button"
      className="admin-btn admin-btn--secondary admin-btn--sm"
      onClick={onLogout}
      disabled={pending}
    >
      {pending ? "Odjava…" : "Odjava"}
    </button>
  );
}
