"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { PASSWORD_RESET_PATH } from "@/lib/auth/app-origin";
import { safeAuthNextPath } from "@/lib/auth/safe-next";
import { createBrowserSupabase, isSupabaseConfigured } from "@/lib/supabase/client";

/**
 * If a recovery / auth code lands on the Site URL (often `/`) instead of
 * `/auth/callback`, forward it into the PKCE callback. Also moves legacy
 * hash-based recovery sessions to `/novo-geslo`.
 */
export function AuthRecoveryBridge() {
  const router = useRouter();

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    if (typeof window === "undefined") return;

    const url = new URL(window.location.href);
    if (url.pathname === "/auth/callback") return;

    const code = url.searchParams.get("code");
    const tokenHash = url.searchParams.get("token_hash");
    const type = url.searchParams.get("type");

    if (code || tokenHash) {
      const next = safeAuthNextPath(
        url.searchParams.get("next"),
        type === "recovery" ? PASSWORD_RESET_PATH : "/racun"
      );
      const cb = new URL("/auth/callback", window.location.origin);
      if (code) cb.searchParams.set("code", code);
      if (tokenHash) cb.searchParams.set("token_hash", tokenHash);
      if (type) cb.searchParams.set("type", type);
      cb.searchParams.set("next", next);
      // Preserve error params for the form.
      const err = url.searchParams.get("error");
      if (err) cb.searchParams.set("error", err);
      window.location.replace(`${cb.pathname}${cb.search}`);
      return;
    }

    const rawHash = url.hash.startsWith("#") ? url.hash.slice(1) : "";
    if (!rawHash) return;
    const hashParams = new URLSearchParams(rawHash);
    if (hashParams.get("type") !== "recovery") return;

    try {
      const supabase = createBrowserSupabase();
      void supabase.auth.getSession().then(({ data }) => {
        if (!data.session) return;
        window.history.replaceState(null, "", PASSWORD_RESET_PATH);
        router.replace(PASSWORD_RESET_PATH);
      });
    } catch {
      /* ignore */
    }
  }, [router]);

  return null;
}
